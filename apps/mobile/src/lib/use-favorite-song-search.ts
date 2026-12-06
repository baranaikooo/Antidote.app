import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { isSpotifyTrackUrl } from "@antidote/shared/favorite-song";
import { FEATURED_SONGS, searchFavoriteSongs } from "./favorite-song";

export function useFavoriteSongSearch(query: string) {
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const trimmedQuery = query.trim();

  useEffect(() => {
    const delayMs = isSpotifyTrackUrl(trimmedQuery) ? 50 : 300;
    const timer = setTimeout(() => setDebouncedQuery(trimmedQuery), delayMs);
    return () => clearTimeout(timer);
  }, [trimmedQuery]);

  const search = useQuery({
    queryKey: ["favorite-song-search", debouncedQuery],
    queryFn: () => searchFavoriteSongs(debouncedQuery),
    enabled: debouncedQuery.length >= 2 && debouncedQuery === trimmedQuery,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const searching = trimmedQuery.length >= 2 && (trimmedQuery !== debouncedQuery || search.isFetching);
  const results = trimmedQuery.length < 2
    ? FEATURED_SONGS
    : trimmedQuery === debouncedQuery && !search.isError
      ? search.data ?? []
      : [];

  function submit() {
    if (trimmedQuery.length < 2) return;
    if (trimmedQuery === debouncedQuery) void search.refetch();
    else setDebouncedQuery(trimmedQuery);
  }

  return {
    results,
    searching,
    failed: search.isError && trimmedQuery === debouncedQuery,
    submit,
  };
}
