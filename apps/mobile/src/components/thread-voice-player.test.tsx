import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { ThreadVoicePlayer } from "./thread-voice-player";

const mocks = vi.hoisted(() => ({ source: vi.fn(), setAudioMode: vi.fn(), playing: true }));

vi.mock("expo-audio", () => ({
  getRecordingPermissionsAsync: vi.fn().mockResolvedValue({ granted: false }),
  setAudioModeAsync: mocks.setAudioMode,
  useAudioPlayer: (source: string) => {
    mocks.source(source);
    return {
      isAudioSamplingSupported: false,
      currentTime: 0,
      play: vi.fn(),
      pause: vi.fn(),
      seekTo: vi.fn(),
      replace: vi.fn(),
      setPlaybackRate: vi.fn(),
      addListener: () => ({ remove: vi.fn() }),
    };
  },
  useAudioPlayerStatus: () => ({
    playing: mocks.playing,
    duration: 10,
    currentTime: 5,
    didJustFinish: false,
    error: null,
  }),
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
  it("renders varied Instagram-style waveform bars and live playback progress", () => {
    const { container } = render(
      <ThreadVoicePlayer
        id="voice-msg-1"
        url="https://cdn.example/voice.m4a"
        label="Hlasová správa"
        duration={10}
        active
        onActivate={vi.fn()}
      />,
    );

    const slider = screen.getByLabelText("Priebeh · Hlasová správa");
    expect(slider.getAttribute("data-progress")).toBe("50");

    const barEls = Array.from(container.querySelectorAll("[data-opacity]"));
    const bars = barEls.map((el) => Number(el.getAttribute("data-height")));
    expect(bars.length).toBe(28);
    expect(new Set(bars.map((h) => Math.round(h))).size).toBeGreaterThan(4);
    expect(barEls[0]?.getAttribute("data-opacity")).toBe("1");
    expect(barEls[27]?.getAttribute("data-opacity")).toBe("0.32");
  });
});
