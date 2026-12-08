import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useProfileAudio } from "./profile-card-details";

const mocks = vi.hoisted(() => {
  const play = vi.fn();
  const pause = vi.fn();
  const replace = vi.fn();
  const seekTo = vi.fn();
  return {
    setAudioModeAsync: vi.fn(),
    play,
    pause,
    replace,
    seekTo,
    player: { play, pause, replace, seekTo },
    useAudioPlayer: vi.fn(),
    status: {
      playing: false,
      isLoaded: false,
      didJustFinish: false,
      currentTime: 0,
      duration: 0,
      error: null as string | null,
    },
  };
});

vi.mock("react-native", () => ({
  ActivityIndicator: () => null,
  Linking: { openURL: vi.fn() },
  Pressable: () => null,
  Text: () => null,
  View: () => null,
}));
vi.mock("lucide-react-native", () => ({
  ChevronDown: () => null,
  ChevronUp: () => null,
  Disc3: () => null,
  ExternalLink: () => null,
  Mic: () => null,
  Pause: () => null,
  Play: () => null,
  ShieldCheck: () => null,
}));
vi.mock("@/typography", () => ({ typography: { title: "title" } }));
vi.mock("expo-audio", () => ({
  setAudioModeAsync: mocks.setAudioModeAsync,
  useAudioPlayer: (...args: unknown[]) => {
    mocks.useAudioPlayer(...args);
    return mocks.player;
  },
  useAudioPlayerStatus: () => mocks.status,
}));
vi.mock("expo-image", () => ({ Image: () => null }));
vi.mock("expo-router", () => ({ useFocusEffect: () => {} }));
vi.mock("@/lib/haptics", () => ({ useHaptic: () => () => {} }));
vi.mock("@/lib/theme-context", () => ({ useAppTheme: () => ({ palette: {} }) }));
vi.mock("@/components/resonance-avatar", () => ({ ResonanceAvatar: () => null }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.setAudioModeAsync.mockResolvedValue(undefined);
  mocks.seekTo.mockResolvedValue(undefined);
  mocks.status = {
    playing: false,
    isLoaded: false,
    didJustFinish: false,
    currentTime: 0,
    duration: 0,
    error: null,
  };
});

describe("useProfileAudio", () => {
  it("loads lazily on play and enables silent-mode playback", async () => {
    const url = "https://audio-ssl.itunes.apple.com/preview.m4a";
    const { result } = renderHook(() => useProfileAudio(url, { lazy: true }));

    expect(mocks.useAudioPlayer).toHaveBeenCalledWith(null, { updateInterval: 150 });
    expect(mocks.replace).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.play();
    });

    expect(mocks.setAudioModeAsync).toHaveBeenCalledWith({
      allowsRecording: false,
      playsInSilentMode: true,
    });
    expect(mocks.replace).toHaveBeenCalledWith(url);
    expect(mocks.play).toHaveBeenCalledTimes(1);
  });

  it("does not start playback if paused while audio session setup is pending", async () => {
    let resolveAudioMode!: () => void;
    mocks.setAudioModeAsync.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveAudioMode = resolve;
        }),
    );

    const { result } = renderHook(() =>
      useProfileAudio("https://audio-ssl.itunes.apple.com/preview.m4a", { lazy: true }),
    );

    let playPromise!: Promise<void>;
    act(() => {
      playPromise = result.current.play();
    });
    act(() => {
      result.current.pause();
    });
    await act(async () => {
      resolveAudioMode();
      await playPromise;
    });

    expect(mocks.pause).toHaveBeenCalledTimes(1);
    expect(mocks.play).not.toHaveBeenCalled();
  });

  it("seeks back to start when replaying a finished track", async () => {
    const url = "https://audio-ssl.itunes.apple.com/preview.m4a";
    mocks.status.isLoaded = true;
    mocks.status.didJustFinish = true;
    mocks.status.duration = 30;
    mocks.status.currentTime = 30;

    const { result } = renderHook(() => useProfileAudio(url));

    await act(async () => {
      await result.current.play();
    });

    await waitFor(() => expect(mocks.seekTo).toHaveBeenCalledWith(0));
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(mocks.play).toHaveBeenCalledTimes(1);
  });
});
