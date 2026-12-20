import { beforeEach, describe, expect, it, vi } from "vitest";
import { redirectSystemPath } from "../app/+native-intent";
import { handleNativeAuthCallbackUrl } from "./supabase";

const exchangeCodeForSession = vi.hoisted(() => vi.fn());

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { exchangeCodeForSession } }),
}));
vi.mock("expo-apple-authentication", () => ({}));
vi.mock("expo-web-browser", () => ({ maybeCompleteAuthSession: vi.fn() }));
vi.mock("expo-file-system", () => ({}));
vi.mock("expo-secure-store", () => ({}));
vi.mock("./storage", () => ({
  secureAuthStorage: {},
  kv: { get: () => null, set: () => {}, remove: () => {} },
}));

describe("native OAuth return", () => {
  beforeEach(() => {
    exchangeCodeForSession.mockReset();
  });

  it("routes an auth return to the session gate and preserves other deep links", () => {
    expect(redirectSystemPath({ path: "antidote://auth?code=example", initial: true })).toBe("/");
    expect(redirectSystemPath({ path: "/thread/match-1", initial: false })).toBe("/thread/match-1");
  });

  it("exchanges a code once when the browser and the link listener both deliver it", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const callback = "antidote://auth?code=duplicate";
    await expect(
      Promise.all([handleNativeAuthCallbackUrl(callback), handleNativeAuthCallbackUrl(callback)]),
    ).resolves.toEqual([true, true]);
    expect(exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith("duplicate");
  });

  it("ignores other URLs and reports an incomplete auth return", async () => {
    await expect(handleNativeAuthCallbackUrl("antidote://settings")).resolves.toBe(false);
    await expect(handleNativeAuthCallbackUrl("https://auth/?code=example")).resolves.toBe(false);
    await expect(handleNativeAuthCallbackUrl("antidote://auth")).rejects.toThrow(
      /nedokončilo|did not finish/,
    );
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("reports an exchange failure and accepts a subsequent auth return", async () => {
    exchangeCodeForSession.mockResolvedValueOnce({ error: new Error("expired") });
    exchangeCodeForSession.mockResolvedValueOnce({ error: null });
    await expect(handleNativeAuthCallbackUrl("antidote://auth?code=expired")).rejects.toThrow(
      "expired",
    );
    await expect(handleNativeAuthCallbackUrl("antidote://auth?code=fresh")).resolves.toBe(true);
  });
});
