-- One current round per conversation. Only the RPC projects private choices.
create table profile_private.guess_games (
  match_id uuid primary key references public.matches(id) on delete cascade,
  round integer not null default 0,
  tier integer not null default 0,
  inviter uuid,
  accepted boolean not null default false,
  picks_p text,
  picks_q text,
  finished_at timestamptz,
  skips_p int not null default 0,
  skips_q int not null default 0,
  skipped_p timestamptz,
  skipped_q timestamptz
);
alter table profile_private.guess_games enable row level security;
revoke all on profile_private.guess_games from public, anon, authenticated;

create function profile_private.guess_game(p_match_id uuid, p_action text, p_round int, p_picks text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  is_p boolean;
  g profile_private.guess_games;
  n int;
  mine int;
  first_at timestamptz;
  last_at timestamptz;
  days_active int;
  suggest boolean := false;
  own_picks text;
  phase text;
begin
  if p_action <> 'read' then
    -- Serialize with match closure, messages and competing invitations.
    perform 1 from public.matches where id = p_match_id and actor in (user_p,user_q) for update;
  end if;
  select actor = user_p into is_p from public.matches
    where id = p_match_id and status = 'active' and actor in (user_p,user_q);
  if not found or exists (
    select 1 from profile_private.shared_conversation_questions
    where match_id = p_match_id and required and (answer_p is null or answer_q is null)
  ) then
    raise exception 'Conversation unavailable' using errcode = '42501';
  end if;

  select * into g from profile_private.guess_games where match_id = p_match_id;
  if not found then
    if p_action = 'read' then
      g.round := 0;
      g.skips_p := 0;
      g.skips_q := 0;
    else
      insert into profile_private.guess_games(match_id) values(p_match_id) returning * into g;
    end if;
  end if;
  if p_action <> 'read' and p_round is distinct from g.round then
    raise exception 'Round changed';
  end if;

  if g.inviter is null and p_action in ('read','invite','dismiss') then
    select count(*), count(*) filter(where sender_id = actor), min(created_at), max(created_at),
           count(distinct (created_at at time zone 'UTC')::date) filter(where p_action = 'invite')
      into n, mine, first_at, last_at, days_active
      from public.messages where match_id = p_match_id;
    suggest := coalesce(
      ((n >= 20 and least(mine,n-mine) >= 5)
        or (n >= 10 and least(mine,n-mine) >= 1 and first_at <= now() - interval '24 hours'))
      and last_at <= now() - interval '3 minutes'
      and (g.finished_at is null or g.finished_at <= now() - interval '48 hours')
      and (case when is_p then g.skips_p else g.skips_q end) < 2
      and coalesce(case when is_p then g.skipped_p else g.skipped_q end, '-infinity')
          <= now() - interval '7 days', false);
  end if;

  if p_action = 'invite' and g.inviter is null then
    update profile_private.guess_games set round = g.round + 1,
      tier = case when days_active >= 7 then 3 when n >= 100 then 2 when n >= 50 then 1 else 0 end,
      inviter = actor, accepted = false, picks_p = null, picks_q = null, finished_at = null
      where match_id = p_match_id returning * into g;
  elsif p_action = 'accept' and g.inviter <> actor and not g.accepted then
    update profile_private.guess_games set accepted = true where match_id = p_match_id returning * into g;
  elsif (p_action = 'dismiss' and suggest)
     or (p_action = 'decline' and g.inviter <> actor and not g.accepted) then
    update profile_private.guess_games set inviter = null,
      skips_p = skips_p + is_p::int, skips_q = skips_q + (not is_p)::int,
      skipped_p = case when is_p then now() else skipped_p end,
      skipped_q = case when not is_p then now() else skipped_q end
      where match_id = p_match_id returning * into g;
  elsif p_action = 'cancel' and g.inviter is not null and (g.accepted or g.inviter = actor) then
    update profile_private.guess_games set inviter = null, accepted = false,
      picks_p = null, picks_q = null where match_id = p_match_id returning * into g;
  elsif p_action = 'submit' and g.accepted and g.inviter is not null
      and p_picks ~ '^[01]{6}$'
      and (case when is_p then g.picks_p else g.picks_q end) is null then
    -- Each pair of bits encodes one choice and one prediction.
    update profile_private.guess_games set
      picks_p = case when is_p then p_picks else picks_p end,
      picks_q = case when not is_p then p_picks else picks_q end,
      finished_at = case when coalesce(picks_p,picks_q) is not null then now() end,
      inviter = case when coalesce(picks_p,picks_q) is null then inviter end
      where match_id = p_match_id returning * into g;
  elsif p_action is distinct from 'read' then
    raise exception 'Invalid game action';
  end if;

  own_picks := case when is_p then g.picks_p else g.picks_q end;
  phase := case when g.finished_at is not null then 'done'
    when g.inviter is null then 'idle'
    when g.accepted then case when own_picks is null then 'play' else 'waiting' end
    when g.inviter = actor then 'sent' else 'invited' end;
  return jsonb_build_object('phase', phase, 'round', g.round, 'tier', g.tier,
    'suggest', suggest and p_action = 'read',
    'own', own_picks,
    'other', case when phase = 'done' then case when is_p then g.picks_q else g.picks_p end end);
end $$;

create function public.guess_game(p_match_id uuid, p_action text, p_round int, p_picks text)
returns jsonb language sql security invoker set search_path = ''
as $$ select profile_private.guess_game(p_match_id,p_action,p_round,p_picks); $$;

revoke all on function profile_private.guess_game(uuid,text,int,text), public.guess_game(uuid,text,int,text) from public, anon;
grant execute on function profile_private.guess_game(uuid,text,int,text), public.guess_game(uuid,text,int,text) to authenticated;
