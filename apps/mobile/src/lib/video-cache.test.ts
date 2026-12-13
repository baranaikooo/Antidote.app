import { beforeEach, expect, it, vi } from "vitest";
import { playbackUrl } from "./video-cache";

const storage = vi.hoisted(() => new Map<string, string>());
vi.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => storage.get(key),
  setItemAsync: async (key: string, value: string) => storage.set(key, value),
}));

const path = "https://example.com/storage/v1/object/sign/media-snippets/a/snippet_1_123.mp4";
const first = path + "?token=first";
const fresh = path + "?token=second";

beforeEach(() => {
  storage.clear();
});

it("keeps the native video cache key across new signatures for the same viewer and clip", async () => {
  expect(await playbackUrl(first, "one", 3600)).toBe(first);
  expect(await playbackUrl(fresh, "one", 3600)).toBe(first);
  expect(await playbackUrl(fresh, "two", 3600)).toBe(fresh);
  expect(await playbackUrl("", "one", 3600)).toBe("");
  const replacement = first.replace("_123", "_456");
  expect(await playbackUrl(replacement, "one", 3600)).toBe(replacement);
});

it("rotates links before expiry and never extends their original lifetime", async () => {
  vi.useFakeTimers();
  try {
    await playbackUrl(first, "one", 3600);
    vi.advanceTimersByTime(20 * 60_000);
    expect(await playbackUrl(fresh, "one", 3600)).toBe(first);
    vi.advanceTimersByTime(20 * 60_000);
    expect(await playbackUrl(fresh, "one", 3600)).toBe(fresh);
  } finally {
    vi.useRealTimers();
  }
});

it("keeps the original link for local files and avoids sharing links with a different lifetime", async () => {
  expect(await playbackUrl("file:///clip.mp4", "one", 3600)).toBe("file:///clip.mp4");
  expect(storage.size).toBe(0);
  await playbackUrl(first, "one", 604800);
  expect(await playbackUrl(fresh, "one", 3600)).toBe(fresh);
});
