-- Only confirm a shared pause in the caller's own active conversation.
create function profile_private.mutual_discovery_pause(p_match_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.matches m
    join profile_private.discovery_pauses p on p.user_id = m.user_p and p.match_id = m.id
    join profile_private.discovery_pauses q on q.user_id = m.user_q and q.match_id = m.id
    where m.id = p_match_id and m.status = 'active'
      and auth.uid() in (m.user_p, m.user_q)
      and p.paused and q.paused
  );
$$;

create function public.mutual_discovery_pause(p_match_id uuid)
returns boolean language sql stable security invoker set search_path = ''
as $$ select profile_private.mutual_discovery_pause(p_match_id); $$;

revoke all on function profile_private.mutual_discovery_pause(uuid),
  public.mutual_discovery_pause(uuid) from public, anon;
grant execute on function profile_private.mutual_discovery_pause(uuid),
  public.mutual_discovery_pause(uuid) to authenticated;
