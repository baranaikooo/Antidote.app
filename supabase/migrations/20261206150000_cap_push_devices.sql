-- Cap stored Android push device sessions per user and bound delivery fanout per attempt.
alter table profile_private.voice_reply_devices
  add column if not exists updated_at timestamptz not null default now();

create or replace function profile_private.register_android_notification_device(
  p_token text, p_voice_replies boolean, p_chat_messages boolean, p_show_sender boolean
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  active_session uuid := (auth.jwt() ->> 'session_id')::uuid;
begin
  perform 1 from auth.sessions s where s.id = active_session and s.user_id = caller for update;
  if not found then
    raise exception 'A live session is required' using errcode = '42501';
  end if;
  if p_token is null or char_length(p_token) not between 20 and 1024 then
    raise exception 'Invalid device token' using errcode = '22023';
  end if;

  delete from profile_private.voice_reply_devices
  where token = p_token and session_id <> active_session;

  insert into profile_private.voice_reply_devices as device (
    token, session_id, user_id, voice_replies, chat_messages, show_sender, updated_at
  )
  values (
    p_token, active_session, caller,
    coalesce(p_voice_replies, true), coalesce(p_chat_messages, false), coalesce(p_show_sender, false), now()
  )
  on conflict (session_id) do update set
    token = excluded.token,
    voice_replies = coalesce(p_voice_replies, device.voice_replies),
    chat_messages = coalesce(p_chat_messages, device.chat_messages),
    show_sender = coalesce(p_show_sender, device.show_sender),
    updated_at = now();

  delete from profile_private.voice_reply_devices stale
  where stale.user_id = caller
    and stale.session_id in (
      select d.session_id
      from profile_private.voice_reply_devices d
      where d.user_id = caller
      order by d.updated_at desc, d.session_id desc
      offset 10
    );
end;
$$;

create or replace function public.claim_android_notification_attempt(p_ticket uuid)
returns table (
  lease uuid, session_id uuid, token text, is_message boolean,
  sender_name text, preview_audience uuid, sender_gender text
)
language sql security definer set search_path = ''
as $$
  with delivery as (
    update profile_private.voice_reply_deliveries queued
    set lease = gen_random_uuid(), lease_expires_at = now() + interval '45 seconds',
        attempt_count = queued.attempt_count + 1
    where queued.ticket = p_ticket and queued.expires_at > now()
      and (queued.lease_expires_at is null or queued.lease_expires_at <= now())
    returning queued.*
  )
  select e.lease, devices.session_id, devices.token, e.is_message,
    devices.sender_name, devices.preview_audience, devices.sender_gender
  from delivery e
  left join lateral (
    select d.session_id, d.token, d.preview_audience,
      case when d.preview_audience is not null then nullif(btrim(p.name), '') end as sender_name,
      case when d.preview_audience is not null then p.gender end as sender_gender
    from public.matches m
    join profile_private.voice_reply_devices d on d.user_id = e.recipient
    join auth.sessions s on s.id = d.session_id and s.user_id = d.user_id
    left join public.profiles p on p.id = case when e.recipient = m.user_p then m.user_q else m.user_p end
    where m.id = e.match_id and m.status = 'active' and e.recipient in (m.user_p, m.user_q)
      and (s.not_after is null or s.not_after > now())
      and not (d.session_id = any(e.settled_sessions))
      and case when e.is_message then d.chat_messages else d.voice_replies and exists (
        select from profile_private.shared_conversation_questions q
        where q.match_id = e.match_id and q.voice_required and q.answer_p is not null and q.answer_q is not null
      ) end
    order by d.updated_at desc, d.session_id desc
    limit 10
  ) devices on true;
$$;
