-- Keep the existing vector type, indexes and data while moving its SQL names.
create schema if not exists extensions;
alter extension vector set schema extensions;

do $$
declare
  definition text := pg_get_functiondef('profile_private.get_recommended_matches(integer)'::regprocedure);
begin
  if strpos(definition, 'operator(public.<->)') = 0 then
    raise exception 'Expected vector distance operator in matching function';
  end if;
  execute replace(definition, 'operator(public.<->)', 'operator(extensions.<->)');
end;
$$;

-- Only the notification triggers need access to this configuration probe.
revoke execute on function public.voice_reply_push_available() from public, anon, authenticated;

-- This endpoint already delegates to a guarded implementation in the private schema.
grant usage on schema profile_private to service_role;
grant execute on function profile_private.register_android_notification_device(text, boolean, boolean, boolean)
  to authenticated, service_role;
alter function public.register_android_notification_device(text, boolean, boolean, boolean)
  security invoker;

-- Preserve the PostgREST signatures and the authorization in each implementation.
-- ALTER SET SCHEMA retains the original function OID and any dependent objects.
do $$
declare
  endpoint regprocedure;
  function_name text;
  arguments text;
  signature text;
  result_type text;
  forwarded_arguments text;
  volatility text;
begin
  foreach endpoint in array array[
    'public.android_notification_options()'::regprocedure,
    'public.delete_own_user()'::regprocedure,
    'public.get_or_create_match(uuid)'::regprocedure,
    'public.list_shared_profile_video_paths(uuid)'::regprocedure,
    'public.mark_conversation_read(uuid, uuid)'::regprocedure,
    'public.register_android_preview_device(text, boolean, boolean, uuid)'::regprocedure,
    'public.set_android_notification_options(boolean, boolean, boolean)'::regprocedure,
    'public.set_conversation_choice(uuid, text)'::regprocedure,
    'public.submit_conversation_pilot_response(uuid, boolean)'::regprocedure
  ] loop
    select p.proname, pg_get_function_arguments(p.oid), pg_get_function_identity_arguments(p.oid),
      pg_get_function_result(p.oid),
      case p.provolatile when 's' then 'stable' else 'volatile' end,
      (select string_agg('$' || position, ', ' order by position)
        from generate_series(1, p.pronargs) as args(position))
    into strict function_name, arguments, signature, result_type, volatility, forwarded_arguments
    from pg_proc p where p.oid = endpoint;

    execute format('alter function public.%I(%s) set schema profile_private', function_name, signature);
    execute format(
      'create function public.%I(%s) returns %s language sql %s security invoker set search_path = %L as %L',
      function_name, arguments, result_type, volatility, '',
      format('select * from profile_private.%I(%s)', function_name, forwarded_arguments)
    );
    execute format('revoke all on function public.%I(%s) from public, anon',
      function_name, signature);
    execute format('grant execute on function profile_private.%I(%s) to service_role', function_name, signature);
    execute format('grant execute on function public.%I(%s) to authenticated, service_role', function_name, signature);
  end loop;
end;
$$;
