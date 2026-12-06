import type { SupabaseClient } from "@supabase/supabase-js";

export type FavoriteSong = {
  title: string;
  artist: string;
  artworkUrl: string | null;
  previewUrl: string | null;
  spotifyUrl: string;
};

export type MusicSearchResult = FavoriteSong & {
  id: string;
};

export const FEATURED_SONGS: MusicSearchResult[] = [
  {
    id: "featured:505",
    title: "505",
    artist: "Arctic Monkeys",
    artworkUrl:
      "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/1f/46/84/1f468438-c8ff-6c7c-d790-7d9ad31a55b6/dj.ofwxjvjm.jpg/300x300bb.jpg",
    previewUrl:
      "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/e5/69/9b/e5699b1f-19bb-1e1b-ccd7-f8e5113edd5a/mzaf_11259426210084492241.plus.aac.p.m4a",
    spotifyUrl: "https://open.spotify.com/track/58ge6dfP91o9oXMzq3XkIS",
  },
  {
    id: "featured:origami",
    title: "Origami (feat. Ben Cristovao)",
    artist: "Separ",
    artworkUrl:
      "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/6f/b3/55/6fb355e0-ccac-50aa-429a-a55803677d34/73dc4fd3-dd16-4691-afcb-db1c992ab6fa.jpg/300x300bb.jpg",
    previewUrl:
      "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/1c/93/3d/1c933da4-8f81-6150-b4f7-951ea37e78b8/mzaf_15991310094315746035.plus.aac.p.m4a",
    spotifyUrl: "https://open.spotify.com/search/Separ%20Origami",
  },
  {
    id: "featured:birds-of-a-feather",
    title: "BIRDS OF A FEATHER",
    artist: "Billie Eilish",
    artworkUrl:
      "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/92/9f/69/929f69f1-9977-3a44-d674-11f70c852d1b/24UMGIM36186.rgb.jpg/300x300bb.jpg",
    previewUrl:
      "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/34/31/d3/3431d34e-847f-5d66-df83-0bce688d997e/mzaf_18106743962423782018.plus.aac.p.m4a",
    spotifyUrl: "https://open.spotify.com/search/Billie%20Eilish%20BIRDS%20OF%20A%20FEATHER",
  },
  {
    id: "featured:jazda",
    title: "Jazda",
    artist: "Kali",
    artworkUrl:
      "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/bd/8b/f6/bd8bf635-18ae-7062-2c88-6c256080353a/6ae5844d-30da-4185-8147-4004f58bac41.jpg/300x300bb.jpg",
    previewUrl:
      "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/fa/b1/90/fab190d5-820f-35d8-b2ae-19481b6e56f9/mzaf_9680456006467287516.plus.aac.p.m4a",
    spotifyUrl: "https://open.spotify.com/search/Kali%20Jazda",
  },
  {
    id: "featured:instant-crush",
    title: "Instant Crush",
    artist: "Daft Punk & Julian Casablancas",
    artworkUrl:
      "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/e8/43/5f/e8435ffa-b6b9-b171-40ab-4ff3959ab661/886443919266.jpg/300x300bb.jpg",
    previewUrl:
      "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/dc/1e/c2/dc1ec21b-96a0-470c-ee89-2b09346fa847/mzaf_7827098614541126525.plus.aac.p.m4a",
    spotifyUrl: "https://open.spotify.com/search/Daft%20Punk%20Instant%20Crush",
  },
  {
    id: "featured:too-sweet",
    title: "Too Sweet",
    artist: "Hozier",
    artworkUrl:
      "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/5f/1b/62/5f1b6256-03bd-0c7e-6d2a-8935b6e20906/24UMGIM35632.rgb.jpg/300x300bb.jpg",
    previewUrl:
      "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/01/f5/dd/01f5dd2e-7efc-124e-f51c-844a561d9666/mzaf_17896125023751881202.plus.aac.p.m4a",
    spotifyUrl: "https://open.spotify.com/search/Hozier%20Too%20Sweet",
  },
];

function foldText(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

export function matchFeaturedSongs(query: string): MusicSearchResult[] {
  const needle = foldText(query);
  if (!needle) return FEATURED_SONGS;
  return FEATURED_SONGS.filter(
    (song) => foldText(song.title).includes(needle) || foldText(song.artist).includes(needle),
  );
}

export function isSpotifyTrackUrl(query: string) {
  return /(?:https?:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/|spotify:track:)[A-Za-z0-9]{10,40}/i.test(
    query.trim(),
  );
}

const ARTWORK_URL =
  /^https:\/\/(?:[a-z0-9-]+\.)?(?:mzstatic\.com|spotifycdn\.com|scdn\.co|dzcdn\.net)\/\S+$/i;
const PREVIEW_URL = /^https:\/\/audio-ssl\.itunes\.apple\.com\/\S+$/i;
const SPOTIFY_URL = /^https:\/\/open\.spotify\.com\/\S+$/i;

function cleanString(value: unknown, maxLength: number) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function cleanHttpsUrl(value: unknown, pattern: RegExp) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 400 || !pattern.test(trimmed)) return null;
  return trimmed;
}

export function parseFavoriteSong(raw: unknown): FavoriteSong | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const title = cleanString(record.title, 140);
  const artist = cleanString(record.artist, 140);
  const spotifyUrl = cleanHttpsUrl(record.spotifyUrl, SPOTIFY_URL);
  if (!title || !artist || !spotifyUrl) return null;
  return {
    title,
    artist,
    artworkUrl: cleanHttpsUrl(record.artworkUrl, ARTWORK_URL),
    previewUrl: cleanHttpsUrl(record.previewUrl, PREVIEW_URL),
    spotifyUrl,
  };
}

export async function searchFavoriteSongsWithClient(
  client: SupabaseClient,
  query: string,
): Promise<MusicSearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  const { data, error } = await client.functions.invoke("search-profile-music", {
    body: { query: trimmed },
  });
  if (error || !Array.isArray(data?.tracks)) {
    throw error ?? new Error("Music search failed");
  }
  return data.tracks.flatMap((entry: unknown, index: number) => {
    const parsed = parseFavoriteSong(entry);
    if (!parsed) return [];
    const id =
      typeof (entry as { id?: unknown })?.id === "string"
        ? (entry as { id: string }).id
        : `${parsed.artist}:${parsed.title}:${index}`;
    return [{ ...parsed, id }];
  });
}

export async function saveFavoriteSongWithClient(
  client: SupabaseClient,
  userId: string,
  song: FavoriteSong | null,
) {
  const next = song ? parseFavoriteSong(song) : null;
  if (song && !next) throw new Error("Invalid track metadata");
  if (!userId || userId === "00000000-0000-0000-0000-000000000001") return next;

  const { error } = await client.from("profiles").update({ favorite_song: next }).eq("id", userId);
  if (error) throw error;
  return next;
}
