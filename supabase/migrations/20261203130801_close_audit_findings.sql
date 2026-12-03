-- Pause liveness until a server can verify it. Old flags were issued without that proof.
update public.profiles
set liveness_verified = false, verified_at = null
where liveness_verified or verified_at is not null;

alter table public.profiles add constraint profiles_liveness_paused
  check (not liveness_verified and verified_at is null);

update auth.users
set raw_user_meta_data = raw_user_meta_data - 'liveness_verified'
where raw_user_meta_data ? 'liveness_verified';

create or replace function public.list_shared_profile_video_paths(p_owner uuid)
returns table (path text)
language sql stable security definer set search_path = ''
as $$
  select media.path
  from public.media_snippets s
  join public.profiles p on p.id = s.user_id
  cross join lateral (
    select regexp_replace(split_part(s.video_url, '?', 1),
      '^https?://[^/]+/storage/v1/object/(sign|public)/media-snippets/', '') as path
  ) media
  where s.user_id = p_owner
    and split_part(media.path, '/', 1) = p_owner::text
    and not starts_with(split_part(media.path, '/', 2), 'liveness_')
    and (p_owner = (select auth.uid()) or exists (
      select from public.matches m where m.status = 'active' and m.is_unlocked
        and ((m.user_p = (select auth.uid()) and m.user_q = p_owner)
          or (m.user_q = (select auth.uid()) and m.user_p = p_owner))
    ))
  order by array_position(p.video_slot_order, (s.slot_index - 1)::smallint), s.slot_index;
$$;

create function profile_private.can_read_shared_snippet(p_name text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case when split_part(p_name, '/', 1) ~
    '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then exists (
    select from public.list_shared_profile_video_paths(split_part(p_name, '/', 1)::uuid) s
    where s.path = p_name
  ) else false end;
$$;
revoke all on function profile_private.can_read_shared_snippet(text) from public, anon, authenticated;
grant execute on function profile_private.can_read_shared_snippet(text) to authenticated;

drop policy "Read own or mutually shared media snippets" on storage.objects;
create policy "Read own or listed shared media snippets" on storage.objects for select to authenticated
  using (bucket_id = 'media-snippets' and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or profile_private.can_read_shared_snippet(name)
  ));

-- A deletion can span multiple Storage API requests. Prevent new uploads between batches.
create table profile_private.account_deletions (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table profile_private.account_deletions enable row level security;
revoke all on profile_private.account_deletions from public, anon, authenticated, service_role;

create function profile_private.can_upload_account_media()
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  perform 1 from auth.users where id = caller for share;
  return found and not exists (
    select from profile_private.account_deletions where user_id = caller
  );
end;
$$;
revoke all on function profile_private.can_upload_account_media() from public, anon, authenticated;
grant execute on function profile_private.can_upload_account_media() to authenticated;

create policy "Stop media inserts during account deletion" on storage.objects
  as restrictive for insert to authenticated with check (
    bucket_id not in ('media-snippets', 'voice-messages', 'question-voices', 'voice-intros', 'chat-images')
    or ((select profile_private.can_upload_account_media()) and (
      bucket_id <> 'media-snippets' or not starts_with(split_part(name, '/', 2), 'liveness_')
    ))
  );
create policy "Stop media updates during account deletion" on storage.objects
  as restrictive for update to authenticated with check (
    bucket_id not in ('media-snippets', 'voice-messages', 'question-voices', 'voice-intros', 'chat-images')
    or ((select profile_private.can_upload_account_media()) and (
      bucket_id <> 'media-snippets' or not starts_with(split_part(name, '/', 2), 'liveness_')
    ))
  );

create function profile_private.mark_account_deletion(p_user_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from auth.users where id = p_user_id for update;
  if found then
    insert into profile_private.account_deletions (user_id) values (p_user_id)
    on conflict do nothing;
  end if;
end;
$$;

create function profile_private.account_media(p_user_id uuid)
returns table (bucket_id text, name text)
language sql stable security definer set search_path = ''
as $$
  select o.bucket_id, o.name
  from storage.objects o
  where o.bucket_id in ('media-snippets', 'voice-messages', 'question-voices', 'voice-intros', 'chat-images')
    and (
      coalesce(o.owner_id, o.owner::text) = p_user_id::text
      or (o.owner_id is null and o.owner is null and (
        split_part(o.name, '/', 1) = p_user_id::text
        or (o.bucket_id = 'voice-messages' and exists (
          select from public.messages m where m.sender_id = p_user_id
            and regexp_replace(split_part(m.media_url, '?', 1),
              '^https?://[^/]+/storage/v1/object/(sign|public)/voice-messages/', '') = o.name
        ))
      ))
    )
  order by o.bucket_id, o.name
  limit 100;
$$;
revoke all on function profile_private.mark_account_deletion(uuid), profile_private.account_media(uuid)
  from public, anon, authenticated, service_role;

create function public.account_deletion_batch(p_user_id uuid)
returns table (bucket_id text, name text)
language plpgsql security definer set search_path = ''
as $$
begin
  perform profile_private.mark_account_deletion(p_user_id);
  return query select * from profile_private.account_media(p_user_id);
end;
$$;

create function public.finish_account_deletion(p_user_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform profile_private.mark_account_deletion(p_user_id);
  if exists (select from profile_private.account_media(p_user_id)) then
    raise exception 'Account media must be removed before deleting the account';
  end if;

  delete from public.profiles where id = p_user_id;
  delete from auth.users where id = p_user_id;
end;
$$;
revoke all on function public.account_deletion_batch(uuid), public.finish_account_deletion(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.account_deletion_batch(uuid), public.finish_account_deletion(uuid) to service_role;

-- Older clients can still delete an account after its media has been removed.
create or replace function public.delete_own_user()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  perform public.finish_account_deletion(auth.uid());
end;
$$;

-- Completed active profiles can be matched without a liveness flag.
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
      p.similarity_vector operator(public.<->) v.similarity_vector as vector_distance,
      least(1, greatest(0, coalesce(p.extraversion, 0.5))) as extraversion,
      least(1, greatest(0, coalesce(v.extraversion, 0.5))) as viewer_extraversion,
      1 - sqrt(
        (least(1, greatest(0, coalesce(p.cognitive_depth, 0.5)))
          - least(1, greatest(0, coalesce(v.cognitive_depth, 0.5))))^2
        + (least(1, greatest(0, coalesce(p.conscientiousness, 0.5)))
          - least(1, greatest(0, coalesce(v.conscientiousness, 0.5))))^2
      ) / sqrt(2.0) as similarity,
      case when abs(v.age - p.age) <= 2 then 10
        when abs(v.age - p.age) <= 5 then 5 else 0 end as age_bonus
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
      -- Apply the exact radius before rounding or limiting results.
      and (v.search_radius >= 500 or location.distance_km <= v.search_radius)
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
    select c.*, c.viewer_extraversion + c.extraversion
      - 1.0 as balance
    from candidates c
  ), comparison as (
    select s.*,
      case when s.variant in ('baseline', 'full_priorities', 'situations_control', 'values_and_situations') then case when s.same_priority then 100 else 0 end
        when s.variant = 'without_extraversion'
          then round((60 * s.similarity + s.age_bonus)::numeric, 1)
        else least(100, round((60 * s.similarity + 40 * (1 - least(1, greatest(s.balance, -s.balance * 0.5)))
          + s.age_bonus)::numeric, 1))
      end::double precision as score,
      case when s.variant in ('full_priorities', 'situations_control', 'values_and_situations')
        and s.viewer_distribution is not null and s.candidate_distribution is not null
      then 10 * (
        select sum(least(s.viewer_distribution[k], s.candidate_distribution[k]))
        from generate_series(1, 5) positions(k)
      ) end as overlap_score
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
    -- Candidates without complete data keep their original positions.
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
      then round((0.7 * p.overlap_score + 30 * (1 - (
        select avg(abs(p.viewer_situations[k] - p.candidate_situations[k])) / 10000
        from generate_series(1, 3) items(k)
      )))::numeric, 1) end as blended_score
    from value_positions p
  ), situation_slots as (
    -- Reorder only positions held by candidates with both comparable inputs.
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
    or not exists (select from auth.users where id = partner) then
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

  new.ev_score := least(100, greatest(0, round((
    60 * sim + 40 * (1 - least(1, greatest(balance, -balance * 0.5))) + age_bonus
  )::numeric, 1)))::real;

  return new;
end;
$$;
