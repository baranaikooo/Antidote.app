-- 1. Fix column shadowing in voice-intros SELECT storage policy (`objects.name` vs `profiles.name`)
drop policy if exists "Read own or active profile voice intros" on storage.objects;
create policy "Read own or active profile voice intros"
on storage.objects for select to authenticated
using (
  bucket_id = 'voice-intros'
  and (
    storage.foldername(objects.name) = array[(select auth.uid())::text]
    or exists (
      select 1
      from public.profiles p
      where p.voice_intro_path = objects.name
        and p.status = 'ACTIVE'
    )
  )
);

-- 2. Enforce file size limits and allowed MIME types on private media buckets
update storage.buckets
set
  file_size_limit = 52428800,
  allowed_mime_types = array['video/webm', 'video/mp4', 'video/quicktime', 'video/x-matroska']
where id = 'media-snippets';

update storage.buckets
set
  file_size_limit = 10485760,
  allowed_mime_types = array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/aac', 'audio/wav']
where id = 'voice-messages';

-- 3. Validate new matches and derive ev_score server-side
create or replace function profile_private.validate_new_match()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  partner uuid;
  v public.profiles%rowtype;
  p public.profiles%rowtype;
  sim double precision;
  balance double precision;
  age_bonus integer;
begin
  if caller is null then
    return new;
  end if;

  if new.user_p is null or new.user_q is null or new.user_p >= new.user_q then
    raise exception 'Invalid match participants' using errcode = '22023';
  end if;

  if caller not in (new.user_p, new.user_q) then
    raise exception 'Caller is not a participant' using errcode = '42501';
  end if;

  partner := case when new.user_p = caller then new.user_q else new.user_p end;

  select * into v from public.profiles where id = caller;
  select * into p from public.profiles where id = partner;

  if not found or v.id is null or not p.liveness_verified or p.status <> 'ACTIVE' then
    raise exception 'Target profile unavailable' using errcode = '42501';
  end if;

  if not coalesce((
    p.age between greatest(18, v.age / 2 + 7) and (v.age::bigint - 7) * 2
    and v.age between greatest(18, p.age / 2 + 7) and (p.age::bigint - 7) * 2
    and (v.orientation = 'bi' or (
      v.gender <> 'other' and p.gender <> 'other'
      and ((v.orientation = 'hetero' and v.gender <> p.gender)
        or (v.orientation = 'homo' and v.gender = p.gender))
    ))
    and (p.orientation = 'bi' or (
      p.gender <> 'other' and v.gender <> 'other'
      and ((p.orientation = 'hetero' and p.gender <> v.gender)
        or (p.orientation = 'homo' and p.gender = v.gender))
    ))
  ), false) then
    raise exception 'Incompatible match preferences' using errcode = '42501';
  end if;

  sim := 1 - sqrt(
    (least(1, greatest(0, coalesce(p.cognitive_depth, 0.5)))
      - least(1, greatest(0, coalesce(v.cognitive_depth, 0.5))))^2
    + (least(1, greatest(0, coalesce(p.conscientiousness, 0.5)))
      - least(1, greatest(0, coalesce(v.conscientiousness, 0.5))))^2
  ) / sqrt(2.0);
  balance := least(1, greatest(0, coalesce(v.extraversion, 0.5)))
    + least(1, greatest(0, coalesce(p.extraversion, 0.5))) - 1.0;
  age_bonus := case
    when abs(v.age - p.age) <= 2 then 10
    when abs(v.age - p.age) <= 5 then 5
    else 0
  end;

  new.ev_score := least(100, greatest(0, round((
    60 * sim + 40 * (1 - least(1, greatest(balance, -balance * 0.5))) + age_bonus
  )::numeric, 1)))::real;

  return new;
end;
$$;

revoke all on function profile_private.validate_new_match() from public, anon, authenticated;

drop trigger if exists validate_new_match on public.matches;
create trigger validate_new_match
  before insert on public.matches
  for each row
  execute function profile_private.validate_new_match();

create or replace function public.get_or_create_match(p_partner_id uuid)
returns table (id uuid, status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  a uuid;
  b uuid;
  m_id uuid;
  m_status text;
begin
  if caller is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_partner_id is null or p_partner_id = caller then
    raise exception 'Invalid partner' using errcode = '22023';
  end if;

  if caller < p_partner_id then
    a := caller;
    b := p_partner_id;
  else
    a := p_partner_id;
    b := caller;
  end if;

  select m.id, m.status into m_id, m_status
  from public.matches m
  where m.user_p = a and m.user_q = b;

  if found then
    return query select m_id, m_status;
    return;
  end if;

  insert into public.matches (user_p, user_q, ev_score, status, is_unlocked)
  values (a, b, 0, 'active', false)
  on conflict (user_p, user_q) do nothing
  returning matches.id, matches.status into m_id, m_status;

  if m_id is null then
    select m.id, m.status into m_id, m_status
    from public.matches m
    where m.user_p = a and m.user_q = b;
  end if;

  return query select m_id, m_status;
end;
$$;

revoke all on function public.get_or_create_match(uuid) from public, anon;
grant execute on function public.get_or_create_match(uuid) to authenticated;

-- 4. Reduce pg_cron retry polling from 15s to 1m and prune old cron run history
do $$
declare
  retry_job_id bigint;
  cleanup_job_id bigint;
begin
  select jobid into retry_job_id
  from cron.job
  where jobname = 'antidote-android-notification-retries';

  if retry_job_id is not null then
    perform cron.alter_job(retry_job_id, schedule := '* * * * *');
  end if;

  select jobid into cleanup_job_id
  from cron.job
  where jobname = 'antidote-cron-history-cleanup';

  if cleanup_job_id is null then
    perform cron.schedule(
      'antidote-cron-history-cleanup',
      '0 4 * * *',
      $cron$delete from cron.job_run_details where end_time < now() - interval '3 days'$cron$
    );
  end if;
end;
$$;

delete from cron.job_run_details
where end_time < now() - interval '3 days';

-- 5. Remove deprecated legacy RPC functions no longer called by the application
drop function if exists public.register_voice_reply_device(text);
drop function if exists public.claim_android_notification(uuid);
drop function if exists public.claim_android_notification_preview(uuid);
drop function if exists public.get_recommended_matches(uuid, text, text, public.vector, integer);
