import { describe, expect, it } from "vitest";
import {
  FEATURED_GIFS,
  MESSAGE_REACTION_EMOJIS,
  matchFeaturedGifs,
  readChatGif,
} from "./chat-reactions";
import { toRankedMatch } from "./resonance";

describe("chat GIFs", () => {
  it("reads messages containing either a featured GIF or a Klipy result", () => {
    const featured = FEATURED_GIFS[0]!;
    expect(readChatGif(featured.url)).toEqual({
      kind: "gif",
      url: featured.url,
      label: featured.label,
    });
    const klipy = "https://static.klipy.com/ii/hello/a.gif";
    expect(readChatGif(klipy)).toEqual({ kind: "gif", url: klipy, label: "GIF" });
  });

  it("keeps other media URLs out of the GIF renderer", () => {
    expect(readChatGif("https://static.klipy.com.example.org/ii/a.gif")).toBeUndefined();
    expect(readChatGif("https://static.klipy.com/ii/a.mp4")).toBeUndefined();
  });

  it("matches Slovak labels without requiring diacritics", () => {
    expect(matchFeaturedGifs("prekvapena macka").map(({ label }) => label)).toEqual([
      "Prekvapená mačka",
    ]);
  });

  it("exposes supported message reaction emojis and maps liveness verification on matches", () => {
    expect(MESSAGE_REACTION_EMOJIS).toHaveLength(6);
    const ranked = toRankedMatch({
      id: "u1",
      name: "Eva",
      age: 26,
      city: "Košice",
      top_priority: "rodina",
      shared_reflection: null,
      distance_km: 12,
      score: 88,
      liveness_verified: true,
    });
    expect(ranked.livenessVerified).toBe(true);
  });
});
