import { beforeEach, expect, it, vi } from "vitest";
import { fetchUnlockedConversationVideos } from "./conversations";
vi.mock("expo-secure-store", () => ({}));

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), sign: vi.fn() }));
vi.mock("./supabase", () => ({
  supabase: {
    rpc: mocks.rpc,
    storage: { from: () => ({ createSignedUrls: mocks.sign }) },
  },
}));

beforeEach(() => vi.clearAllMocks());

it("loads inbox covers with one lookup and one signing batch, matching by validated path", async () => {
  mocks.rpc.mockResolvedValue({
    data: [
      { partner_id: "a", path: "a/lead.mp4" },
      { partner_id: "b", path: "b/first.mp4" },
      { partner_id: "c", path: "a/lead.mp4" },
      { partner_id: "d", path: "d/%2E%2E/file.mp4" },
    ],
  });
  mocks.sign.mockResolvedValue({
    data: [
      { path: "b/first.mp4", signedUrl: "second" },
      { path: "a/lead.mp4", signedUrl: "first" },
    ],
  });
  expect(await fetchUnlockedConversationVideos(["one", "two"], "viewer")).toEqual({ a: "first", b: "second" });
  expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("inbox_video_covers", {
    p_match_ids: ["one", "two"],
  });
  expect(mocks.sign).toHaveBeenCalledExactlyOnceWith(["a/lead.mp4", "b/first.mp4"], 3600);
});

it("does not sign anything for locked conversations", async () => {
  mocks.rpc.mockResolvedValue({ data: [] });
  expect(await fetchUnlockedConversationVideos(["locked"], "viewer")).toEqual({});
  expect(mocks.sign).not.toHaveBeenCalled();
});
