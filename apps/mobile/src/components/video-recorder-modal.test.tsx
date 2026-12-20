import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { VideoRecorderModal } from "./video-recorder-modal";

const mocks = vi.hoisted(() => ({
  record: vi.fn(),
  cameraProps: {} as Record<string, unknown>,
  cameraMounts: 0,
  videoProps: {} as Record<string, unknown>,
  cameraPerm: { granted: true, canAskAgain: true } as { granted: boolean; canAskAgain?: boolean },
  micPerm: { granted: true, canAskAgain: true } as { granted: boolean; canAskAgain?: boolean },
  requestCameraPerm: vi.fn(),
  requestMicPerm: vi.fn(),
  getCameraPerm: vi.fn(),
  getMicPerm: vi.fn(),
  openSettings: vi.fn(),
  onAppStateChange: undefined as undefined | ((state: string) => void),
}));

vi.mock("expo-camera", async () => {
  const React = await import("react");
  return {
    CameraView: React.forwardRef((props: Record<string, unknown>, ref) => {
      mocks.cameraProps = props;
      mocks.cameraMounts += 1;
      React.useImperativeHandle(ref, () => ({ recordAsync: mocks.record, stopRecording: vi.fn() }));
      return null;
    }),
    useCameraPermissions: () => [mocks.cameraPerm, mocks.requestCameraPerm, mocks.getCameraPerm],
    useMicrophonePermissions: () => [mocks.micPerm, mocks.requestMicPerm, mocks.getMicPerm],
  };
});
vi.mock("expo-file-system", () => ({
  Directory: class {
    exists = false;
    create() {}
  },
  File: class {
    size = 1;
    exists = false;
    extension = "";
    copy() {}
    delete() {}
  },
  Paths: { document: "/mock-document" },
}));
vi.mock("expo-video", async () => {
  const React = await import("react");
  return {
    useVideoPlayer: (source: string | null, setup?: (player: {
      source: string | null;
      playing: boolean;
      loop: boolean;
      play: () => void;
    }) => void) => {
      const [player] = React.useState(() => {
        const instance = {
          source,
          playing: false,
          loop: false,
          play() { this.playing = true; },
        };
        setup?.(instance);
        return instance;
      });
      player.source = source;
      return player;
    },
    VideoView: ({
      player,
      ...rest
    }: {
      player: { source: string | null; playing: boolean };
      [key: string]: unknown;
    }) => {
      mocks.videoProps = rest;
      return (
        <div data-testid="video">
          {player.source}:{String(player.playing)}
        </div>
      );
    },
  };
});
vi.mock("lucide-react-native", () => ({
  Check: () => null, RotateCcw: () => null, SwitchCamera: () => null, Video: () => null, X: () => null,
}));
vi.mock("react-native", () => ({
  ActivityIndicator: () => null,
  AppState: {
    addEventListener: (_: string, handler: (state: string) => void) => {
      mocks.onAppStateChange = handler;
      return {
        remove: () => {
          mocks.onAppStateChange = undefined;
        },
      };
    },
  },
  Linking: { openSettings: (...args: unknown[]) => mocks.openSettings(...args) },
  Modal: ({ children }: { children: ReactNode; visible: boolean }) => children,
  Platform: { OS: "android" },
  Pressable: ({ children, onPress, accessibilityLabel }: { children: ReactNode; onPress?: () => void; accessibilityLabel?: string }) =>
    <button aria-label={accessibilityLabel} onClick={onPress}>{children}</button>,
  Text: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-native-reanimated", () => ({ useReducedMotion: () => false }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("@/lib/haptics", () => ({ useHaptic: () => vi.fn() }));
vi.mock("@/lib/theme-context", () => ({ useAppTheme: () => ({ palette: {} }) }));

describe("VideoRecorderModal", () => {
  beforeEach(() => {
    mocks.record.mockReset();
    mocks.cameraProps = {};
    mocks.cameraMounts = 0;
    mocks.videoProps = {};
    mocks.cameraPerm = { granted: true, canAskAgain: true };
    mocks.micPerm = { granted: true, canAskAgain: true };
    mocks.requestCameraPerm.mockReset().mockResolvedValue({ granted: true, canAskAgain: true });
    mocks.requestMicPerm.mockReset().mockResolvedValue({ granted: true, canAskAgain: true });
    mocks.getCameraPerm.mockReset().mockResolvedValue({ granted: true, canAskAgain: true });
    mocks.getMicPerm.mockReset().mockResolvedValue({ granted: true, canAskAgain: true });
    mocks.openSettings.mockReset().mockResolvedValue(undefined);
    mocks.onAppStateChange = undefined;
  });

  it("plays each newly recorded clip in review with textureView, including a retake", async () => {
    mocks.record.mockResolvedValueOnce({ uri: "file://first.mp4" }).mockResolvedValueOnce({ uri: "file://second.mp4" });
    render(<VideoRecorderModal slotIndex={0} onCapture={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByLabelText("Spustiť nahrávanie"));
    await waitFor(() => expect(screen.getByTestId("video").textContent).toBe("file://first.mp4:true"));
    expect(mocks.videoProps.surfaceType).toBe("textureView");
    fireEvent.click(screen.getByText("Znova"));
    fireEvent.click(screen.getByLabelText("Spustiť nahrávanie"));
    await waitFor(() => expect(screen.getByTestId("video").textContent).toBe("file://second.mp4:true"));
  });

  it("does not mount CameraView while the modal is closed", () => {
    render(<VideoRecorderModal slotIndex={null} onCapture={vi.fn()} onClose={vi.fn()} />);
    expect(mocks.cameraMounts).toBe(0);
  });

  it("requests a lighter Android preview while recording the mirrored clip at 1080p", () => {
    render(<VideoRecorderModal slotIndex={0} onCapture={vi.fn()} onClose={vi.fn()} />);
    expect(mocks.cameraProps.pictureSize).toBe("1280x720");
    expect(mocks.cameraProps.videoQuality).toBe("1080p");
    expect(mocks.cameraProps.videoBitrate).toBe(8_000_000);
    expect(mocks.cameraProps.videoStabilizationMode).toBe("off");
    expect(mocks.cameraProps.mirror).toBe(true);
  });

  it("opens settings when camera or microphone permission is permanently denied and refreshes on return", async () => {
    mocks.cameraPerm = { granted: false, canAskAgain: true };
    mocks.micPerm = { granted: false, canAskAgain: true };
    mocks.requestCameraPerm.mockResolvedValueOnce({ granted: false, canAskAgain: false });
    mocks.requestMicPerm.mockResolvedValueOnce({ granted: false, canAskAgain: true });
    mocks.getCameraPerm.mockResolvedValueOnce({ granted: true, canAskAgain: true });
    mocks.getMicPerm.mockResolvedValueOnce({ granted: true, canAskAgain: true });

    render(<VideoRecorderModal slotIndex={0} onCapture={vi.fn()} onClose={vi.fn()} />);

    fireEvent.click(screen.getByText("Povoliť prístup"));
    fireEvent.click(await screen.findByText("Otvoriť nastavenia"));
    expect(mocks.openSettings).toHaveBeenCalledOnce();

    await act(async () => {
      mocks.onAppStateChange?.("active");
    });
    await screen.findByText("Povoliť prístup");
    expect(mocks.record).not.toHaveBeenCalled();
  });
});
