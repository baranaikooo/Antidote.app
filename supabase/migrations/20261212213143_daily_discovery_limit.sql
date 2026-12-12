-- Persist each viewer's 3 daily discovery picks so opening a chat or reporting does not reveal a 4th profile on the same day.
create table profile_private.daily_discovery_picks (
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  pick_date date not null,
  candidate_id uuid not null references public.profiles(id) on delete cascade,
  position smallint not null check (position between 1 and 3),
  created_at timestamptz not null default now(),
  primary key (viewer_id, pick_date, candidate_id),
  unique (viewer_id, pick_date, position),
  check (viewer_id <> candidate_id)
);

create index daily_discovery_picks_candidate_idx
  on profile_private.daily_discovery_picks (candidate_id, pick_date);

alter table profile_private.daily_discovery_picks enable row level security;
revoke all on profile_private.daily_discovery_picks from public, anon, authenticated, service_role;

create or replace function profile_private.get_recommended_profiles(max_limit integer)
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
begin
  if viewer is null or capped_limit = 0 or profile_private.discovery_paused() then
    return;
  end if;

  -- Serialize daily pick assignment per viewer so concurrent refreshes cannot exceed 3 picks.
  perform pg_advisory_xact_lock(hashtextextended(viewer::text, 703));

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
    ranked as (
      select r.id, r.rank_order
      from profile_private.get_recommended_matches(100) with ordinality
        as r(id, name, age, city, top_priority, shared_reflection, distance_km, score, rank_order)
      where not exists (
        select 1 from current_matches cm where cm.partner_id = r.id
      )
      and not exists (
        select 1 from profile_private.daily_discovery_picks dp
        where dp.viewer_id = viewer
          and dp.pick_date = today
          and dp.candidate_id = r.id
      )
      order by r.rank_order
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
    ),
    numbered as (
      select r.id, row_number() over (order by r.rank_order) as slot_idx
      from ranked r
    )
    insert into profile_private.daily_discovery_picks (viewer_id, pick_date, candidate_id, position)
    select viewer, today, n.id, f.pos::smallint
    from numbered n
    join free_slots f on f.slot_idx = n.slot_idx
    on conflict do nothing;
  end if;

  return query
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
  from profile_private.daily_discovery_picks dp
  join profile_private.get_recommended_matches(100)
    as r(id, name, age, city, top_priority, shared_reflection, distance_km, score)
    on r.id = dp.candidate_id
  join public.profiles p on p.id = r.id
  where dp.viewer_id = viewer
    and dp.pick_date = today
  order by dp.position
  limit capped_limit;
end;
$$;

create or replace function public.get_recommended_profiles(max_limit integer default 100)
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

create or replace function profile_private.check_daily_discovery_pick()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  partner uuid;
  today date := (now() at time zone 'Europe/Bratislava')::date;
begin
  if caller is null then
    return new;
  end if;

  if caller not in (new.user_p, new.user_q) then
    raise exception 'Caller is not a participant' using errcode = '42501';
  end if;

  partner := case when new.user_p = caller then new.user_q else new.user_p end;

  if not exists (
    select 1
    from profile_private.daily_discovery_picks dp
    where dp.viewer_id = caller
      and dp.candidate_id = partner
      and (
        dp.pick_date = today
        or (
          dp.pick_date = today - 1
          and not exists (
            select 1 from profile_private.daily_discovery_picks cur
            where cur.viewer_id = caller and cur.pick_date = today
          )
        )
      )
  ) then
    raise exception 'Profile unavailable' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke all on function profile_private.check_daily_discovery_pick() from public, anon, authenticated;
drop trigger if exists check_daily_discovery_pick on public.matches;
create trigger check_daily_discovery_pick
  before insert on public.matches
  for each row
  execute function profile_private.check_daily_discovery_pick();
