-- Enforce favorite_song media host allowlists on new database writes and add per-user music search quota.
alter table public.profiles
  drop constraint if exists profiles_favorite_song_check;

alter table public.profiles
  add constraint profiles_favorite_song_check check (
    favorite_song is null
    or (
      jsonb_typeof(favorite_song) = 'object'
      and jsonb_typeof(favorite_song->'title') = 'string'
      and length(btrim(favorite_song->>'title')) between 1 and 140
      and jsonb_typeof(favorite_song->'artist') = 'string'
      and length(btrim(favorite_song->>'artist')) between 1 and 140
      and jsonb_typeof(favorite_song->'spotifyUrl') = 'string'
      and (favorite_song->>'spotifyUrl') ~ '^https://open\.spotify\.com/'
      and length(favorite_song->>'spotifyUrl') <= 320
      and (
        favorite_song->'artworkUrl' is null
        or jsonb_typeof(favorite_song->'artworkUrl') = 'null'
        or (
          jsonb_typeof(favorite_song->'artworkUrl') = 'string'
          and (favorite_song->>'artworkUrl') ~* '^https://([a-z0-9-]+\.)?(mzstatic\.com|spotifycdn\.com|scdn\.co)/\S+$'
          and length(favorite_song->>'artworkUrl') <= 400
        )
      )
      and (
        favorite_song->'previewUrl' is null
        or jsonb_typeof(favorite_song->'previewUrl') = 'null'
        or (
          jsonb_typeof(favorite_song->'previewUrl') = 'string'
          and (favorite_song->>'previewUrl') ~* '^https://audio-ssl\.itunes\.apple\.com/\S+$'
          and length(favorite_song->>'previewUrl') <= 400
        )
      )
    )
  ) not valid;

create table if not exists profile_private.profile_music_search_usage (
  user_id uuid primary key references auth.users(id) on delete cascade,
  minute_start timestamptz not null,
  calls integer not null
);
alter table profile_private.profile_music_search_usage enable row level security;
revoke all on profile_private.profile_music_search_usage
  from public, anon, authenticated, service_role;

create or replace function public.reserve_profile_music_search(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_minute timestamptz := date_trunc('minute', clock_timestamp());
begin
  insert into profile_private.profile_music_search_usage as usage (user_id, minute_start, calls)
  values (p_user_id, current_minute, 1)
  on conflict (user_id) do update
    set minute_start = excluded.minute_start,
        calls = case when usage.minute_start = excluded.minute_start then usage.calls + 1 else 1 end
    where usage.minute_start < excluded.minute_start or usage.calls < 30;
  return found;
end;
$$;

revoke all on function public.reserve_profile_music_search(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.reserve_profile_music_search(uuid)
  to service_role;
