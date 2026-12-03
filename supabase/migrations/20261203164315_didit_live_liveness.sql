create table public.didit_liveness (
  user_id uuid primary key references auth.users(id) on delete cascade,
  attempt_id uuid not null unique default gen_random_uuid(),
  session_id uuid unique,
  started_at timestamptz not null default now(),
  state text not null default 'starting'
    check (state in ('starting', 'pending', 'verified', 'unconfirmed', 'withdrawn'))
);

alter table public.didit_liveness enable row level security;
revoke all on public.didit_liveness from public, anon, authenticated;
grant select, insert, update on public.didit_liveness to service_role;

-- Serialize reservations with account deletion. An attempt can create at most one
-- hosted link, and a new attempt waits 24 hours even if the previous one was withdrawn.
create function public.reserve_didit_liveness(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  reserved_id uuid;
begin
  perform 1 from auth.users where id = p_user_id for update;
  if not found or exists (
    select from profile_private.account_deletions where user_id = p_user_id
  ) or not exists (
    select from public.profiles where id = p_user_id and status <> 'BANNED'
  ) then
    return null;
  end if;

  insert into public.didit_liveness (user_id)
  values (p_user_id)
  on conflict (user_id) do update
    set attempt_id = gen_random_uuid(), started_at = now(), state = 'starting'
    where didit_liveness.session_id is null
      and didit_liveness.state <> 'verified'
      and didit_liveness.started_at <= now() - interval '24 hours'
  returning attempt_id into reserved_id;
  return reserved_id;
end;
$$;

revoke all on function public.reserve_didit_liveness(uuid) from public, anon, authenticated;
grant execute on function public.reserve_didit_liveness(uuid) to service_role;

-- A legacy client can still invoke delete_own_user(). Keep the session reference
-- until the current account deletion flow has also removed the data at Didit.
create function profile_private.require_didit_erasure()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.session_id is not null then
    raise exception 'Didit session must be erased before deleting the account';
  end if;
  return old;
end;
$$;

revoke all on function profile_private.require_didit_erasure() from public, anon, authenticated;
create trigger require_didit_erasure before delete on public.didit_liveness
for each row execute function profile_private.require_didit_erasure();
