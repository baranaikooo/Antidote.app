import { describe, expect, it, vi } from "vitest";
import {
  androidReleaseDownloadUrl,
  fetchAndroidRelease,
  newerAndroidRelease,
} from "./android-release";

describe("Android release updates", () => {
  it("only offers a newer Android build", () => {
    const release = { code: 95, name: "1.0.95" };
    expect(newerAndroidRelease(release, "94")).toEqual(release);
    expect(newerAndroidRelease(release, "95")).toBeNull();
    expect(newerAndroidRelease(release, "96")).toBeNull();
    expect(androidReleaseDownloadUrl(release)).toBe(
      "https://github.com/baranaikooo/Antidote.app/releases/download/v1.0.95/Antidote-v1.0.95.apk",
    );
  });

  it("rejects malformed releases and unknown installed versions", () => {
    expect(() => newerAndroidRelease(null, "94")).toThrow();
    expect(() => newerAndroidRelease({ code: 95.1, name: "1.0.95" }, "94")).toThrow();
    expect(() => newerAndroidRelease({ code: 95, name: "../95" }, "94")).toThrow();
    expect(() => newerAndroidRelease({ code: 95, name: "1.0.95" }, null)).toThrow();
  });

  it("reports failed release checks rather than claiming the app is current", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    try {
      await expect(fetchAndroidRelease("94")).rejects.toThrow("503");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
