import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { VoiceRecorderBox } from "./voice-recorder-box";

const mocks = vi.hoisted(() => ({
  requestRecordingPermissionsAsync: vi.fn(),
  setAudioModeAsync: vi.fn(),
  prepareToRecordAsync: vi.fn(),
  record: vi.fn(),
  stop: vi.fn(),
  recorderState: {
    isRecording: false,
    durationMillis: 0,
    metering: -20,
  },
  recorderUri: "file:///voice-1.m4a",
}));

vi.mock("expo-audio", () => ({
  AudioModule: {
    requestRecordingPermissionsAsync: mocks.requestRecordingPermissionsAsync,
  },
  RecordingPresets: { HIGH_QUALITY: {} },
  setAudioModeAsync: mocks.setAudioModeAsync,
  useAudioRecorder: () => ({
    prepareToRecordAsync: mocks.prepareToRecordAsync,
    record: mocks.record,
    stop: mocks.stop,
    getStatus: () => ({
      isRecording: mocks.recorderState.isRecording,
      durationMillis: mocks.recorderState.durationMillis,
    }),
    uri: mocks.recorderUri,
  }),
  useAudioRecorderState: () => mocks.recorderState,
}));

vi.mock("lucide-react-native", () => {
  const Icon = () => null;
  return { AudioLines: Icon, Mic: Icon, Send: Icon, Square: Icon, Trash2: Icon, X: Icon };
});

vi.mock("react-native", () => ({
  ActivityIndicator: () => <div data-testid="loading" />,
  Pressable: ({
    children,
    onPress,
    disabled,
    accessibilityLabel,
  }: {
    children?: React.ReactNode;
    onPress?: () => void;
    disabled?: boolean;
    accessibilityLabel?: string;
  }) => (
    <button aria-label={accessibilityLabel} disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/thread-voice-player", () => ({
  ThreadVoicePlayer: ({ label }: { label: string }) => <div>{label}</div>,
}));

vi.mock("@/lib/haptics", () => ({ useHaptic: () => vi.fn() }));

vi.mock("@/lib/theme-context", () => ({
  useAppTheme: () => ({
    palette: {
      surface: "#fff",
      border: "#ddd",
      destructive: "#c72121",
      muted: "#f4ece6",
      foreground: "#1e1817",
      accent: "#b83436",
      accentForeground: "#fff",
      accentInk: "#b83436",
    },
  }),
}));

describe("VoiceRecorderBox", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.recorderState = { isRecording: false, durationMillis: 0, metering: -20 };
    mocks.requestRecordingPermissionsAsync.mockResolvedValue({ granted: true });
    mocks.setAudioModeAsync.mockResolvedValue(undefined);
    mocks.prepareToRecordAsync.mockResolvedValue(undefined);
    mocks.stop.mockResolvedValue(undefined);
  });

  it("auto-starts recording without verbose instructions", async () => {
    render(<VoiceRecorderBox autoStart onSubmit={vi.fn()} onCancel={vi.fn()} />);

    await waitFor(() => {
      expect(mocks.record).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByText(/Povolíš mikrofón/)).toBeNull();
    expect(screen.queryByText("Späť na rozhovor")).toBeNull();
  });

  it("shows minimal recording and preview labels", () => {
    mocks.recorderState = { isRecording: true, durationMillis: 3000, metering: -15 };
    const onRecordingChange = vi.fn();
    const { unmount } = render(
      <VoiceRecorderBox
        maxSeconds={60}
        onRecordingChange={onRecordingChange}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByText("Nahrávam")).toBeTruthy();
    expect(screen.getByText("Hotovo")).toBeTruthy();
    expect(onRecordingChange).toHaveBeenCalledWith(true);
    unmount();

    mocks.recorderState = { isRecording: false, durationMillis: 0, metering: -20 };
    const onSubmit = vi.fn();
    render(
      <VoiceRecorderBox
        initialUri="file:///draft.m4a"
        initialDuration={4}
        previewLabel="Hlasovka"
        submitLabel="Odoslať"
        onRecordingChange={onRecordingChange}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByText("Hlasovka")).toBeTruthy();
    expect(screen.queryByText(/Skontroluj si odpoveď/)).toBeNull();
    expect(screen.queryByText("Späť na rozhovor")).toBeNull();
    fireEvent.click(screen.getByText("Odoslať"));
    expect(onSubmit).toHaveBeenCalledWith("file:///draft.m4a", 4);
  });
});
