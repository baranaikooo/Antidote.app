-- Only the owner can read their state. The original conversation keeps the announcement.
create table profile_private.discovery_pauses (
  user_id uuid primary key references auth.users(id) on delete cascade,
  paused boolean not null,
  announced_at timestamptz not null
);
alter table profile_private.discovery_pauses enable row level security;
revoke all on profile_private.discovery_pauses from public, anon, authenticated;

create function profile_private.discovery_paused()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select from profile_private.discovery_pauses where user_id = auth.uid() and paused);
$$;

-- Serialize changes with match creation, including clients holding old recommendation cards.
create function profile_private.check_discovery_pause()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(least(new.user_p, new.user_q)::text, 701));
  perform pg_advisory_xact_lock(hashtextextended(greatest(new.user_p, new.user_q)::text, 701));
  if exists (select from profile_private.discovery_pauses
             where paused and user_id in (new.user_p, new.user_q)) then
    raise exception 'Profile unavailable' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function profile_private.check_discovery_pause() from public, anon, authenticated;
create trigger check_discovery_pause before insert on public.matches
for each row execute function profile_private.check_discovery_pause();

create function profile_private.set_discovery_pause(p_match_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 701));
  if p_match_id is null then
    update profile_private.discovery_pauses set paused = false where user_id = actor and paused;
    return false;
  end if;

  perform 1 from public.matches m where m.id = p_match_id and m.status = 'active'
    and actor in (m.user_p, m.user_q) for update;
  if not found then raise insufficient_privilege; end if;

  if exists (select from profile_private.discovery_pauses where user_id = actor and paused) then
    raise exception 'Already paused' using errcode = 'PT409';
  end if;
  if exists (select from profile_private.discovery_pauses where user_id = actor
             and announced_at > now() - interval '1 minute') then
    raise exception 'Please wait one minute' using errcode = 'PT429';
  end if;
  insert into profile_private.discovery_pauses(user_id, paused, announced_at)
    values (actor, true, now())
    on conflict (user_id) do update set paused = true, announced_at = now();

  -- The existing message triggers check both answers and queue the recipient's opted-in push.
  insert into public.messages(match_id, sender_id, message_text)
    values (p_match_id, actor, 'Pozastavujem objavovanie nových ľudí. Chcem ti venovať viac času a lepšie ťa spoznať.');
  return true;
end;
$$;

create function public.discovery_paused()
returns boolean language sql stable security invoker set search_path = ''
as $$ select profile_private.discovery_paused(); $$;
create function public.set_discovery_pause(p_match_id uuid)
returns boolean language sql security invoker set search_path = ''
as $$ select profile_private.set_discovery_pause(p_match_id); $$;
revoke all on function profile_private.discovery_paused(), public.discovery_paused(),
  profile_private.set_discovery_pause(uuid), public.set_discovery_pause(uuid) from public, anon;
grant execute on function profile_private.discovery_paused(), public.discovery_paused(),
  profile_private.set_discovery_pause(uuid), public.set_discovery_pause(uuid) to authenticated;

-- Preserve the existing scoring function and its grants. Filter before ranking and limiting.
do $migration$
declare
  definition text := pg_get_functiondef('profile_private.get_recommended_matches(integer)'::regprocedure);
  viewer constant text := 'where p.id = (select auth.uid())';
  candidate constant text := 'join public.profiles p on p.id <> v.id';
begin
  if strpos(definition, viewer) = 0 or strpos(definition, candidate) = 0 then
    raise exception 'Unexpected recommendation function';
  end if;
  definition := replace(definition, viewer, viewer || ' and not profile_private.discovery_paused()');
  execute replace(definition, candidate, candidate ||
    ' and not exists (select from profile_private.discovery_pauses dp where dp.user_id = p.id and dp.paused)');
end;
$migration$;
