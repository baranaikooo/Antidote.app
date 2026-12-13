-- Keep the existing visibility rules and profile ordering, but avoid one round trip per chat.
create function public.inbox_video_covers(p_match_ids uuid[])
returns table (partner_id uuid, path text)
language sql stable security invoker set search_path = ''
as $$
  with partners as (
    select distinct case when m.user_p = (select auth.uid()) then m.user_q else m.user_p end as id
    from public.matches m
    where m.id = any(p_match_ids) and m.status = 'active' and m.is_unlocked
      and (select auth.uid()) in (m.user_p, m.user_q)
  )
  select p.id, cover.path
  from partners p
  cross join lateral (
    select v.path from public.list_shared_profile_video_paths(p.id) v limit 1
  ) cover;
$$;

revoke all on function public.inbox_video_covers(uuid[]) from public, anon;
grant execute on function public.inbox_video_covers(uuid[]) to authenticated;
