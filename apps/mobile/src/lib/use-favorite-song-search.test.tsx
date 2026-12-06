import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useFavoriteSongSearch } from "./use-favorite-song-search";

const mocks = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock("./favorite-song", () => ({
  FEATURED_SONGS: [{ id: "featured", title: "Featured" }],
  searchFavoriteSongs: mocks.search,
}));

beforeEach(() => mocks.search.mockReset());

function setup(initialQuery = "") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(({ query }) => useFavoriteSongSearch(query), {
    initialProps: { query: initialQuery },
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

describe("useFavoriteSongSearch", () => {
  it("searches while typing and never displays results for an older query", async () => {
    let resolveOld!: (value: unknown[]) => void;
    mocks.search
      .mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }))
      .mockResolvedValueOnce([{ id: "new", title: "New" }]);
    const { result, rerender } = setup("old");
    await waitFor(() => expect(mocks.search).toHaveBeenCalledWith("old"));
    rerender({ query: "new" });
    expect(result.current.results).toEqual([]);
    await waitFor(() => expect(mocks.search).toHaveBeenCalledWith("new"));
    await waitFor(() => expect(result.current.results[0]?.id).toBe("new"));
    await act(async () => resolveOld([{ id: "old", title: "Old" }]));
    expect(result.current.results[0]?.id).toBe("new");
    rerender({ query: "" });
    expect(result.current.results[0]?.id).toBe("featured");
  });

  it("reports search errors and retries on submit", async () => {
    mocks.search.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([]);
    const { result } = setup("music");
    await waitFor(() => expect(result.current.failed).toBe(true));
    act(() => result.current.submit());
    await waitFor(() => expect(result.current.failed).toBe(false));
    expect(mocks.search).toHaveBeenCalledTimes(2);
  });

  it("triggers Spotify track URL searches with minimal debounce", async () => {
    mocks.search.mockResolvedValueOnce([{ id: "spotify:1", title: "505" }]);
    const url = "https://open.spotify.com/track/58ge6dfP91o9oXMzq3XkIS";
    const { result } = setup(url);
    await waitFor(() => expect(mocks.search).toHaveBeenCalledWith(url), { timeout: 250 });
    await waitFor(() => expect(result.current.results[0]?.id).toBe("spotify:1"));
  });
});
