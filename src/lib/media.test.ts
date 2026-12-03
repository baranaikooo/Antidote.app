import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  pickAudioMime,
  pickVideoMime,
  canPlayMime,
  createMediaRecorder,
  openCamera,
} from "./media";

describe("Media Helpers", () => {
  beforeEach(() => {
    // Mock navigator user agent
    Object.defineProperty(window, "navigator", {
      value: { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
      writable: true,
    });

    // Mock MediaRecorder
    global.MediaRecorder = {
      isTypeSupported: vi.fn().mockImplementation((mime) => {
        return mime.includes("webm") || mime.includes("mp4");
      }),
    } as unknown as typeof MediaRecorder;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should pick supported audio mime", () => {
    const mime = pickAudioMime();
    expect(mime).not.toBe("");
    expect(mime).toContain("audio/");
  });

  it("should pick supported video mime without audio codec when audio is absent", () => {
    const mime = pickVideoMime(false);
    expect(mime).not.toBe("");
    expect(mime).toContain("video/");
    expect(mime).not.toContain("opus");
    expect(mime).not.toContain("mp4a");
  });

  it("should pick supported video mime with audio codec when audio is present", () => {
    const mime = pickVideoMime(true);
    expect(mime).not.toBe("");
    expect(mime).toContain("video/");
  });

  it("canPlayMime should return false if document is undefined or mime is empty", () => {
    expect(canPlayMime("")).toBe(false);
  });

  it("prefers hardware-friendly H.264 / VP9 codecs and 5.5 Mbps bitrate for video", () => {
    const recorderCtor = vi.fn();
    global.MediaRecorder = Object.assign(recorderCtor, {
      isTypeSupported: vi
        .fn()
        .mockImplementation(
          (mime: string) => mime === "video/webm;codecs=vp9" || mime === "video/webm;codecs=vp8",
        ),
    }) as unknown as typeof MediaRecorder;

    expect(pickVideoMime(false)).toBe("video/webm;codecs=vp9");
    createMediaRecorder({} as MediaStream, "video/webm;codecs=vp9", "video");
    expect(recorderCtor).toHaveBeenCalledWith(
      {},
      { mimeType: "video/webm;codecs=vp9", videoBitsPerSecond: 5_500_000 },
    );
    createMediaRecorder({} as MediaStream, "video/webm;codecs=vp9", "video", 8_000_000);
    expect(recorderCtor).toHaveBeenLastCalledWith(
      {},
      { mimeType: "video/webm;codecs=vp9", videoBitsPerSecond: 8_000_000 },
    );
  });

  it("keeps uncropped facingMode constraints in openCamera and preserves facingMode on constraint fallback", async () => {
    const fakeStream = {} as MediaStream;
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("Too strict", "OverconstrainedError"))
      .mockResolvedValueOnce(fakeStream);
    Object.defineProperty(window.navigator, "mediaDevices", {
      value: { getUserMedia },
      configurable: true,
    });

    const video = {
      facingMode: "environment",
      width: { ideal: 1440 },
      height: { ideal: 1080 },
      frameRate: { ideal: 30 },
      resizeMode: { exact: "none" },
    };
    const stream = await openCamera({ video, audio: false });
    expect(stream).toBe(fakeStream);
    expect(getUserMedia).toHaveBeenNthCalledWith(1, {
      video,
      audio: false,
    });
    expect(getUserMedia).toHaveBeenNthCalledWith(2, {
      video: { facingMode: "environment" },
      audio: false,
    });
  });
});
