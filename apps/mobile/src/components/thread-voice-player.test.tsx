import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { signChatVoice } from "@/lib/supabase";
import { ThreadHistoryVoice, ThreadVoicePlayer } from "./thread-voice-player";

const mocks = vi.hoisted(() => ({
  source: vi.fn(),
  setAudioMode: vi.fn(),
  play: vi.fn(),
  replace: vi.fn(),
  withTiming: vi.fn((target: number) => target),
  playing: true,
  buffering: false,
  error: null as string | null,
}));

vi.mock("@/lib/haptics", () => ({ useHaptic: () => vi.fn() }));
vi.mock("react-native-svg", () => ({
  default: ({ children }: { children?: React.ReactNode }) => <svg>{children}</svg>,
  Path: ({ d, opacity }: { d?: string; opacity?: number }) => (
    <path d={d} data-opacity={opacity} />
  ),
}));
vi.mock("expo-audio", () => ({
  getRecordingPermissionsAsync: vi.fn().mockResolvedValue({ granted: false }),
  setAudioModeAsync: mocks.setAudioMode,
  useAudioPlayer: (source: string) => {
    mocks.source(source);
    return {
      isAudioSamplingSupported: false,
      currentTime: 0,
      play: mocks.play,
      pause: vi.fn(),
      seekTo: vi.fn(),
      replace: mocks.replace,
      setPlaybackRate: vi.fn(),
      addListener: () => ({ remove: vi.fn() }),
    };
  },
  useAudioPlayerStatus: () => ({
    playing: mocks.playing,
    duration: 10,
    currentTime: 5,
    didJustFinish: false,
    isBuffering: mocks.buffering,
    error: mocks.error,
  }),
}));

vi.mock("react-native-reanimated", () => ({
  default: { View: ({ children }: { children: React.ReactNode }) => <div>{children}</div> },
  Easing: { linear: (value: number) => value },
  withTiming: mocks.withTiming,
  useAnimatedStyle: (read: () => unknown) => read(),
  useSharedValue: (initial: number) => {
    const value = React.useRef(initial);
    return React.useMemo(() => ({
      get: () => value.current,
      set: (next: number) => { value.current = next; },
    }), []);
  },
}));

vi.mock("lucide-react-native", () => {
  const Icon = () => null;
  return { Check: Icon, Pause: Icon, Play: Icon };
});

vi.mock("react-native", () => ({
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Platform: { OS: "android" },
  Pressable: ({
    children,
    accessibilityLabel,
    accessibilityValue,
    onPress,
  }: {
    children?: React.ReactNode;
    accessibilityLabel?: string;
    accessibilityValue?: { now?: number };
    onPress?: () => void;
  }) => (
    <div aria-label={accessibilityLabel} data-progress={accessibilityValue?.now} onClick={onPress}>
      {children}
    </div>
  ),
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  View: ({
    children,
    style,
  }: {
    children?: React.ReactNode;
    style?: { height?: number; opacity?: number };
  }) => (
    <div data-height={style?.height} data-opacity={style?.opacity}>
      {children}
    </div>
  ),
}));

vi.mock("@/lib/storage", () => ({
  kv: { get: () => null, set: vi.fn() },
}));
vi.mock("@/lib/supabase", () => ({ signChatVoice: vi.fn() }));

vi.mock("@/lib/theme-context", () => ({
  useAppTheme: () => ({
    palette: {
      accent: "#b83436",
      accentInk: "#b83436",
      accentForeground: "#fff",
      muted: "#eee",
      mutedForeground: "#666",
      foreground: "#111",
      destructive: "#c72121",
    },
  }),
}));

describe("ThreadVoicePlayer", () => {
  it("does not switch off the recording mode when playback is blocked", () => {
    mocks.playing = false;
    try {
      render(
        <ThreadVoicePlayer
          id="voice"
          url="https://cdn.example/voice.m4a"
          label="Hlasová správa"
          active={false}
          onActivate={() => false}
        />,
      );
      fireEvent.click(screen.getByLabelText("Prehrať · Hlasová správa"));
      expect(mocks.setAudioMode).not.toHaveBeenCalled();
    } finally {
      mocks.playing = true;
    }
  });
  it("keeps its playback source when the signature refreshes", () => {
    const props = { id: "voice", label: "Hlasová správa", active: true, onActivate: vi.fn() };
    const initialUrl = "https://cdn.example/voice.m4a?token=initial";
    const { rerender } = render(<ThreadVoicePlayer {...props} url={initialUrl} />);
    rerender(<ThreadVoicePlayer {...props} url="https://cdn.example/voice.m4a?token=renewed" />);
    expect(mocks.source).toHaveBeenLastCalledWith(initialUrl);
    expect(screen.getByLabelText("Priebeh · Hlasová správa").getAttribute("data-progress")).toBe(
      "50",
    );
  });
  it("fills matching waveform ribbon layers and stops advancing during buffering", () => {
    const props = {
      id: "voice-msg-1",
      url: "https://cdn.example/voice.m4a",
      label: "Hlasová správa",
      active: true,
      onActivate: vi.fn(),
    };
    const { container, rerender } = render(<ThreadVoicePlayer {...props} />);
    expect(mocks.withTiming).toHaveBeenLastCalledWith(0.51, expect.objectContaining({ duration: 100 }));
    expect(screen.getByLabelText("Priebeh · Hlasová správa").getAttribute("data-progress")).toBe("50");
    const paths = Array.from(container.querySelectorAll("path[data-opacity]"));
    expect(paths).toHaveLength(2);
    expect(paths[1]?.getAttribute("d")).toBe(paths[0]?.getAttribute("d"));
    expect(paths[0]?.getAttribute("d")).toContain("Q ");
    expect(paths[0]?.getAttribute("data-opacity")).toBe("0.32");
    expect(paths[1]?.getAttribute("data-opacity")).toBe("1");

    mocks.buffering = true;
    mocks.withTiming.mockClear();
    try {
      rerender(<ThreadVoicePlayer {...props} />);
      expect(mocks.withTiming).not.toHaveBeenCalled();
    } finally {
      mocks.buffering = false;
    }
  });

  it("shows a waveform before a legacy message has a signed audio URL", async () => {
    const client = new QueryClient();
    const resolveLater = Promise.withResolvers<string>();
    vi.mocked(signChatVoice).mockReturnValueOnce(resolveLater.promise);
    const { container } = render(
      <QueryClientProvider client={client}>
        <ThreadHistoryVoice
          id="legacy"
          userId="user-1"
          path="legacy.m4a"
          url=""
          duration={0}
          label="Hlasová správa"
          active={false}
          onActivate={vi.fn()}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByText("Načítavam hlasovku…")).toBeTruthy();
    expect(container.querySelectorAll("path[data-opacity]")).toHaveLength(1);
    resolveLater.resolve("https://cdn.example/voice.m4a");
    expect(await screen.findByLabelText("Priebeh · Hlasová správa")).toBeTruthy();
  });

  it("plays on the same retry tap after refreshing an expired voice link", async () => {
    mocks.playing = false;
    mocks.error = "Link expired";
    const freshUrl = "https://cdn.example/voice.m4a?token=fresh";
    const reload = vi.fn().mockResolvedValue(freshUrl);
    try {
      render(
        <ThreadVoicePlayer
          id="expired-voice"
          url="https://cdn.example/voice.m4a?token=expired"
          label="Hlasová správa"
          active
          onActivate={() => undefined}
          onReload={reload}
        />,
      );
      fireEvent.click(screen.getByLabelText("Prehrať · Hlasová správa"));
      await waitFor(() => expect(mocks.play).toHaveBeenCalledOnce());
      expect(reload).toHaveBeenCalledOnce();
      expect(mocks.replace).toHaveBeenCalledWith(freshUrl);
    } finally {
      mocks.playing = true;
      mocks.error = null;
    }
  });
});
