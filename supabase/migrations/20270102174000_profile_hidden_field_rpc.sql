-- Expose intentionally hidden field metadata (and server-side enforce city/song hiding)
-- on get_recommended_profiles without leaking any raw profile_answers text.

create or replace function profile_private.extract_hidden_field(p_curiosity text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case
    when m.matched is null then null
    else jsonb_build_object(
      'field', m.matched[1],
      'reason', case when btrim(m.matched[2]) = '-' then '' else left(btrim(m.matched[2]), 120) end
    )
  end
  from (
    select (
      select regexp_match(btrim(line), '^Prefs \[[01]{5}\|(city|song|moments)\]:\s*(.*)$')
      from unnest(string_to_array(coalesce(p_curiosity, ''), E'\n')) as line
      where btrim(line) ~ '^Prefs \[[01]{5}\|(city|song|moments)\]:\s*(.*)$'
      limit 1
    ) as matched
  ) as m;
$$;

revoke all on function profile_private.extract_hidden_field(text)
  from public, anon, authenticated, service_role;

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
  liveness_verified boolean,
  hidden_field jsonb
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  viewer uuid := (select auth.uid());
  today date := (now() at time zone 'Europe/Bratislava')::date;
  existing_count integer;
  capped_limit integer := greatest(0, least(3, coalesce(max_limit, 3)));
  inbound_cap constant integer := 10;
  active_cap constant integer := 5;
  viewer_style text;
  viewer_variant text;
begin
  if viewer is null or capped_limit = 0 or profile_private.discovery_paused() then
    return;
  end if;

  -- Serialize daily pick assignment per viewer so concurrent refreshes cannot exceed 3 picks.
  perform pg_advisory_xact_lock(hashtextextended(viewer::text, 703));

  select p.attachment_style, a.variant
  into viewer_style, viewer_variant
  from public.profiles p
  left join profile_private.matching_pilot_assignments a on a.user_id = p.id
    and a.enrolled_at <= now() and now() < a.enrolled_at + interval '14 days'
  where p.id = viewer;

  select count(*)::integer into existing_count
  from profile_private.daily_discovery_picks dp
  where dp.viewer_id = viewer
    and dp.pick_date = today;

  if existing_count < 3 then
    with current_matches as (
      select
        case when m.user_p = viewer then m.user_q else m.user_p end as partner_id
      from public.matches m
      where m.user_p = viewer or m.user_q = viewer
    ),
    candidate_load as (
      select
        r.id,
        r.score,
        r.rank_order,
        p.attachment_style,
        (select count(*)::integer
         from profile_private.daily_discovery_picks dp
         where dp.candidate_id = r.id and dp.pick_date = today) as inbound_picks,
        (select count(*)::integer
         from public.matches m
         where m.status = 'active' and (m.user_p = r.id or m.user_q = r.id)) as active_matches
      from profile_private.get_recommended_matches(100) with ordinality
        as r(id, name, age, city, top_priority, shared_reflection, distance_km, score, rank_order)
      join public.profiles p on p.id = r.id
      where not exists (
        select 1 from current_matches cm where cm.partner_id = r.id
      )
      and not exists (
        select 1 from profile_private.daily_discovery_picks dp
        where dp.viewer_id = viewer
          and dp.pick_date = today
          and dp.candidate_id = r.id
      )
    ),
    weighted as (
      select
        cl.id,
        cl.rank_order,
        (cl.inbound_picks < inbound_cap and cl.active_matches < active_cap) as within_cap,
        case
          when viewer_variant = 'baseline' then cl.score
          else cl.score
            * profile_private.exposure_load_multiplier(cl.inbound_picks, cl.active_matches)
            * profile_private.reply_probability_multiplier(
                profile_private.estimate_mutual_reply_probability(
                  viewer, cl.id, viewer_style, cl.attachment_style
                )
              )
        end as adjusted_score
      from candidate_load cl
    ),
    -- Prefer candidates within inbound & active caps; only fall back to capped
    -- candidates if the pool would otherwise leave slots empty.
    ranked as (
      select
        w.id,
        row_number() over (order by w.within_cap desc, w.adjusted_score desc, w.rank_order) as slot_idx
      from weighted w
      order by w.within_cap desc, w.adjusted_score desc, w.rank_order
      limit (3 - existing_count)
    ),
    free_slots as (
      select s.pos, row_number() over (order by s.pos) as slot_idx
      from generate_series(1, 3) as s(pos)
      where not exists (
        select 1 from profile_private.daily_discovery_picks dp
        where dp.viewer_id = viewer
          and dp.pick_date = today
          and dp.position = s.pos
      )
    )
    insert into profile_private.daily_discovery_picks (viewer_id, pick_date, candidate_id, position)
    select viewer, today, r.id, f.pos::smallint
    from ranked r
    join free_slots f on f.slot_idx = r.slot_idx
    on conflict do nothing;
  end if;

  return query
  select
    r.id,
    r.name,
    r.age,
    case when (hf.hidden_field ->> 'field') = 'city' then null else r.city end as city,
    r.top_priority,
    r.shared_reflection,
    r.distance_km,
    case
      when viewer_variant = 'baseline' then r.score
      else least(100.0, greatest(0.0, round((
        r.score * profile_private.reply_probability_multiplier(
          profile_private.estimate_mutual_reply_probability(
            viewer, r.id, viewer_style, p.attachment_style
          )
        )
      )::numeric, 1)))::double precision
    end as score,
    p.featured_prompt,
    array[]::text[] as interests,
    case when (hf.hidden_field ->> 'field') = 'song' then null else p.favorite_song end as favorite_song,
    p.priority_distribution,
    p.voice_intro_path,
    p.voice_intro_duration,
    exists(
      select 1 from public.didit_liveness dl
      where dl.user_id = p.id and dl.state = 'verified'
    ) as liveness_verified,
    hf.hidden_field
  from profile_private.daily_discovery_picks dp
  join profile_private.get_recommended_matches(100)
    as r(id, name, age, city, top_priority, shared_reflection, distance_km, score)
    on r.id = dp.candidate_id
  join public.profiles p on p.id = r.id
  cross join lateral (
    select profile_private.extract_hidden_field(p.profile_answers ->> 'curiosity') as hidden_field
  ) as hf
  where dp.viewer_id = viewer
    and dp.pick_date = today
  order by dp.position
  limit capped_limit;
end;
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
  liveness_verified boolean,
  hidden_field jsonb
)
language sql
volatile
security invoker
set search_path = ''
as $$
  select * from profile_private.get_recommended_profiles(max_limit);
$$;

revoke all on function profile_private.get_recommended_profiles(integer) from public, anon, service_role;
revoke all on function public.get_recommended_profiles(integer) from public, anon, service_role;
grant execute on function profile_private.get_recommended_profiles(integer) to authenticated;
grant execute on function public.get_recommended_profiles(integer) to authenticated;

notify pgrst, 'reload schema';
