import { describe, expect, it, vi } from "vitest";
import {
  extractSpotifyTrackId,
  matchItunesForSpotifyTrack,
  normalizeSearchQuery,
  parseSpotifyEmbedEntity,
  rankAndDedupeTracks,
  resolveSpotifyTrack,
  stripTitleDecorators,
} from "../../supabase/functions/search-profile-music/search.ts";

describe("search-profile-music helpers", () => {
  it("extracts Spotify track IDs from URLs, share text, and URIs", () => {
    expect(
      extractSpotifyTrackId("https://open.spotify.com/track/58ge6dfP91o9oXMzq3XkIS?si=abc"),
    ).toBe("58ge6dfP91o9oXMzq3XkIS");
    expect(
      extractSpotifyTrackId(
        "Počúvaj túto skladbu https://open.spotify.com/intl-sk/track/58ge6dfP91o9oXMzq3XkIS",
      ),
    ).toBe("58ge6dfP91o9oXMzq3XkIS");
    expect(extractSpotifyTrackId("spotify:track:58ge6dfP91o9oXMzq3XkIS")).toBe(
      "58ge6dfP91o9oXMzq3XkIS",
    );
    expect(
      extractSpotifyTrackId("https://open.spotify.com/album/58ge6dfP91o9oXMzq3XkIS"),
    ).toBeNull();
  });

  it("normalizes search punctuation and strips title decorators for deduplication", () => {
    expect(normalizeSearchQuery("Arctic Monkeys - 505")).toBe("Arctic Monkeys 505");
    expect(stripTitleDecorators("Origami (feat. Ben Cristovao)")).toBe("Origami");
    expect(stripTitleDecorators("Home (2019 Remaster)")).toBe("Home");
  });

  it("ranks original studio tracks above live versions, covers, and duplicates", () => {
    const results = rankAndDedupeTracks({
      query: "Arctic Monkeys 505",
      skTracks: [
        {
          trackId: 1,
          trackName: "505 (Live)",
          artistName: "Arctic Monkeys",
          collectionName: "Live at the Royal Albert Hall",
          artworkUrl100: "https://is1-ssl.mzstatic.com/100x100bb.jpg",
          previewUrl: "https://audio-ssl.itunes.apple.com/live.m4a",
        },
        {
          trackId: 2,
          trackName: "505",
          artistName: "Arctic Monkeys",
          collectionName: "Favourite Worst Nightmare",
          artworkUrl100: "https://is1-ssl.mzstatic.com/100x100bb.jpg",
          previewUrl: "https://audio-ssl.itunes.apple.com/studio.m4a",
        },
        {
          trackId: 3,
          trackName: "505 (8-Bit Arctic Monkeys Emulation)",
          artistName: "8-Bit Arcade",
          collectionName: "8-Bit Tribute",
        },
      ],
      usTracks: [
        {
          trackId: 2,
          trackName: "505",
          artistName: "Arctic Monkeys",
          collectionName: "Favourite Worst Nightmare",
          artworkUrl100: "https://is1-ssl.mzstatic.com/100x100bb.jpg",
          previewUrl: "https://audio-ssl.itunes.apple.com/studio.m4a",
        },
      ],
      deezerTracks: [
        {
          id: 10,
          title: "505",
          rank: 955800,
          artist: { name: "Arctic Monkeys" },
        },
      ],
    });

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      id: "itunes:2",
      title: "505",
      artist: "Arctic Monkeys",
      previewUrl: "https://audio-ssl.itunes.apple.com/studio.m4a",
    });
  });

  it("drops unrelated artist tracks when a query has a full multi-word match", () => {
    const results = rankAndDedupeTracks({
      query: "Billie Eilish Birds",
      skTracks: [
        {
          trackId: 100,
          trackName: "BIRDS OF A FEATHER",
          artistName: "Billie Eilish",
          artworkUrl100: "https://is1-ssl.mzstatic.com/100x100bb.jpg",
        },
        {
          trackId: 101,
          trackName: "wish you were gay",
          artistName: "Billie Eilish",
          artworkUrl100: "https://is1-ssl.mzstatic.com/100x100bb.jpg",
        },
      ],
      usTracks: [],
      deezerTracks: [],
    });

    expect(results.map((r) => r.title)).toEqual(["BIRDS OF A FEATHER"]);
  });

  it("prefers popular artist tracks over obscure same-name title collisions", () => {
    const results = rankAndDedupeTracks({
      query: "Rytmus",
      skTracks: [
        {
          trackId: 201,
          trackName: "Rytmus",
          artistName: "The University Of Utah Singers",
        },
        {
          trackId: 202,
          trackName: "Sám",
          artistName: "Rytmus",
        },
      ],
      usTracks: [],
      deezerTracks: [
        {
          id: 301,
          title: "Zlatokopky",
          rank: 237072,
          artist: { name: "Rytmus" },
        },
        {
          id: 302,
          title: "Sám",
          rank: 150000,
          artist: { name: "Rytmus" },
        },
      ],
    });

    expect(results[0]?.artist).toBe("Rytmus");
    expect(results[1]?.artist).toBe("Rytmus");
  });

  it("ranks real artist+title studio track above cover stuffing artist name into title", () => {
    const results = rankAndDedupeTracks({
      query: "eminem lose yourself",
      skTracks: [],
      usTracks: [],
      deezerTracks: [
        {
          id: 1,
          title: "Eminem (Lose Yourself)[Epic Version]",
          rank: 89906,
          artist: { name: "TM." },
          album: { cover_medium: "https://cdn-images.dzcdn.net/images/cover/tm/250x250.jpg" },
        },
        {
          id: 2,
          title: "Lose Yourself",
          rank: 980436,
          artist: { name: "Eminem" },
          album: { cover_medium: "https://cdn-images.dzcdn.net/images/cover/eminem/250x250.jpg" },
        },
        {
          id: 3,
          title: 'Lose Yourself (From "8 Mile" Soundtrack)',
          rank: 662749,
          artist: { name: "Eminem" },
        },
      ],
    });

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      title: "Lose Yourself",
      artist: "Eminem",
      artworkUrl: "https://cdn-images.dzcdn.net/images/cover/eminem/250x250.jpg",
    });
  });

  it("parses Spotify embed entity and only attaches iTunes preview when artist matches", async () => {
    const html = `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
      props: {
        pageProps: {
          state: {
            data: {
              entity: {
                name: "Home",
                artists: [{ name: "Caribou" }],
                visualIdentity: {
                  image: [{ url: "https://image-cdn-fa.spotifycdn.com/image/abc" }],
                },
              },
            },
          },
        },
      },
    })}</script></html>`;

    expect(parseSpotifyEmbedEntity(html)).toEqual({
      title: "Home",
      artists: ["Caribou"],
      artworkUrl: "https://image-cdn-fa.spotifycdn.com/image/abc",
    });

    const wrongItunesMatch = matchItunesForSpotifyTrack(
      [
        {
          trackId: 1,
          trackName: "Home",
          artistName: "Michael Bublé",
          previewUrl: "https://audio-ssl.itunes.apple.com/wrong.m4a",
        },
      ],
      "Home",
      ["Caribou"],
    );
    expect(wrongItunesMatch.previewUrl).toBeNull();

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("open.spotify.com/embed/track/")) {
        return new Response(html, { status: 200 });
      }
      if (url.includes("open.spotify.com/oembed")) {
        return Response.json({ title: "Home" });
      }
      return Response.json({
        results: [
          {
            trackId: 1,
            trackName: "Home",
            artistName: "Michael Bublé",
            previewUrl: "https://audio-ssl.itunes.apple.com/wrong.m4a",
          },
          {
            trackId: 2,
            trackName: "Home",
            artistName: "Caribou",
            previewUrl: "https://audio-ssl.itunes.apple.com/caribou.m4a",
          },
        ],
      });
    });

    const resolved = await resolveSpotifyTrack(
      "58ge6dfP91o9oXMzq3XkIS",
      mockFetch as unknown as typeof fetch,
    );
    expect(resolved).toEqual({
      id: "spotify:58ge6dfP91o9oXMzq3XkIS",
      title: "Home",
      artist: "Caribou",
      artworkUrl: "https://image-cdn-fa.spotifycdn.com/image/abc",
      previewUrl: "https://audio-ssl.itunes.apple.com/caribou.m4a",
      spotifyUrl: "https://open.spotify.com/track/58ge6dfP91o9oXMzq3XkIS",
    });
  });
});
