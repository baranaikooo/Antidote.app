alter table public.profiles
  add column profile_answers jsonb not null default '{}'::jsonb,
  add column featured_prompt text,
  add column profile_interests text[] not null default '{}'::text[],
  add column video_slot_order smallint[] not null default array[0, 1, 2, 3]::smallint[],
  add constraint profiles_valid_answers check (
    jsonb_typeof(profile_answers) = 'object'
    and profile_answers - array['values', 'free_day', 'curiosity'] = '{}'::jsonb
    and (not profile_answers ? 'values' or
      (jsonb_typeof(profile_answers -> 'values') = 'string' and char_length(profile_answers ->> 'values') between 1 and 400))
    and (not profile_answers ? 'free_day' or
      (jsonb_typeof(profile_answers -> 'free_day') = 'string' and char_length(profile_answers ->> 'free_day') between 1 and 400))
    and (not profile_answers ? 'curiosity' or
      (jsonb_typeof(profile_answers -> 'curiosity') = 'string' and char_length(profile_answers ->> 'curiosity') between 1 and 400))
    and (featured_prompt is null or profile_answers ? featured_prompt)
  ),
  add constraint profiles_valid_interests check (
    cardinality(profile_interests) <= 5
    and coalesce(array_ndims(profile_interests), 1) = 1
    and profile_interests <@ array['Hudba', 'Filmy', 'Knihy', 'Cestovanie', 'Príroda', 'Šport',
      'Varenie', 'Káva', 'Hry', 'Tanec', 'Fotografia', 'Zvieratá']::text[]
  ),
  add constraint profiles_valid_video_order check (
    array_ndims(video_slot_order) = 1
    and cardinality(video_slot_order) = 4
    and video_slot_order @> array[0, 1, 2, 3]::smallint[]
  );

-- Enrich only the candidates returned by the existing eligibility and ranking function.
create function profile_private.get_recommended_profiles(max_limit integer)
returns table (
  id uuid, name text, age integer, city text, top_priority text, shared_reflection varchar,
  distance_km integer, score double precision, featured_prompt text, interests text[]
)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.name, r.age, r.city, r.top_priority, r.shared_reflection,
    r.distance_km, r.score, p.featured_prompt, p.profile_interests
  from profile_private.get_recommended_matches(max_limit) with ordinality
    as r(id, name, age, city, top_priority, shared_reflection, distance_km, score, rank_order)
  join public.profiles p on p.id = r.id
  where (select auth.uid()) is not null
  order by r.rank_order;
$$;

create function public.get_recommended_profiles(max_limit integer default 100)
returns table (
  id uuid, name text, age integer, city text, top_priority text, shared_reflection varchar,
  distance_km integer, score double precision, featured_prompt text, interests text[]
)
language sql stable security invoker set search_path = ''
as $$
  select * from profile_private.get_recommended_profiles(max_limit);
$$;

revoke all on function profile_private.get_recommended_profiles(integer) from public, anon, service_role;
revoke all on function public.get_recommended_profiles(integer) from public, anon, service_role;
grant execute on function profile_private.get_recommended_profiles(integer) to authenticated;
grant execute on function public.get_recommended_profiles(integer) to authenticated;

-- Preserve the existing authorization and object paths while allowing owners to order clips.
create or replace function public.list_shared_profile_video_paths(p_owner uuid)
returns table (path text)
language sql stable security definer set search_path = ''
as $$
  select regexp_replace(split_part(s.video_url, '?', 1), '^https?://[^/]+/storage/v1/object/(sign|public)/media-snippets/', '')
  from public.media_snippets s
  join public.profiles p on p.id = s.user_id
  where s.user_id = p_owner and (p_owner = auth.uid() or exists (
    select from public.matches m where m.status = 'active' and m.is_unlocked
      and ((m.user_p = auth.uid() and m.user_q = p_owner) or (m.user_q = auth.uid() and m.user_p = p_owner))
  ))
  order by array_position(p.video_slot_order, (s.slot_index - 1)::smallint), s.slot_index;
$$;

notify pgrst, 'reload schema';
