-- Trust & safety, ghosting/redemption penalties, chat replies/reactions/photos/transcripts, and iOS/granular push.

-- 1. Verified-only filter preference + profile reports from Discover
alter table public.profiles
  add column if not exists verified_only boolean not null default false;

create table if not exists public.profile_reports (
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reported_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('harassment', 'spam', 'other')),
  created_at timestamptz not null default now(),
  primary key (reporter_id, reported_id),
  check (reporter_id <> reported_id)
);

alter table public.profile_reports enable row level security;
revoke all on public.profile_reports from public, anon, authenticated;
grant select on public.profile_reports to service_role;

create function profile_private.report_discovered_profile(p_target_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  a uuid;
  b uuid;
  existing_match_id uuid;
begin
  if caller is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_target_id is null or p_target_id = caller then
    raise exception 'Invalid target profile' using errcode = '22023';
  end if;
  if p_reason is null or p_reason not in ('harassment', 'spam', 'other') then
    raise exception 'Unknown report reason' using errcode = '22023';
  end if;

  insert into public.profile_reports (reporter_id, reported_id, reason)
  values (caller, p_target_id, p_reason)
  on conflict (reporter_id, reported_id) do update
    set reason = excluded.reason, created_at = now();

  a := least(caller, p_target_id);
  b := greatest(caller, p_target_id);

  update public.matches m
  set status = 'deleted'
  where m.user_p = a and m.user_q = b and m.status = 'active'
  returning m.id into existing_match_id;

  if existing_match_id is not null then
    insert into public.conversation_reports (match_id, reporter_id, reason)
    values (existing_match_id, caller, p_reason)
    on conflict do nothing;
  end if;
end;
$$;

create function public.report_discovered_profile(p_target_id uuid, p_reason text)
returns void
language sql
security invoker
set search_path = ''
as $$
  select profile_private.report_discovered_profile(p_target_id, p_reason);
$$;

revoke all on function profile_private.report_discovered_profile(uuid, text) from public, anon, authenticated;
revoke all on function public.report_discovered_profile(uuid, text) from public, anon;
grant execute on function profile_private.report_discovered_profile(uuid, text) to service_role;
grant execute on function public.report_discovered_profile(uuid, text) to authenticated, service_role;

-- 2. Psychological ghosting, redemption, and avoidant-bias penalties + verified_only + report exclusion
-- Note: profile_interests is intentionally excluded (matching uses psychological models only).
create or replace function profile_private.get_recommended_matches(max_limit integer)
returns table (
  id uuid, name text, age integer, city text, top_priority text,
  shared_reflection varchar, distance_km integer, score double precision
)
language sql stable security definer set search_path = ''
as $$
  with viewer as (
    select p.*, coalesce(p.radius_km, 200) as search_radius, a.variant
    from public.profiles p
    left join profile_private.matching_pilot_assignments a on a.user_id = p.id
      and a.enrolled_at <= now() and now() < a.enrolled_at + interval '14 days'
    where p.id = (select auth.uid())
  ), eligible as (
    select p.id, p.name, p.age, p.city, p.top_priority, p.shared_reflection,
      round(location.distance_km)::integer as distance_km,
      location.distance_km as exact_distance_km, v.variant,
      v.priority_distribution as viewer_distribution, p.priority_distribution as candidate_distribution,
      v.situation_scores as viewer_situations, p.situation_scores as candidate_situations,
      coalesce(p.top_priority <> '' and p.top_priority = v.top_priority, false) as same_priority,
      p.similarity_vector operator(extensions.<->) v.similarity_vector as vector_distance,
      least(1, greatest(0, coalesce(p.extraversion, 0.5))) as extraversion,
      least(1, greatest(0, coalesce(v.extraversion, 0.5))) as viewer_extraversion,
      1 - sqrt(
        (least(1, greatest(0, coalesce(p.cognitive_depth, 0.5)))
          - least(1, greatest(0, coalesce(v.cognitive_depth, 0.5))))^2
        + (least(1, greatest(0, coalesce(p.conscientiousness, 0.5)))
          - least(1, greatest(0, coalesce(v.conscientiousness, 0.5))))^2
      ) / sqrt(2.0) as similarity,
      case when abs(v.age - p.age) <= 2 then 10
        when abs(v.age - p.age) <= 5 then 5 else 0 end as age_bonus,
      -- Behavioral and attachment-style multipliers from matching_engine/penalties.py
      (
        case when coalesce(p.redemption_quota, 0) > 0 then 0.5 else 1.0 end
        * case
            when coalesce(p.ghosting_count, 0) = 0 then 1.0
            when p.ghosting_count = 1 then 0.70
            else 0.40
          end
        * case
            when (v.attachment_style = 'Anxious' and p.attachment_style = 'Avoidant')
              or (v.attachment_style = 'Avoidant' and p.attachment_style = 'Anxious')
            then greatest(0.15, 0.50 - 0.4 * least(1.0, greatest(0.0, coalesce(
              case when p.attachment_style = 'Avoidant' then p.avoidant_bias else v.avoidant_bias end, 0.0
            ))))
            when v.attachment_style = 'Fearful' and p.attachment_style = 'Fearful' then 0.30
            when (v.attachment_style = 'Fearful' and p.attachment_style in ('Anxious', 'Avoidant'))
              or (p.attachment_style = 'Fearful' and v.attachment_style in ('Anxious', 'Avoidant')) then 0.40
            when v.attachment_style = 'Avoidant' and p.attachment_style = 'Avoidant' then 0.50
            when v.attachment_style = 'Anxious' and p.attachment_style = 'Anxious' then 0.60
            when (v.attachment_style = 'Secure' and p.attachment_style = 'Fearful')
              or (p.attachment_style = 'Secure' and v.attachment_style = 'Fearful') then 0.75
            when (v.attachment_style = 'Secure' and p.attachment_style = 'Avoidant')
              or (p.attachment_style = 'Secure' and v.attachment_style = 'Avoidant') then 0.80
            when (v.attachment_style = 'Secure' and p.attachment_style = 'Anxious')
              or (p.attachment_style = 'Secure' and v.attachment_style = 'Anxious') then 0.85
            else 1.0
          end
      )::double precision as penalty_multiplier
    from viewer v
    join public.profiles p on p.id <> v.id
    join auth.users u on u.id = p.id
    cross join lateral (
      select case
        when v.latitude between -90 and 90 and v.longitude between -180 and 180
          and p.latitude between -90 and 90 and p.longitude between -180 and 180
        then 12742 * asin(least(1, sqrt(
          sin(radians(p.latitude - v.latitude) / 2)^2
          + cos(radians(v.latitude)) * cos(radians(p.latitude))
            * sin(radians(p.longitude - v.longitude) / 2)^2
        )))
      end as distance_km
    ) location
    where nullif(btrim(p.top_priority), '') is not null and p.status = 'ACTIVE'
      and p.age between greatest(18, v.age / 2 + 7) and (v.age::bigint - 7) * 2
      and v.age between greatest(18, p.age / 2 + 7) and (p.age::bigint - 7) * 2
      and (v.orientation = 'bi' or (
        v.gender <> 'other' and p.gender <> 'other'
        and (
          (v.orientation = 'hetero' and v.gender <> p.gender)
          or (v.orientation = 'homo' and v.gender = p.gender)
        )
      ))
      and (p.orientation = 'bi' or (
        p.gender <> 'other' and v.gender <> 'other'
        and (
          (p.orientation = 'hetero' and p.gender <> v.gender)
          or (p.orientation = 'homo' and p.gender = v.gender)
        )
      ))
      and (v.search_radius >= 500 or location.distance_km <= v.search_radius)
      and not exists (
        select from public.profile_reports r
        where (r.reporter_id = v.id and r.reported_id = p.id)
          or (r.reporter_id = p.id and r.reported_id = v.id)
      )
      and (
        not coalesce(v.verified_only, false)
        or exists (
          select from public.didit_liveness dl
          where dl.user_id = p.id and dl.state = 'verified'
        )
      )
  ), candidates as (
    select * from eligible
    order by
      case when variant in ('baseline', 'full_priorities', 'situations_control', 'values_and_situations') then same_priority end desc nulls last,
      case when variant in ('baseline', 'full_priorities', 'situations_control', 'values_and_situations') then exact_distance_km end nulls last,
      case when variant is distinct from 'baseline' and variant is distinct from 'full_priorities'
        and variant is distinct from 'situations_control' and variant is distinct from 'values_and_situations'
        then vector_distance end,
      id
    limit greatest(0, least(100, coalesce(max_limit, 100)))
  ), scoring as (
    select c.*, c.viewer_extraversion + c.extraversion - 1.0 as balance
    from candidates c
  ), comparison as (
    select s.*,
      round((
        (
          case when s.variant in ('baseline', 'full_priorities', 'situations_control', 'values_and_situations')
            then case when s.same_priority then 100.0 else 0.0 end
          when s.variant = 'without_extraversion'
            then (60.0 * s.similarity + s.age_bonus)
          else least(100.0, (60.0 * s.similarity + 40.0 * (1.0 - least(1.0, greatest(s.balance, -s.balance * 0.5))) + s.age_bonus))
          end
        ) * s.penalty_multiplier
      )::numeric, 1)::double precision as score,
      case when s.variant in ('full_priorities', 'situations_control', 'values_and_situations')
        and s.viewer_distribution is not null and s.candidate_distribution is not null
      then round((
        10.0 * (
          select sum(least(s.viewer_distribution[k], s.candidate_distribution[k]))
          from generate_series(1, 5) positions(k)
        ) * s.penalty_multiplier
      )::numeric, 1)::double precision end as overlap_score
    from scoring s
  ), positions as (
    select c.*, row_number() over (order by c.score desc,
      case when c.variant in ('baseline', 'full_priorities', 'situations_control', 'values_and_situations') then c.exact_distance_km end nulls last,
      case when c.variant is distinct from 'baseline' and c.variant is distinct from 'full_priorities'
        and c.variant is distinct from 'situations_control' and c.variant is distinct from 'values_and_situations'
        then c.vector_distance end,
      c.id) as base_position
    from comparison c
  ), full_slots as (
    select p.base_position, row_number() over (order by p.base_position) as slot
    from positions p
    where p.overlap_score is not null
  ), full_order as (
    select p.id, row_number() over (
      order by p.overlap_score desc, p.exact_distance_km nulls last, p.id
    ) as slot
    from positions p
    where p.overlap_score is not null
  ), value_positions as (
    select p.*, coalesce(slots.base_position, p.base_position) as value_position
    from positions p
    left join full_order f on f.id = p.id
    left join full_slots slots on slots.slot = f.slot
  ), situation_comparison as (
    select p.*,
      case when p.variant = 'values_and_situations' and p.overlap_score is not null
        and p.viewer_situations is not null and p.candidate_situations is not null
      then round(((0.7 * p.overlap_score + 30.0 * (1.0 - (
        select avg(abs(p.viewer_situations[k] - p.candidate_situations[k])) / 10000.0
        from generate_series(1, 3) items(k)
      )) * p.penalty_multiplier))::numeric, 1)::double precision end as blended_score
    from value_positions p
  ), situation_slots as (
    select s.id, s.value_position,
      row_number() over (order by s.value_position) as slot,
      row_number() over (
        order by s.blended_score desc, s.exact_distance_km nulls last, s.id
      ) as blended_rank
    from situation_comparison s
    where s.blended_score is not null
  )
  select s.id, s.name, s.age, s.city, s.top_priority, s.shared_reflection, s.distance_km,
    coalesce(s.blended_score, s.overlap_score, s.score)::double precision
  from situation_comparison s
  left join situation_slots ranked on ranked.id = s.id
  left join situation_slots target on target.slot = ranked.blended_rank
  order by coalesce(target.value_position, s.value_position);
$$;

create or replace function profile_private.validate_new_match()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  partner uuid;
  v public.profiles%rowtype;
  p public.profiles%rowtype;
  sim double precision;
  balance double precision;
  age_bonus integer;
  penalty_mult double precision;
begin
  if caller is null then
    return new;
  end if;

  if new.user_p is null or new.user_q is null or new.user_p >= new.user_q then
    raise exception 'Invalid match participants' using errcode = '22023';
  end if;

  if caller not in (new.user_p, new.user_q) then
    raise exception 'Caller is not a participant' using errcode = '42501';
  end if;

  partner := case when new.user_p = caller then new.user_q else new.user_p end;

  select * into v from public.profiles where id = caller;
  select * into p from public.profiles where id = partner;

  if not found or v.id is null or nullif(btrim(p.top_priority), '') is null or p.status <> 'ACTIVE'
    or not exists (select from auth.users where id = partner)
    or exists (
      select from public.profile_reports r
      where (r.reporter_id = caller and r.reported_id = partner)
        or (r.reporter_id = partner and r.reported_id = caller)
    ) then
    raise exception 'Target profile unavailable' using errcode = '42501';
  end if;

  if not coalesce((
    p.age between greatest(18, v.age / 2 + 7) and (v.age::bigint - 7) * 2
    and v.age between greatest(18, p.age / 2 + 7) and (p.age::bigint - 7) * 2
    and (v.orientation = 'bi' or (
      v.gender <> 'other' and p.gender <> 'other'
      and ((v.orientation = 'hetero' and v.gender <> p.gender)
        or (v.orientation = 'homo' and v.gender = p.gender))
    ))
    and (p.orientation = 'bi' or (
      p.gender <> 'other' and v.gender <> 'other'
      and ((p.orientation = 'hetero' and p.gender <> v.gender)
        or (p.orientation = 'homo' and p.gender = v.gender))
    ))
  ), false) then
    raise exception 'Incompatible match preferences' using errcode = '42501';
  end if;

  sim := 1 - sqrt(
    (least(1, greatest(0, coalesce(p.cognitive_depth, 0.5)))
      - least(1, greatest(0, coalesce(v.cognitive_depth, 0.5))))^2
    + (least(1, greatest(0, coalesce(p.conscientiousness, 0.5)))
      - least(1, greatest(0, coalesce(v.conscientiousness, 0.5))))^2
  ) / sqrt(2.0);
  balance := least(1, greatest(0, coalesce(v.extraversion, 0.5)))
    + least(1, greatest(0, coalesce(p.extraversion, 0.5))) - 1.0;
  age_bonus := case
    when abs(v.age - p.age) <= 2 then 10
    when abs(v.age - p.age) <= 5 then 5
    else 0
  end;

  penalty_mult :=
    (case when coalesce(p.redemption_quota, 0) > 0 then 0.5 else 1.0 end)
    * (case when coalesce(v.redemption_quota, 0) > 0 then 0.5 else 1.0 end)
    * (case when coalesce(p.ghosting_count, 0) = 0 then 1.0 when p.ghosting_count = 1 then 0.70 else 0.40 end)
    * (case when coalesce(v.ghosting_count, 0) = 0 then 1.0 when v.ghosting_count = 1 then 0.70 else 0.40 end);

  new.ev_score := least(100, greatest(0, round((
    (60 * sim + 40 * (1 - least(1, greatest(balance, -balance * 0.5))) + age_bonus) * penalty_mult
  )::numeric, 1)))::real;

  return new;
end;
$$;

-- 3. Expose Didit verification badge on recommended profiles & conversation partners
drop function if exists public.get_recommended_profiles(integer);
drop function if exists profile_private.get_recommended_profiles(integer);

create function profile_private.get_recommended_profiles(max_limit integer)
returns table (
  id uuid,
  name text,
  age integer,
  city text,
  top_priority text,
  shared_reflection varchar,
  distance_km integer,
  score double precision,
  featured_prompt text,
  interests text[],
  favorite_song jsonb,
  priority_distribution smallint[],
  voice_intro_path text,
  voice_intro_duration smallint,
  liveness_verified boolean
)
language sql stable security definer set search_path = ''
as $$
  select
    r.id,
    r.name,
    r.age,
    r.city,
    r.top_priority,
    r.shared_reflection,
    r.distance_km,
    r.score,
    p.featured_prompt,
    array[]::text[] as interests,
    p.favorite_song,
    p.priority_distribution,
    p.voice_intro_path,
    p.voice_intro_duration,
    exists(
      select 1 from public.didit_liveness dl
      where dl.user_id = p.id and dl.state = 'verified'
    ) as liveness_verified
  from profile_private.get_recommended_matches(max_limit) with ordinality
    as r(id, name, age, city, top_priority, shared_reflection, distance_km, score, rank_order)
  join public.profiles p on p.id = r.id
  where (select auth.uid()) is not null
  order by r.rank_order;
$$;

create function public.get_recommended_profiles(max_limit integer default 100)
returns table (
  id uuid,
  name text,
  age integer,
  city text,
  top_priority text,
  shared_reflection varchar,
  distance_km integer,
  score double precision,
  featured_prompt text,
  interests text[],
  favorite_song jsonb,
  priority_distribution smallint[],
  voice_intro_path text,
  voice_intro_duration smallint,
  liveness_verified boolean
)
language sql stable security invoker set search_path = ''
as $$
  select * from profile_private.get_recommended_profiles(max_limit);
$$;

revoke all on function profile_private.get_recommended_profiles(integer) from public, anon, service_role;
revoke all on function public.get_recommended_profiles(integer) from public, anon, service_role;
grant execute on function profile_private.get_recommended_profiles(integer) to authenticated;
grant execute on function public.get_recommended_profiles(integer) to authenticated;

drop function if exists public.get_conversation_partners(uuid[]);
drop function if exists profile_private.get_conversation_partners(uuid[]);

create function profile_private.get_conversation_partners(partner_ids uuid[])
returns table (
  id uuid, name text, age integer, city text, top_priority text, shared_reflection varchar,
  liveness_verified boolean
)
language sql stable security definer set search_path = ''
as $$
  select
    p.id, p.name, p.age, p.city, p.top_priority, p.shared_reflection,
    exists(
      select 1 from public.didit_liveness dl
      where dl.user_id = p.id and dl.state = 'verified'
    ) as liveness_verified
  from public.profiles p
  where p.id = any(partner_ids)
    and exists (
      select from public.matches m
      where (m.user_p = (select auth.uid()) and m.user_q = p.id)
        or (m.user_q = (select auth.uid()) and m.user_p = p.id)
    );
$$;

create function public.get_conversation_partners(partner_ids uuid[])
returns table (
  id uuid, name text, age integer, city text, top_priority text, shared_reflection varchar,
  liveness_verified boolean
)
language sql stable security invoker set search_path = ''
as $$
  select * from profile_private.get_conversation_partners(partner_ids);
$$;

revoke all on function profile_private.get_conversation_partners(uuid[]) from public, anon, service_role;
revoke all on function public.get_conversation_partners(uuid[]) from public, anon, service_role;
grant execute on function profile_private.get_conversation_partners(uuid[]) to authenticated;
grant execute on function public.get_conversation_partners(uuid[]) to authenticated;

-- 4. Chat upgrades: reply to specific messages, chat photos, and emoji reactions
alter table public.messages
  add column if not exists reply_to_message_id uuid references public.messages(id) on delete set null;

create index if not exists messages_reply_to_idx
  on public.messages (reply_to_message_id)
  where reply_to_message_id is not null;

create or replace function public.require_open_conversation() returns trigger
language plpgsql security definer set search_path = ''
as $policy$
declare
  partner uuid;
  target_text text;
  target_duration real;
  target_media text;
begin
  select case when m.user_p = new.sender_id then m.user_q else m.user_p end
    into partner from public.matches m
    where m.id = new.match_id and m.status = 'active' and new.sender_id in (m.user_p, m.user_q)
    for update;
  if not found then
    raise exception 'Conversation is closed' using errcode = '42501';
  end if;
  if exists (
    select from profile_private.shared_conversation_questions q
    where q.match_id = new.match_id and q.required and (q.answer_p is null or q.answer_q is null)
  ) then
    raise exception 'Both answers are required before sending messages' using errcode = '42501';
  end if;

  if new.reply_to_message_id is not null then
    select msg.message_text, msg.duration, msg.media_url
      into target_text, target_duration, target_media
      from public.messages msg
      where msg.id = new.reply_to_message_id and msg.match_id = new.match_id;
    if not found then
      new.reply_to_message_id := null;
      new.reply_context := null;
    else
      new.reply_context := left(
        coalesce(
          nullif(btrim(target_text), ''),
          case
            when target_duration is not null then 'Hlasová správa'
            when target_media like 'chat-images/%' then 'Fotka'
            else 'GIF'
          end
        ),
        400
      );
    end if;
  elsif new.reply_context is not null and (
    nullif(btrim(new.message_text), '') is null
    or not (
      (
        exists (select from public.profiles p where p.id = partner and p.shared_reflection = new.reply_context)
        and not exists (select from public.messages m where m.match_id = new.match_id)
      )
      or exists (
        select from profile_private.shared_conversation_questions q
        join public.matches m on m.id = q.match_id
        where q.match_id = new.match_id and not q.voice_required and q.answer_p is not null and q.answer_q is not null
          and new.reply_context = case when m.user_p = partner then q.answer_p else q.answer_q end
      )
    )
  ) then
    new.reply_context := null;
  end if;
  return new;
end;
$policy$;

-- Re-enable private chat photos securely in chat-images bucket
drop policy if exists "Owners list own legacy chat images for cleanup" on storage.objects;
drop policy if exists "Participants upload own chat images" on storage.objects;
drop policy if exists "Owners and conversation recipients read chat images" on storage.objects;

create policy "Participants upload own chat images"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'chat-images'
  and storage.foldername(name) = array[(select auth.uid())::text]
  and storage.filename(name) ~ '^[0-9a-f-]{36}_[0-9a-f-]{36}[.](jpg|png|webp)$'
  and exists (
    select from public.matches m
    where m.id::text = split_part(storage.filename(name), '_', 1)
      and m.status = 'active' and (select auth.uid()) in (m.user_p, m.user_q)
  )
);

create policy "Owners and conversation recipients read chat images"
on storage.objects for select to authenticated
using (
  bucket_id = 'chat-images' and (
    storage.foldername(name) = array[(select auth.uid())::text]
    or exists (
      select from public.matches m
      join public.messages msg on msg.match_id = m.id
      where m.id::text = split_part(storage.filename(name), '_', 1)
        and m.status = 'active' and (select auth.uid()) in (m.user_p, m.user_q)
        and msg.media_url = 'chat-images/' || storage.objects.name
    )
  )
);

create or replace function profile_private.validate_chat_media()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  image_path text;
  expected_image text := new.sender_id::text || '/' || new.match_id::text || '_' || new.id::text;
begin
  if new.duration is not null then
    if new.duration > 0 and new.duration < 'Infinity'::real
      and new.media_url ~ ('^matches/' || new.match_id::text || '/' || new.id::text || '\.(wav|m4a|aac|ogg|webm)$')
      and exists (
        select from storage.objects where bucket_id = 'voice-messages' and name = new.media_url
      )
    then
      return new;
    end if;
  elsif new.media_url like 'chat-images/%' then
    image_path := substr(new.media_url, length('chat-images/') + 1);
    if image_path in (expected_image || '.jpg', expected_image || '.png', expected_image || '.webp')
      and exists (
        select from storage.objects where bucket_id = 'chat-images' and name = image_path
      )
    then
      return new;
    end if;
  elsif new.media_url = any(array[
    'https://media.giphy.com/media/EKrFksrzxQxlb5ahiq/200w.gif',
    'https://media.giphy.com/media/MPxg9U887PS0B8XT4J/200w.gif',
    'https://media.giphy.com/media/Wj116ZszUZEwRIoz0j/200w.gif',
    'https://media.giphy.com/media/9Ekme9q1d8rEImpvFu/200w.gif',
    'https://media.giphy.com/media/VHtuGwzaT0p9uc1Fyi/200w.gif',
    'https://media.giphy.com/media/SLhS4qdH5XsissZ7cV/200w.gif',
    'https://media.giphy.com/media/TlK63ETpu0aX6eJBRu0/200w.gif',
    'https://media.giphy.com/media/l0K4m0mzkJDAIdhHW/200w.gif',
    'https://media.giphy.com/media/3o6Zt0KNPZgqZlCu6k/200w.gif',
    'https://media.giphy.com/media/IdmZ0ECRI5OzJZwEpT/200w.gif',
    'https://media.giphy.com/media/S01epno8jedbadR94l/200w.gif',
    'https://media.giphy.com/media/l0K45fwBufXrJM2jK/200w.gif',
    'https://media.giphy.com/media/Y2VBz2SExrnyxRqGO1/200w.gif',
    'https://media.giphy.com/media/G4A47qhLk2r3jC7eSu/200w.gif',
    'https://media.giphy.com/media/G5MDBwmdTrVMpuRJix/200w.gif',
    'https://media.giphy.com/media/l0MYy2GInHvLon2jS/200w.gif',
    'https://media.giphy.com/media/l0HlU58VINoTOW6Fa/200w.gif',
    'https://media.giphy.com/media/l2QDYGQQKKNGq6mhq/200w.gif',
    'https://media.giphy.com/media/XwEDiXDF4R6LLtyTFR/200w.gif',
    'https://media.giphy.com/media/3ohs7Qa1M9DxGaI94A/200w.gif',
    'https://media.giphy.com/media/QVvJOcVF7vxhOcL2N9/200w.gif',
    'https://media.giphy.com/media/Yle9Yz9izeVRyiwavn/200w.gif',
    'https://media.giphy.com/media/bnOIY81AEMa4llyfFI/200w.gif',
    'https://media.giphy.com/media/JRQeedL8rzLlSvimz9/200w.gif'
  ]) or exists (
    select from profile_private.provider_chat_gifs
    where url = new.media_url and approved_until > now()
  ) then
    return new;
  end if;

  raise exception 'This chat attachment is not allowed' using errcode = '22023';
end;
$$;

-- Emoji reactions on individual messages
create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('❤️', '😂', '😮', '👍', '😢', '🔥')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

create index if not exists message_reactions_message_idx on public.message_reactions (message_id);

alter table public.message_reactions enable row level security;

create policy "Active match members read message reactions"
on public.message_reactions for select to authenticated
using (
  exists (
    select 1
    from public.messages msg
    join public.matches m on m.id = msg.match_id
    where msg.id = message_reactions.message_id
      and m.status = 'active'
      and (select auth.uid()) in (m.user_p, m.user_q)
  )
);

create policy "Active match members set own message reactions"
on public.message_reactions for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.messages msg
    join public.matches m on m.id = msg.match_id
    where msg.id = message_reactions.message_id
      and m.status = 'active'
      and (select auth.uid()) in (m.user_p, m.user_q)
  )
);

create policy "Active match members update own message reactions"
on public.message_reactions for update to authenticated
using (user_id = (select auth.uid()))
with check (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.messages msg
    join public.matches m on m.id = msg.match_id
    where msg.id = message_reactions.message_id
      and m.status = 'active'
      and (select auth.uid()) in (m.user_p, m.user_q)
  )
);

create policy "Users delete own message reactions"
on public.message_reactions for delete to authenticated
using (user_id = (select auth.uid()));

do $publication$
begin
  if exists (select from pg_publication where pubname = 'supabase_realtime' and not puballtables)
    and not exists (select from pg_publication_tables where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'message_reactions') then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
end;
$publication$;

-- 5. Cross-platform push notifications (Android FCM + iOS Expo/APNs) and granular toggles
alter table profile_private.voice_reply_devices
  add column if not exists platform text not null default 'android' check (platform in ('android', 'ios')),
  add column if not exists new_matches boolean not null default true;

alter table profile_private.voice_reply_deliveries
  add column if not exists notification_kind text not null default 'voice_reply'
    check (notification_kind in ('voice_reply', 'message', 'new_match'));

create function profile_private.register_push_device(
  p_token text,
  p_platform text,
  p_voice_replies boolean,
  p_chat_messages boolean,
  p_new_matches boolean,
  p_preview_audience uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  active_session uuid := (auth.jwt() ->> 'session_id')::uuid;
begin
  perform 1 from auth.sessions s where s.id = active_session and s.user_id = caller for update;
  if not found then
    raise exception 'A live session is required' using errcode = '42501';
  end if;
  if p_token is null or char_length(p_token) not between 20 and 1024 then
    raise exception 'Invalid device token' using errcode = '22023';
  end if;
  if p_platform is null or p_platform not in ('android', 'ios') then
    raise exception 'Unsupported platform' using errcode = '22023';
  end if;

  delete from profile_private.voice_reply_devices
  where token = p_token and session_id <> active_session;

  insert into profile_private.voice_reply_devices as device (
    token, session_id, user_id, platform, voice_replies, chat_messages, new_matches, preview_audience, updated_at
  )
  values (
    p_token, active_session, caller, p_platform,
    coalesce(p_voice_replies, true),
    coalesce(p_chat_messages, true),
    coalesce(p_new_matches, true),
    p_preview_audience,
    now()
  )
  on conflict (session_id) do update set
    token = excluded.token,
    platform = excluded.platform,
    voice_replies = coalesce(p_voice_replies, device.voice_replies),
    chat_messages = coalesce(p_chat_messages, device.chat_messages),
    new_matches = coalesce(p_new_matches, device.new_matches),
    preview_audience = coalesce(p_preview_audience, device.preview_audience),
    updated_at = now();

  delete from profile_private.voice_reply_devices stale
  where stale.user_id = caller
    and stale.session_id in (
      select d.session_id
      from profile_private.voice_reply_devices d
      where d.user_id = caller
      order by d.updated_at desc, d.session_id desc
      offset 10
    );
end;
$$;

create function public.register_push_device(
  p_token text,
  p_platform text,
  p_voice_replies boolean,
  p_chat_messages boolean,
  p_new_matches boolean,
  p_preview_audience uuid
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select profile_private.register_push_device(
    p_token, p_platform, p_voice_replies, p_chat_messages, p_new_matches, p_preview_audience
  );
$$;

create function profile_private.notification_options()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'voice_replies', d.voice_replies,
    'chat_messages', d.chat_messages,
    'new_matches', d.new_matches
  )
  from profile_private.voice_reply_devices d
  where d.user_id = auth.uid() and d.session_id = (auth.jwt() ->> 'session_id')::uuid;
$$;

create function public.notification_options()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select profile_private.notification_options();
$$;

create function profile_private.set_notification_options(
  p_voice_replies boolean,
  p_chat_messages boolean,
  p_new_matches boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update profile_private.voice_reply_devices
  set
    voice_replies = coalesce(p_voice_replies, voice_replies),
    chat_messages = coalesce(p_chat_messages, chat_messages),
    new_matches = coalesce(p_new_matches, new_matches),
    updated_at = now()
  where user_id = auth.uid() and session_id = (auth.jwt() ->> 'session_id')::uuid;
  if not found then
    raise exception 'This device is not registered' using errcode = '42501';
  end if;
end;
$$;

create function public.set_notification_options(
  p_voice_replies boolean,
  p_chat_messages boolean,
  p_new_matches boolean
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select profile_private.set_notification_options(p_voice_replies, p_chat_messages, p_new_matches);
$$;

create function profile_private.enqueue_push_notification(
  p_match_id uuid, p_recipient uuid, p_kind text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  delivery_ticket uuid;
begin
  if p_recipient is null or p_kind not in ('voice_reply', 'message', 'new_match') then
    return;
  end if;
  if not exists (
    select from profile_private.voice_reply_devices d
    where d.user_id = p_recipient
      and case
        when p_kind = 'message' then d.chat_messages
        when p_kind = 'new_match' then d.new_matches
        else d.voice_replies
      end
  ) or not public.voice_reply_push_available() then
    return;
  end if;

  insert into profile_private.voice_reply_deliveries (
    match_id, recipient, is_message, notification_kind, next_attempt_at
  )
  values (
    p_match_id, p_recipient, p_kind = 'message', p_kind, now() + interval '30 seconds'
  )
  returning ticket into delivery_ticket;
  perform profile_private.dispatch_android_notification(delivery_ticket);
exception when others then
  raise warning 'Failed to enqueue push notification (%)', sqlstate;
end;
$$;

create or replace function profile_private.queue_voice_reply_notification()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  recipient_id uuid;
begin
  -- First answer submitted: notify partner of a new shared question / connection
  if old.answer_p is null and old.answer_q is null and (new.answer_p is not null or new.answer_q is not null) then
    select case when new.answer_p is not null then m.user_q else m.user_p end into recipient_id
    from public.matches m where m.id = new.match_id and m.status = 'active';
    perform profile_private.enqueue_push_notification(new.match_id, recipient_id, 'new_match');
  -- Second answer submitted: notify first responder that both answers are ready
  elsif (old.answer_p is not null or old.answer_q is not null) and new.answer_p is not null and new.answer_q is not null then
    select case when old.answer_p is not null then m.user_p else m.user_q end into recipient_id
    from public.matches m where m.id = new.match_id and m.status = 'active';
    perform profile_private.enqueue_push_notification(new.match_id, recipient_id, 'voice_reply');
  end if;
  return new;
end;
$$;

drop trigger if exists queue_voice_reply_notification on profile_private.shared_conversation_questions;
create trigger queue_voice_reply_notification
after update on profile_private.shared_conversation_questions
for each row
when (
  not new.skipped and (
    (old.answer_p is null and old.answer_q is null and (new.answer_p is not null or new.answer_q is not null))
    or ((old.answer_p is null or old.answer_q is null) and new.answer_p is not null and new.answer_q is not null)
  )
)
execute function profile_private.queue_voice_reply_notification();

create or replace function profile_private.queue_chat_message_notification()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  recipient_id uuid;
begin
  select case when new.sender_id = m.user_p then m.user_q else m.user_p end into recipient_id
  from public.matches m
  where m.id = new.match_id and m.status = 'active' and new.sender_id in (m.user_p, m.user_q);
  perform profile_private.enqueue_push_notification(new.match_id, recipient_id, 'message');
  return new;
end;
$$;

create function public.claim_push_notification_attempt(p_ticket uuid)
returns table (
  lease uuid,
  device_session uuid,
  token text,
  platform text,
  is_message boolean,
  notification_kind text,
  sender_name text,
  audience uuid,
  sender_gender text
)
language sql security definer set search_path = ''
as $$
  with delivery as (
    update profile_private.voice_reply_deliveries queued
    set lease = gen_random_uuid(),
        lease_expires_at = now() + interval '45 seconds',
        attempt_count = queued.attempt_count + 1
    where queued.ticket = p_ticket
      and queued.expires_at > now()
      and (queued.lease_expires_at is null or queued.lease_expires_at <= now())
    returning queued.*
  )
  select
    e.lease,
    devices.session_id,
    devices.token,
    devices.platform,
    e.is_message,
    e.notification_kind,
    devices.sender_name,
    devices.preview_audience,
    devices.sender_gender
  from delivery e
  left join lateral (
    select
      d.session_id,
      d.token,
      d.platform,
      d.preview_audience,
      case when d.preview_audience is not null then nullif(btrim(p.name), '') end as sender_name,
      case when d.preview_audience is not null then p.gender end as sender_gender
    from public.matches m
    join profile_private.voice_reply_devices d on d.user_id = e.recipient
    join auth.sessions s on s.id = d.session_id and s.user_id = d.user_id
    left join public.profiles p on p.id = case when e.recipient = m.user_p then m.user_q else m.user_p end
    where m.id = e.match_id and m.status = 'active' and e.recipient in (m.user_p, m.user_q)
      and (s.not_after is null or s.not_after > now())
      and not (d.session_id = any(e.settled_sessions))
      and case
        when e.notification_kind = 'message' or e.is_message then d.chat_messages
        when e.notification_kind = 'new_match' then d.new_matches
        else d.voice_replies and exists (
          select from profile_private.shared_conversation_questions q
          where q.match_id = e.match_id and q.voice_required and q.answer_p is not null and q.answer_q is not null
        )
      end
    order by d.updated_at desc, d.session_id desc
    limit 10
  ) devices on true;
$$;

revoke all on function profile_private.register_push_device(text, text, boolean, boolean, boolean, uuid)
  from public, anon, authenticated;
revoke all on function public.register_push_device(text, text, boolean, boolean, boolean, uuid)
  from public, anon;
grant execute on function profile_private.register_push_device(text, text, boolean, boolean, boolean, uuid)
  to service_role;
grant execute on function public.register_push_device(text, text, boolean, boolean, boolean, uuid)
  to authenticated, service_role;

revoke all on function profile_private.notification_options() from public, anon, authenticated;
revoke all on function public.notification_options() from public, anon;
grant execute on function profile_private.notification_options() to service_role;
grant execute on function public.notification_options() to authenticated, service_role;

revoke all on function profile_private.set_notification_options(boolean, boolean, boolean)
  from public, anon, authenticated;
revoke all on function public.set_notification_options(boolean, boolean, boolean)
  from public, anon;
grant execute on function profile_private.set_notification_options(boolean, boolean, boolean)
  to service_role;
grant execute on function public.set_notification_options(boolean, boolean, boolean)
  to authenticated, service_role;

revoke all on function profile_private.enqueue_push_notification(uuid, uuid, text)
  from public, anon, authenticated;
revoke all on function public.claim_push_notification_attempt(uuid)
  from public, anon, authenticated;
grant execute on function public.claim_push_notification_attempt(uuid) to service_role;

notify pgrst, 'reload schema';
