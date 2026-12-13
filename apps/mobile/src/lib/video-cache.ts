import * as SecureStore from "expo-secure-store";
import { stableVideoKey } from "./snippet-video-limits";

// Media3 caches the entire URL. Only reuse a signature after a fresh successful
// signing for this viewer and immutable object. Keep at most 64 encrypted entries.
export async function playbackUrl(fresh: string, viewer: string, lifetimeSeconds: number) {
  if (!viewer || !fresh.includes("/storage/v1/object/sign/media-snippets/")) return fresh;
  const path = stableVideoKey(fresh);
  if (path === fresh) return fresh;
  let slot = 0;
  for (const char of path) slot = (slot * 31 + char.charCodeAt(0)) % 64;
  const key = "antidote.video." + slot;
  const now = Date.now();
  // Leave the second half of the URL lifetime for playback and query caching.
  const reuseWindowMs = (lifetimeSeconds * 1000) / 2;
  try {
    const stored = await SecureStore.getItemAsync(key);
    if (stored) {
      const entry = JSON.parse(stored);
      if (
        entry.viewer === viewer &&
        entry.lifetimeSeconds === lifetimeSeconds &&
        entry.savedAt <= now &&
        now - entry.savedAt < reuseWindowMs &&
        typeof entry.url === "string" &&
        stableVideoKey(entry.url) === path
      ) {
        return entry.url as string;
      }
    }
    await SecureStore.setItemAsync(
      key,
      JSON.stringify({ viewer, lifetimeSeconds, savedAt: now, url: fresh }),
    );
  } catch {
    // Secure storage is optional for playback.
  }
  return fresh;
}
