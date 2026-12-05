import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { FEATURED_SONGS, searchFavoriteSongs } from "./favorite-song";

export function useFavoriteSongSearch(query: string) {
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const trimmedQuery = query.trim();

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(trimmedQuery), 350);
    return () => clearTimeout(timer);
  }, [trimmedQuery]);

  const search = useQuery({
    queryKey: ["favorite-song-search", debouncedQuery],
    queryFn: () => searchFavoriteSongs(debouncedQuery),
    enabled: debouncedQuery.length >= 2 && debouncedQuery === trimmedQuery,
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
