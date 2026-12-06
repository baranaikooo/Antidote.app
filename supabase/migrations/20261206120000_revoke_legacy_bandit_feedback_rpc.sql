-- Unused legacy SECURITY DEFINER writer; the earlier hardening revoked only update_bandit_state.
alter function public.record_bandit_feedback(jsonb, jsonb, jsonb) set search_path = '';
revoke all on function public.record_bandit_feedback(jsonb, jsonb, jsonb) from public, anon, authenticated;
