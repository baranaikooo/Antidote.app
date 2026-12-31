-- Live public.match_feedback stores (match_id, user_p, style_p, cooperated) without style_q.
-- Resolve partner attachment style via public.matches + public.profiles.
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

  insert into profile_private.style_pair_coop_stats (
    style_a, style_b, total_outcomes, coop_outcomes, smoothed_coop_prob, updated_at
  )
  select
    least(f.style_p, partner.attachment_style) as style_a,
    greatest(f.style_p, partner.attachment_style) as style_b,
    count(*)::integer as total_outcomes,
    count(*) filter (where f.cooperated)::integer as coop_outcomes,
    ((count(*) filter (where f.cooperated) + prior_alpha)
      / (count(*) + prior_alpha + prior_beta))::double precision,
    now()
  from public.match_feedback f
  join public.matches m on m.id = f.match_id
  join public.profiles partner on partner.id = (
    case when m.user_p = f.user_p then m.user_q else m.user_p end
  )
  where f.style_p is not null and partner.attachment_style is not null
  group by least(f.style_p, partner.attachment_style), greatest(f.style_p, partner.attachment_style)
  on conflict (style_a, style_b) do update
    set total_outcomes = excluded.total_outcomes,
        coop_outcomes = excluded.coop_outcomes,
        smoothed_coop_prob = excluded.smoothed_coop_prob,
        updated_at = excluded.updated_at;
end;
$$;

revoke all on function profile_private.refresh_reply_probability_stats()
  from public, anon, authenticated, service_role;
