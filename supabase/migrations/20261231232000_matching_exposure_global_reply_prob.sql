-- Inbound exposure cap, empirical mutual reply probability, and daily global
-- maximum-weight b-matching batch.

-- 1. Empirical reply-probability stats (Beta-Binomial / Laplace smoothed).
create table if not exists profile_private.user_reply_stats (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  received_openers integer not null default 0 check (received_openers >= 0),
  replied_openers integer not null default 0 check (replied_openers >= 0),
  smoothed_reply_prob double precision not null default 0.5
    check (smoothed_reply_prob >= 0.0 and smoothed_reply_prob <= 1.0),
  updated_at timestamptz not null default now()
);

alter table profile_private.user_reply_stats enable row level security;
revoke all on profile_private.user_reply_stats from public, anon, authenticated, service_role;

create table if not exists profile_private.style_pair_coop_stats (
  style_a text not null,
  style_b text not null,
  total_outcomes integer not null default 0 check (total_outcomes >= 0),
  coop_outcomes integer not null default 0 check (coop_outcomes >= 0),
  smoothed_coop_prob double precision not null default 0.5
    check (smoothed_coop_prob >= 0.0 and smoothed_coop_prob <= 1.0),
  updated_at timestamptz not null default now(),
  primary key (style_a, style_b),
  check (style_a <= style_b)
);

alter table profile_private.style_pair_coop_stats enable row level security;
revoke all on profile_private.style_pair_coop_stats from public, anon, authenticated, service_role;

create table if not exists profile_private.daily_global_match_runs (
  pick_date date primary key,
  eligible_pairs integer not null default 0,
  assigned_picks integer not null default 0,
  total_weight double precision not null default 0.0,
  ran_at timestamptz not null default now()
);

alter table profile_private.daily_global_match_runs enable row level security;
revoke all on profile_private.daily_global_match_runs from public, anon, authenticated, service_role;

-- Helpful partial index for counting active conversations per participant.
create index if not exists matches_active_user_p_idx
  on public.matches (user_p)
  where status = 'active';
create index if not exists matches_active_user_q_idx
  on public.matches (user_q)
  where status = 'active';

create or replace function profile_private.refresh_reply_probability_stats()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Weak Beta(2, 2) prior -> neutral 0.50 when there is no history yet.
  prior_alpha constant double precision := 2.0;
  prior_beta constant double precision := 2.0;
begin
  -- Per-user directional reply probability from real match conversations.
  -- An opener is the first message in a match sent by the partner.
  -- A reply exists if this user sent at least one message in that match after the opener.
  insert into profile_private.user_reply_stats (
    user_id, received_openers, replied_openers, smoothed_reply_prob, updated_at
  )
  with first_msgs as (
    select
      m.id as match_id,
      m.user_p,
      m.user_q,
      fm.sender_id as opener_sender_id,
      fm.created_at as opener_at
    from public.matches m
    join lateral (
      select msg.sender_id, msg.created_at
      from public.messages msg
      where msg.match_id = m.id
      order by msg.created_at, msg.id
      limit 1
    ) fm on true
  ),
  observations as (
    select
      case when fm.opener_sender_id = fm.user_p then fm.user_q else fm.user_p end as recipient_id,
      exists (
        select 1
        from public.messages r
        where r.match_id = fm.match_id
          and r.sender_id = (case when fm.opener_sender_id = fm.user_p then fm.user_q else fm.user_p end)
          and r.created_at >= fm.opener_at
      ) as did_reply
    from first_msgs fm
  ),
  agg as (
    select
      o.recipient_id as user_id,
      count(*)::integer as received_openers,
      count(*) filter (where o.did_reply)::integer as replied_openers
    from observations o
    group by o.recipient_id
  )
  select
    p.id,
    coalesce(a.received_openers, 0),
    coalesce(a.replied_openers, 0),
    ((coalesce(a.replied_openers, 0) + prior_alpha)
      / (coalesce(a.received_openers, 0) + prior_alpha + prior_beta))::double precision,
    now()
  from public.profiles p
  left join agg a on a.user_id = p.id
  on conflict (user_id) do update
    set received_openers = excluded.received_openers,
        replied_openers = excluded.replied_openers,
        smoothed_reply_prob = excluded.smoothed_reply_prob,
        updated_at = excluded.updated_at;

  -- Attachment-style pair cooperation probability from match_feedback.
  insert into profile_private.style_pair_coop_stats (
    style_a, style_b, total_outcomes, coop_outcomes, smoothed_coop_prob, updated_at
  )
  select
    least(f.style_p, f.style_q) as style_a,
    greatest(f.style_p, f.style_q) as style_b,
    count(*)::integer as total_outcomes,
    count(*) filter (where f.cooperated)::integer as coop_outcomes,
    ((count(*) filter (where f.cooperated) + prior_alpha)
      / (count(*) + prior_alpha + prior_beta))::double precision,
    now()
  from public.match_feedback f
  where f.style_p is not null and f.style_q is not null
  group by least(f.style_p, f.style_q), greatest(f.style_p, f.style_q)
  on conflict (style_a, style_b) do update
    set total_outcomes = excluded.total_outcomes,
        coop_outcomes = excluded.coop_outcomes,
        smoothed_coop_prob = excluded.smoothed_coop_prob,
        updated_at = excluded.updated_at;
end;
$$;

revoke all on function profile_private.refresh_reply_probability_stats()
  from public, anon, authenticated, service_role;

-- Returns P(u replies to v) * P(v replies to u) blended with style-pair coop prior,
-- bounded strictly in [0.05, 1.0]. Neutral when no historical data exists (~0.325 ->
-- normalized factor around 1.0 via multiplier helper).
create or replace function profile_private.estimate_mutual_reply_probability(
  p_viewer_id uuid,
  p_candidate_id uuid,
  p_viewer_style text,
  p_candidate_style text
)
returns double precision
language sql
stable
security definer
set search_path = ''
as $$
  with probs as (
    select
      coalesce(
        (select s.smoothed_reply_prob from profile_private.user_reply_stats s where s.user_id = p_viewer_id),
        0.5
      ) as p_viewer,
      coalesce(
        (select s.smoothed_reply_prob from profile_private.user_reply_stats s where s.user_id = p_candidate_id),
        0.5
      ) as p_candidate,
      coalesce(
        (select c.smoothed_coop_prob from profile_private.style_pair_coop_stats c
         where c.style_a = least(coalesce(p_viewer_style, 'Secure'), coalesce(p_candidate_style, 'Secure'))
           and c.style_b = greatest(coalesce(p_viewer_style, 'Secure'), coalesce(p_candidate_style, 'Secure'))),
        0.5
      ) as p_style_coop
  )
  select greatest(
    0.05,
    least(1.0, (0.7 * (p_viewer * p_candidate) + 0.3 * p_style_coop))
  )::double precision
  from probs;
$$;

revoke all on function profile_private.estimate_mutual_reply_probability(uuid, uuid, text, text)
  from public, anon, authenticated, service_role;

-- Maps mutual reply probability onto a gentle ranking multiplier centered around 1.0
-- at the neutral prior (0.7 * 0.25 + 0.3 * 0.50 = 0.325).
create or replace function profile_private.reply_probability_multiplier(
  p_mutual_reply_prob double precision
)
returns double precision
language sql
immutable
set search_path = ''
as $$
  select greatest(0.4, least(1.5, 0.675 + coalesce(p_mutual_reply_prob, 0.325)))::double precision;
$$;

revoke all on function profile_private.reply_probability_multiplier(double precision)
  from public, anon, authenticated, service_role;

-- Soft exposure load-balancing multiplier for a candidate.
create or replace function profile_private.exposure_load_multiplier(
  p_inbound_picks integer,
  p_active_matches integer
)
returns double precision
language sql
immutable
set search_path = ''
as $$
  select (1.0 / (1.0
    + 0.15 * greatest(0, coalesce(p_inbound_picks, 0))
    + 0.25 * greatest(0, coalesce(p_active_matches, 0))))::double precision;
$$;

revoke all on function profile_private.exposure_load_multiplier(integer, integer)
  from public, anon, authenticated, service_role;

-- 2. Daily global maximum-weight b-matching batch (out_cap = 3, in_cap = 10, active_cap = 5).
create or replace function profile_private.run_daily_global_matching(
  p_pick_date date default (now() at time zone 'Europe/Bratislava')::date,
  p_out_cap integer default 3,
  p_in_cap integer default 10,
  p_active_cap integer default 5
)
returns table (eligible_pairs integer, assigned_picks integer, total_weight double precision)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_edge record;
  v_out_counts jsonb := '{}'::jsonb;
  v_in_counts jsonb := '{}'::jsonb;
  v_viewer_key text;
  v_cand_key text;
  v_viewer_out integer;
  v_cand_in integer;
  v_eligible integer := 0;
  v_assigned integer := 0;
  v_total_weight double precision := 0.0;
begin
  perform pg_advisory_xact_lock(hashtextextended('daily_global_matching:' || p_pick_date::text, 709));

  -- Refresh empirical reply probability stats before scoring edges.
  perform profile_private.refresh_reply_probability_stats();

  -- Seed current outbound/inbound counts for p_pick_date so existing picks are respected.
  select coalesce(jsonb_object_agg(t.viewer_id::text, t.cnt), '{}'::jsonb)
  into v_out_counts
  from (
    select dp.viewer_id, count(*)::integer as cnt
    from profile_private.daily_discovery_picks dp
    where dp.pick_date = p_pick_date
    group by dp.viewer_id
  ) t;

  select coalesce(jsonb_object_agg(t.candidate_id::text, t.cnt), '{}'::jsonb)
  into v_in_counts
  from (
    select dp.candidate_id, count(*)::integer as cnt
    from profile_private.daily_discovery_picks dp
    where dp.pick_date = p_pick_date
    group by dp.candidate_id
  ) t;

  -- Global greedy maximum-weight b-matching over all mutually eligible active pairs.
  -- Ties break deterministically on UUID pair.
  for v_edge in
    with active_counts as (
      select u_id, count(*)::integer as active_cnt
      from (
        select m.user_p as u_id from public.matches m where m.status = 'active'
        union all
        select m.user_q as u_id from public.matches m where m.status = 'active'
      ) all_m
      group by u_id
    ),
    eligible_users as (
      select p.*
      from public.profiles p
      join auth.users au on au.id = p.id
      where p.status = 'ACTIVE'
        and nullif(btrim(p.top_priority), '') is not null
        and not exists (
          select 1 from profile_private.discovery_pauses dp
          where dp.user_id = p.id and dp.paused
        )
    ),
    edges as (
      select
        v.id as viewer_id,
        c.id as candidate_id,
        (
          least(100.0, greatest(0.0, (
            60.0 * (
              1.0 - sqrt(
                (least(1, greatest(0, coalesce(c.cognitive_depth, 0.5)))
                  - least(1, greatest(0, coalesce(v.cognitive_depth, 0.5))))^2
                + (least(1, greatest(0, coalesce(c.conscientiousness, 0.5)))
                  - least(1, greatest(0, coalesce(v.conscientiousness, 0.5))))^2
              ) / sqrt(2.0)
            )
            + 40.0 * (
              1.0 - least(1.0, greatest(
                least(1, greatest(0, coalesce(v.extraversion, 0.5)))
                  + least(1, greatest(0, coalesce(c.extraversion, 0.5))) - 1.0,
                -(least(1, greatest(0, coalesce(v.extraversion, 0.5)))
                  + least(1, greatest(0, coalesce(c.extraversion, 0.5))) - 1.0) * 0.5
              ))
            )
            + case when abs(v.age - c.age) <= 2 then 10
                   when abs(v.age - c.age) <= 5 then 5 else 0 end
          )))
          * case when coalesce(c.redemption_quota, 0) > 0 then 0.5 else 1.0 end
          * case when coalesce(c.ghosting_count, 0) = 0 then 1.0
                 when c.ghosting_count = 1 then 0.70 else 0.40 end
          * case
              when (v.attachment_style = 'Anxious' and c.attachment_style = 'Avoidant')
                or (v.attachment_style = 'Avoidant' and c.attachment_style = 'Anxious')
              then greatest(0.15, 0.50 - 0.4 * least(1.0, greatest(0.0, coalesce(
                case when c.attachment_style = 'Avoidant' then c.avoidant_bias else v.avoidant_bias end, 0.0
              ))))
              when v.attachment_style = 'Fearful' and c.attachment_style = 'Fearful' then 0.30
              when (v.attachment_style = 'Fearful' and c.attachment_style in ('Anxious', 'Avoidant'))
                or (c.attachment_style = 'Fearful' and v.attachment_style in ('Anxious', 'Avoidant')) then 0.40
              when v.attachment_style = 'Avoidant' and c.attachment_style = 'Avoidant' then 0.50
              when v.attachment_style = 'Anxious' and c.attachment_style = 'Anxious' then 0.60
              when (v.attachment_style = 'Secure' and c.attachment_style = 'Fearful')
                or (c.attachment_style = 'Secure' and v.attachment_style = 'Fearful') then 0.75
              when (v.attachment_style = 'Secure' and c.attachment_style = 'Avoidant')
                or (c.attachment_style = 'Secure' and v.attachment_style = 'Avoidant') then 0.80
              when (v.attachment_style = 'Secure' and c.attachment_style = 'Anxious')
                or (c.attachment_style = 'Secure' and v.attachment_style = 'Anxious') then 0.85
              else 1.0
            end
          * profile_private.reply_probability_multiplier(
              profile_private.estimate_mutual_reply_probability(v.id, c.id, v.attachment_style, c.attachment_style)
            )
        )::double precision as weight
      from eligible_users v
      join eligible_users c on c.id <> v.id
      left join active_counts ac on ac.u_id = c.id
      cross join lateral (
        select case
          when v.latitude between -90 and 90 and v.longitude between -180 and 180
            and c.latitude between -90 and 90 and c.longitude between -180 and 180
          then 12742 * asin(least(1, sqrt(
            sin(radians(c.latitude - v.latitude) / 2)^2
            + cos(radians(v.latitude)) * cos(radians(c.latitude))
              * sin(radians(c.longitude - v.longitude) / 2)^2
          )))
        end as distance_km
      ) loc
      where coalesce(ac.active_cnt, 0) < p_active_cap
        and c.age between greatest(18, v.age / 2 + 7) and (v.age::bigint - 7) * 2
        and v.age between greatest(18, c.age / 2 + 7) and (c.age::bigint - 7) * 2
        and (v.orientation = 'bi' or (
          v.gender <> 'other' and c.gender <> 'other'
          and ((v.orientation = 'hetero' and v.gender <> c.gender)
            or (v.orientation = 'homo' and v.gender = c.gender))
        ))
        and (c.orientation = 'bi' or (
          c.gender <> 'other' and v.gender <> 'other'
          and ((c.orientation = 'hetero' and c.gender <> v.gender)
            or (c.orientation = 'homo' and c.gender = v.gender))
        ))
        and (coalesce(v.radius_km, 200) >= 500 or loc.distance_km <= coalesce(v.radius_km, 200))
        and not exists (
          select 1 from public.profile_reports r
          where (r.reporter_id = v.id and r.reported_id = c.id)
            or (r.reporter_id = c.id and r.reported_id = v.id)
        )
        and (
          not coalesce(v.verified_only, false)
          or exists (
            select 1 from public.didit_liveness dl
            where dl.user_id = c.id and dl.state = 'verified'
          )
        )
        and not exists (
          select 1 from public.matches m
          where (m.user_p = least(v.id, c.id) and m.user_q = greatest(v.id, c.id))
        )
        and not exists (
          select 1 from profile_private.daily_discovery_picks dp
          where dp.viewer_id = v.id and dp.pick_date = p_pick_date and dp.candidate_id = c.id
        )
    )
    select e.viewer_id, e.candidate_id, e.weight
    from edges e
    order by e.weight desc, e.viewer_id, e.candidate_id
  loop
    v_eligible := v_eligible + 1;
    v_viewer_key := v_edge.viewer_id::text;
    v_cand_key := v_edge.candidate_id::text;
    v_viewer_out := coalesce((v_out_counts ->> v_viewer_key)::integer, 0);
    v_cand_in := coalesce((v_in_counts ->> v_cand_key)::integer, 0);

    if v_viewer_out >= p_out_cap or v_cand_in >= p_in_cap then
      continue;
    end if;

    insert into profile_private.daily_discovery_picks (viewer_id, pick_date, candidate_id, position)
    select
      v_edge.viewer_id,
      p_pick_date,
      v_edge.candidate_id,
      s.pos::smallint
    from generate_series(1, p_out_cap) as s(pos)
    where not exists (
      select 1 from profile_private.daily_discovery_picks dp
      where dp.viewer_id = v_edge.viewer_id
        and dp.pick_date = p_pick_date
        and dp.position = s.pos
    )
    order by s.pos
    limit 1
    on conflict do nothing;

    if found then
      v_out_counts := jsonb_set(v_out_counts, array[v_viewer_key], to_jsonb(v_viewer_out + 1), true);
      v_in_counts := jsonb_set(v_in_counts, array[v_cand_key], to_jsonb(v_cand_in + 1), true);
      v_assigned := v_assigned + 1;
      v_total_weight := v_total_weight + v_edge.weight;
    end if;
  end loop;

  insert into profile_private.daily_global_match_runs (
    pick_date, eligible_pairs, assigned_picks, total_weight, ran_at
  )
  values (p_pick_date, v_eligible, v_assigned, v_total_weight, now())
  on conflict (pick_date) do update
    set eligible_pairs = excluded.eligible_pairs,
        assigned_picks = excluded.assigned_picks,
        total_weight = excluded.total_weight,
        ran_at = excluded.ran_at;

  return query select v_eligible, v_assigned, v_total_weight;
end;
$$;

revoke all on function profile_private.run_daily_global_matching(date, integer, integer, integer)
  from public, anon, authenticated, service_role;

-- 3. Update live get_recommended_profiles to enforce inbound exposure cap,
-- active match cap, soft load balancing, and empirical mutual reply probability
-- while filling any slots not already assigned by the daily global batch.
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
    r.city,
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

-- 4. Schedule pg_cron jobs (hourly reply-stats refresh + daily global matching batch).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid)
    from cron.job
    where jobname in ('antidote-reply-stats-refresh', 'antidote-daily-global-matching');

    perform cron.schedule(
      'antidote-reply-stats-refresh',
      '15 * * * *',
      $job$select profile_private.refresh_reply_probability_stats();$job$
    );

    perform cron.schedule(
      'antidote-daily-global-matching',
      '0 4 * * *',
      $job$select * from profile_private.run_daily_global_matching();$job$
    );
  end if;
end;
$$;
