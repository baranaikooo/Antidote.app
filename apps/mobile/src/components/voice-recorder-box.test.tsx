import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { VoiceRecorderBox } from "./voice-recorder-box";

const mocks = vi.hoisted(() => ({
  openSettings: vi.fn(),
  getRecordingPermissionsAsync: vi.fn(),
  onStateChange: undefined as undefined | ((state: string) => void),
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
    getRecordingPermissionsAsync: mocks.getRecordingPermissionsAsync,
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
  Linking: { openSettings: mocks.openSettings },
  AppState: {
    addEventListener: (_: string, handler: (state: string) => void) => {
      mocks.onStateChange = handler;
      return {
        remove: () => {
          mocks.onStateChange = undefined;
        },
      };
    },
  },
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
  View: ({
    children,
    accessibilityRole,
    accessibilityValue,
  }: React.PropsWithChildren<{
    accessibilityRole?: string;
    accessibilityValue?: { now: number; max: number };
  }>) => (
    <div
      role={accessibilityRole}
      aria-valuenow={accessibilityValue?.now}
      aria-valuemax={accessibilityValue?.max}
    >
      {children}
    </div>
  ),
}));

vi.mock("react-native-reanimated", () => ({ useReducedMotion: () => false }));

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

  it("refreshes blocked access on return without recording until the next tap", async () => {
    mocks.requestRecordingPermissionsAsync.mockResolvedValueOnce({
      granted: false,
      canAskAgain: false,
    });
    mocks.openSettings.mockResolvedValue(undefined);
    mocks.getRecordingPermissionsAsync
      .mockResolvedValueOnce({ granted: false, canAskAgain: false })
      .mockResolvedValueOnce({ granted: true });
    render(<VoiceRecorderBox autoStart onSubmit={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.click(await screen.findByText("Otvoriť nastavenia"));
    expect(mocks.openSettings).toHaveBeenCalledOnce();
    await act(async () => mocks.onStateChange?.("active"));
    fireEvent.click(screen.getByText("Otvoriť nastavenia"));
    await act(async () => mocks.onStateChange?.("active"));
    await waitFor(() => expect(screen.queryByText("Otvoriť nastavenia")).toBeNull());
    expect(mocks.record).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("Nahrať hlasovku"));
    await waitFor(() => expect(mocks.record).toHaveBeenCalledOnce());
  });

  it("keeps a manual recovery path when settings cannot open", async () => {
    mocks.requestRecordingPermissionsAsync.mockResolvedValueOnce({
      granted: false,
      canAskAgain: false,
    });
    mocks.openSettings.mockRejectedValueOnce(new Error("Unavailable"));
    render(<VoiceRecorderBox autoStart onSubmit={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.click(await screen.findByText("Otvoriť nastavenia"));
    await screen.findByText(/Otvor nastavenia telefónu/);
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it("allows retry when the system can still request permission", async () => {
    mocks.requestRecordingPermissionsAsync.mockResolvedValueOnce({
      granted: false,
      canAskAgain: true,
    });
    render(<VoiceRecorderBox autoStart onSubmit={vi.fn()} onCancel={vi.fn()} />);
    await screen.findByText(/povoľ prístup k mikrofónu/i);
    expect(screen.queryByText("Otvoriť nastavenia")).toBeNull();
    fireEvent.click(screen.getByLabelText("Nahrať hlasovku"));
    await waitFor(() => expect(mocks.record).toHaveBeenCalledOnce());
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
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("3");
    expect(screen.getByRole("progressbar").getAttribute("aria-valuemax")).toBe("60");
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
