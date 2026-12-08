import { beforeEach, describe, expect, it, vi } from "vitest";
import { pickSnippetVideo } from "./snippet-video";
import { SNIPPET_MAX_BYTES, stableVideoKey, toCachedVideoSource } from "./snippet-video-limits";

const mocks = vi.hoisted(() => ({
  pick: vi.fn(),
  createPlayer: vi.fn(),
}));

vi.mock("expo-file-system", () => ({ File: vi.fn() }));
vi.mock("expo-image-picker", () => ({
  launchImageLibraryAsync: mocks.pick,
  VideoExportPreset: { Passthrough: 0 },
}));
vi.mock("expo-video", () => ({ createVideoPlayer: mocks.createPlayer }));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));

const uri = "file:///moment.mov";

function chooseClip(duration: number | null, fileSize = SNIPPET_MAX_BYTES) {
  mocks.pick.mockResolvedValue({ canceled: false, assets: [{ uri, duration, fileSize }] });
}

describe("profile video picker", () => {
  beforeEach(() => vi.resetAllMocks());

  it("keeps the original clip at the size limit", async () => {
    chooseClip(3100);
    await expect(pickSnippetVideo()).resolves.toBe(uri);
    expect(mocks.pick).toHaveBeenCalledWith(
      expect.objectContaining({ videoExportPreset: 0, mediaTypes: ["videos"] }),
    );
    expect(mocks.createPlayer).not.toHaveBeenCalled();
  });

  it("checks actual video duration when Android omits picker metadata", async () => {
    chooseClip(null);
    const listeners = new Map<string, (event: { duration: number }) => void>();
    const remove = vi.fn();
    const release = vi.fn();
    mocks.createPlayer.mockReturnValue({
      addListener: (event: string, handler: (data: { duration: number }) => void) => {
        listeners.set(event, handler);
        return { remove };
      },
      replaceAsync: async () => listeners.get("sourceLoad")?.({ duration: 3.6 }),
      release,
    });

    await expect(pickSnippetVideo()).rejects.toThrow("najviac 3 sekundy");
    expect(remove).toHaveBeenCalledTimes(2);
    expect(release).toHaveBeenCalledOnce();
  });

  it("rejects oversized videos before reading their duration", async () => {
    chooseClip(null, SNIPPET_MAX_BYTES + 1);
    await expect(pickSnippetVideo()).rejects.toThrow("30 MB");
    expect(mocks.createPlayer).not.toHaveBeenCalled();
  });

  it("stabilizes signed video keys and enables caching only for remote URLs", () => {
    expect(
      stableVideoKey("https://cdn.example/storage/v1/object/sign/media-snippets/u1/0.mp4?token=abc"),
    ).toBe("https://cdn.example/storage/v1/object/sign/media-snippets/u1/0.mp4");
    expect(stableVideoKey("https://cdn.example/video.mp4?v=2")).toBe(
      "https://cdn.example/video.mp4?v=2",
    );
    expect(toCachedVideoSource("https://cdn.example/video.mp4")).toEqual({
      uri: "https://cdn.example/video.mp4",
      useCaching: true,
    });
    expect(toCachedVideoSource("file:///local/clip.mp4")).toBe("file:///local/clip.mp4");
  });
});
