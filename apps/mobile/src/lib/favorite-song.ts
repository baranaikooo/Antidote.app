import {
  saveFavoriteSongWithClient,
  searchFavoriteSongsWithClient,
  type FavoriteSong,
} from "@antidote/shared/favorite-song";
import { supabase } from "./supabase";

export {
  FEATURED_SONGS,
  isSpotifyTrackUrl,
  matchFeaturedSongs,
  parseFavoriteSong,
  type FavoriteSong,
  type MusicSearchResult,
} from "@antidote/shared/favorite-song";

export function searchFavoriteSongs(query: string) {
  return searchFavoriteSongsWithClient(supabase, query);
}

export function saveFavoriteSong(userId: string, song: FavoriteSong | null) {
  return saveFavoriteSongWithClient(supabase, userId, song);
}
