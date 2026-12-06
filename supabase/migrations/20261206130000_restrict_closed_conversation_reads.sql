-- Closed or deleted conversations are no longer readable, as the privacy policy states.
drop policy if exists "Users read messages in their matches" on public.messages;
create policy "Users read messages in their matches" on public.messages
  for select to authenticated
  using (
    exists (
      select 1 from public.matches m
      where m.id = messages.match_id
        and m.status = 'active'
        and ((select auth.uid()) in (m.user_p, m.user_q))
    )
  );

drop policy if exists "Match members read voice messages" on storage.objects;
create policy "Match members read voice messages" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'voice-messages'
    and (storage.foldername(name))[1] = 'matches'
    and exists (
      select 1 from public.matches m
      where m.id = (storage.foldername(name))[2]::uuid
        and m.status = 'active'
        and ((select auth.uid()) in (m.user_p, m.user_q))
    )
  );
