-- Notify the match where discovery was paused when discovery is resumed.
alter table profile_private.discovery_pauses
  add column if not exists match_id uuid references public.matches(id) on delete set null;

update profile_private.discovery_pauses dp
set match_id = (
  select msg.match_id
  from public.messages msg
  join public.matches m on m.id = msg.match_id
  where msg.sender_id = dp.user_id
    and msg.message_text = 'Pozastavujem objavovanie nových ľudí. Chcem ti venovať viac času a lepšie ťa spoznať.'
    and msg.created_at between dp.announced_at - interval '5 seconds' and dp.announced_at + interval '5 seconds'
    and m.status = 'active'
    and dp.user_id in (m.user_p, m.user_q)
  order by msg.created_at desc, msg.id desc
  limit 1
)
where dp.paused and dp.match_id is null;

create or replace function profile_private.set_discovery_pause(p_match_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  target_match_id uuid;
  paused_at timestamptz;
  did_announce boolean := false;
  pause_text constant text := 'Pozastavujem objavovanie nových ľudí. Chcem ti venovať viac času a lepšie ťa spoznať.';
  resume_text constant text := 'Obnovujem objavovanie nových ľudí.';
begin
  if actor is null then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 701));
  if p_match_id is null then
    select dp.match_id, dp.announced_at into target_match_id, paused_at
    from profile_private.discovery_pauses dp
    where dp.user_id = actor and dp.paused
    for update;

    if not found then
      return false;
    end if;

    if target_match_id is null and paused_at is not null then
      select msg.match_id into target_match_id
      from public.messages msg
      join public.matches m on m.id = msg.match_id
      where msg.sender_id = actor
        and msg.message_text = pause_text
        and msg.created_at between paused_at - interval '5 seconds' and paused_at + interval '5 seconds'
        and m.status = 'active'
        and actor in (m.user_p, m.user_q)
      order by msg.created_at desc, msg.id desc
      limit 1;
    end if;

    if target_match_id is not null then
      perform 1 from public.matches m
      where m.id = target_match_id
        and m.status = 'active'
        and actor in (m.user_p, m.user_q)
        and not exists (
          select from profile_private.shared_conversation_questions q
          where q.match_id = m.id and q.required and (q.answer_p is null or q.answer_q is null)
        )
      for update;
      if found then
        -- Triggers on public.messages deliver the same opted-in push and in-app alert as pause.
        insert into public.messages(match_id, sender_id, message_text)
          values (target_match_id, actor, resume_text);
        did_announce := true;
      end if;
    end if;

    update profile_private.discovery_pauses
      set paused = false,
          match_id = null,
          announced_at = case when did_announce then now() else announced_at end
    where user_id = actor and paused;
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
  insert into profile_private.discovery_pauses(user_id, paused, announced_at, match_id)
    values (actor, true, now(), p_match_id)
    on conflict (user_id) do update
      set paused = true, announced_at = now(), match_id = excluded.match_id;

  -- The existing message triggers check both answers and queue the recipient's opted-in push.
  insert into public.messages(match_id, sender_id, message_text)
    values (p_match_id, actor, pause_text);
  return true;
end;
$$;
