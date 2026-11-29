-- Add 10s voice intro metadata and private storage bucket, and expose
-- favorite_song, priority_distribution, and voice intro fields on match recommendations.

alter table public.profiles
  add column if not exists voice_intro_path text,
  add column if not exists voice_intro_duration smallint;

alter table public.profiles
  drop constraint if exists profiles_valid_voice_intro;

alter table public.profiles
  add constraint profiles_valid_voice_intro check (
    (voice_intro_path is null and voice_intro_duration is null)
    or (
      voice_intro_path is not null
      and length(voice_intro_path) <= 200
      and voice_intro_path ~ ('^' || id::text || '/intro_[0-9]+_[a-z0-9-]+\.(webm|ogg|mp4|m4a|aac|wav)$')
      and (voice_intro_duration is null or voice_intro_duration between 1 and 12)
    )
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'voice-intros',
  'voice-intros',
  false,
  5242880,
  array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/aac', 'audio/wav']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Owners upload their own voice intro" on storage.objects;
create policy "Owners upload their own voice intro"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'voice-intros'
  and storage.foldername(name) = array[(select auth.uid())::text]
);

drop policy if exists "Owners update their own voice intro" on storage.objects;
create policy "Owners update their own voice intro"
on storage.objects for update to authenticated
using (
  bucket_id = 'voice-intros'
  and storage.foldername(name) = array[(select auth.uid())::text]
)
with check (
  bucket_id = 'voice-intros'
  and storage.foldername(name) = array[(select auth.uid())::text]
);

drop policy if exists "Owners delete their own voice intro" on storage.objects;
create policy "Owners delete their own voice intro"
on storage.objects for delete to authenticated
using (
  bucket_id = 'voice-intros'
  and storage.foldername(name) = array[(select auth.uid())::text]
);

drop policy if exists "Read own or active profile voice intros" on storage.objects;
create policy "Read own or active profile voice intros"
on storage.objects for select to authenticated
using (
  bucket_id = 'voice-intros'
  and (
    storage.foldername(name) = array[(select auth.uid())::text]
    or exists (
      select 1
      from public.profiles p
      where p.voice_intro_path = name
        and p.status = 'ACTIVE'
    )
  )
);

drop function if exists public.get_recommended_profiles(integer);
drop function if exists profile_private.get_recommended_profiles(integer);

create function profile_private.get_recommended_profiles(max_limit integer)
returns table (
  id uuid,
  name text,
  age integer,
  city text,
  top_priority text,
  shared_reflection varchar,
  distance_km integer,
  score double precision,
  featured_prompt text,
  interests text[],
  favorite_song jsonb,
  priority_distribution smallint[],
  voice_intro_path text,
  voice_intro_duration smallint
)
language sql stable security definer set search_path = ''
as $$
  select
    r.id,
    r.name,
    r.age,
    r.city,
    r.top_priority,
    r.shared_reflection,
    r.distance_km,
    r.score,
    p.featured_prompt,
    array[]::text[] as interests,
    p.favorite_song,
    p.priority_distribution,
    p.voice_intro_path,
    p.voice_intro_duration
  from profile_private.get_recommended_matches(max_limit) with ordinality
    as r(id, name, age, city, top_priority, shared_reflection, distance_km, score, rank_order)
  join public.profiles p on p.id = r.id
  where (select auth.uid()) is not null
  order by r.rank_order;
$$;

create function public.get_recommended_profiles(max_limit integer default 100)
returns table (
  id uuid,
  name text,
  age integer,
  city text,
  top_priority text,
  shared_reflection varchar,
  distance_km integer,
  score double precision,
  featured_prompt text,
  interests text[],
  favorite_song jsonb,
  priority_distribution smallint[],
  voice_intro_path text,
  voice_intro_duration smallint
)
language sql stable security invoker set search_path = ''
as $$
  select * from profile_private.get_recommended_profiles(max_limit);
$$;

revoke all on function profile_private.get_recommended_profiles(integer) from public, anon, service_role;
revoke all on function public.get_recommended_profiles(integer) from public, anon, service_role;
grant execute on function profile_private.get_recommended_profiles(integer) to authenticated;
grant execute on function public.get_recommended_profiles(integer) to authenticated;

notify pgrst, 'reload schema';
