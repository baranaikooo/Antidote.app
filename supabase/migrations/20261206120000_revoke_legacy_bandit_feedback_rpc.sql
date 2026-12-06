do $$
begin
  if to_regprocedure('public.record_bandit_feedback(jsonb, jsonb, jsonb)') is not null then
    alter function public.record_bandit_feedback(jsonb, jsonb, jsonb) set search_path = '';
    revoke all on function public.record_bandit_feedback(jsonb, jsonb, jsonb) from public, anon, authenticated;
  end if;
end;
$$;
