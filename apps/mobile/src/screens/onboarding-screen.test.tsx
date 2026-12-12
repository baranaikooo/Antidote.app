import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OnboardingScreen } from "./onboarding-screen";

const mocks = vi.hoisted(() => ({
  kvStore: new Map<string, string>(),
  scrollContentStyle: {} as Record<string, unknown>,
  videoMounts: 0,
  videoProps: {} as Record<string, unknown>,
  videoPlaying: false,
  saveUserProfile: vi.fn().mockResolvedValue(undefined),
  saveSnippetDraftFile: vi.fn(
    (_userId: string, slot: number, _uri: string) => `file:///doc/snippet_${slot}.mp4`,
  ),
  triggerCapture: null as null | ((slot: number, uri: string) => void),
}));

vi.mock("expo", () => ({
  useEvent: () => undefined,
}));
vi.mock("expo-router", () => ({
  useFocusEffect: vi.fn(),
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("lucide-react-native", () => {
  const Icon = () => null;
  return {
    Camera: Icon,
    Check: Icon,
    ChevronLeft: Icon,
    ChevronRight: Icon,
    Film: Icon,
    Mic: Icon,
    Music: Icon,
    Star: Icon,
    Trash2: Icon,
    Upload: Icon,
    Volume2: Icon,
    VolumeX: Icon,
  };
});
vi.mock("react-native", () => ({
  ActivityIndicator: () => null,
  BackHandler: { addEventListener: () => ({ remove: vi.fn() }) },
  Pressable: ({
    children,
    onPress,
    disabled,
    accessibilityLabel,
  }: {
    children: ReactNode;
    onPress?: () => void;
    disabled?: boolean;
    accessibilityLabel?: string;
  }) => (
    <button aria-label={accessibilityLabel} disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
  ScrollView: ({
    children,
    contentContainerStyle,
  }: {
    children: ReactNode;
    contentContainerStyle?: Record<string, unknown>;
  }) => {
    mocks.scrollContentStyle = contentContainerStyle ?? {};
    return <div>{children}</div>;
  },
  StyleSheet: { absoluteFill: {} },
  Text: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  TextInput: ({
    value,
    onChangeText,
    accessibilityLabel,
  }: {
    value?: string;
    onChangeText?: (text: string) => void;
    accessibilityLabel?: string;
  }) => (
    <input
      aria-label={accessibilityLabel}
      value={value ?? ""}
      onChange={(e) => onChangeText?.(e.target.value)}
    />
  ),
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-native-keyboard-controller", () => ({
  KeyboardAvoidingView: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("expo-video", async () => {
  const React = await import("react");
  return {
    useVideoPlayer: (
      source: string | null,
      setup?: (player: {
        source: string | null;
        loop: boolean;
        muted: boolean;
        timeUpdateEventInterval: number;
        currentTime: number;
        play: () => void;
        pause: () => void;
        addListener: () => { remove: () => void };
      }) => void,
    ) => {
      const [player] = React.useState(() => {
        mocks.videoMounts += 1;
        const instance = {
          source,
          loop: false,
          muted: false,
          timeUpdateEventInterval: 0,
          currentTime: 0,
          play() {
            mocks.videoPlaying = true;
          },
          pause() {
            mocks.videoPlaying = false;
          },
          addListener() {
            return { remove: vi.fn() };
          },
        };
        setup?.(instance);
        return instance;
      });
      return player;
    },
    VideoView: (props: Record<string, unknown>) => {
      mocks.videoProps = props;
      return <div data-testid="snippet-video" />;
    },
  };
});
vi.mock("react-native-gesture-handler", () => ({
  GestureDetector: ({ children }: { children: ReactNode }) => <>{children}</>,
  usePanGesture: () => ({}),
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: ({ children }: { children: ReactNode }) => <div>{children}</div> },
  FadeInUp: { duration: () => ({ reduceMotion: () => undefined }) },
  ReduceMotion: { System: "system" },
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => false,
  useSharedValue: (v: number) => ({ get: () => v, set: vi.fn() }),
  withSpring: (v: number) => v,
}));
vi.mock("react-native-svg", () => ({
  default: () => null,
  Defs: () => null,
  G: () => null,
  LinearGradient: () => null,
  Path: () => null,
  Rect: () => null,
  Stop: () => null,
}));
vi.mock("react-native-worklets", () => ({
  scheduleOnRN: vi.fn(),
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("@antidote/shared", () => ({
  ARCHETYPES: { ANALYTIK: { label: "Analytik" } },
  PRIORITY_CATEGORIES: [{ id: "rodina", label: "Rodina" }],
  REFLECTION_MAX_LENGTH: 200,
  REFLECTION_QUESTION: "Otázka",
  orbSeedFor: () => ({ archetype: "ANALYTIK" }),
  priorityDistributionFromPercentages: (p: Record<string, number>) => p,
  readSituationScores: (scores: number[]) => scores,
  scaleSituationWeight: (w: number) => w,
}));
vi.mock("@/components/motion-pressable", () => ({
  MotionPressable: ({
    children,
    onPress,
    disabled,
    accessibilityLabel,
  }: {
    children: ReactNode;
    onPress?: () => void;
    disabled?: boolean;
    accessibilityLabel?: string;
  }) => (
    <button aria-label={accessibilityLabel} disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/music-sheet", () => ({ MusicSheet: () => null }));
vi.mock("@/components/nebula-orb", () => ({ NebulaOrb: () => null }));
vi.mock("@/components/profile-card-details", () => ({
  ProfileSong: () => null,
  VoiceIntroPlayer: () => null,
}));
vi.mock("@/components/voice-intro-drawer", () => ({ VoiceIntroDrawer: () => null }));
vi.mock("@/components/priority-bankroll", () => ({
  priorityDraftKey: (id: string) => `prio:${id}`,
  PriorityBankroll: ({ onConfirm }: { onConfirm: (values: Record<string, number>) => void }) => (
    <button
      onClick={() =>
        onConfirm({ rodina: 100, kariera: 0, stabilita: 0, kreativita: 0, sloboda: 0 })
      }
    >
      ConfirmPriorities
    </button>
  ),
}));
vi.mock("@/components/pressure-test", () => ({
  PressureTest: ({
    onDone,
  }: {
    onDone: (result: {
      attachmentStyle: string;
      responseTime: number;
      hesitated: boolean;
      scenarioId: string;
    }) => void;
  }) => (
    <button
      onClick={() =>
        onDone({
          attachmentStyle: "Secure",
          responseTime: 2.1,
          hesitated: false,
          scenarioId: "scenario_01_ghosting",
        })
      }
    >
      CompletePressure
    </button>
  ),
}));
vi.mock("@/components/video-recorder-modal", () => ({
  VideoRecorderModal: ({
    slotIndex,
    onCapture,
  }: {
    slotIndex: number | null;
    onCapture: (slot: number, uri: string) => void;
  }) => {
    mocks.triggerCapture = onCapture;
    return slotIndex !== null ? <div data-testid="recorder-open" /> : null;
  },
}));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: { user_metadata: { full_name: "Jana" } },
    profile: null,
    setProfile: vi.fn(),
    refreshProfile: vi.fn().mockResolvedValue(undefined),
  }),
}));
vi.mock("@/lib/favorite-song", () => ({ saveFavoriteSong: vi.fn() }));
vi.mock("@/lib/haptics", () => ({ useHaptic: () => vi.fn() }));
vi.mock("@/lib/storage", () => ({
  kv: {
    get: (k: string) => mocks.kvStore.get(k) ?? null,
    set: (k: string, v: string) => {
      mocks.kvStore.set(k, v);
    },
    remove: (k: string) => {
      mocks.kvStore.delete(k);
    },
  },
  saveSnippetDraftFile: (...args: [string, number, string]) => mocks.saveSnippetDraftFile(...args),
  removeSnippetDraftFile: vi.fn(),
  clearSnippetDraftFiles: vi.fn(),
  getSnippetDraftUri: () => null,
}));
vi.mock("@/lib/startup-permissions", () => ({ useDetectedLocation: () => null }));
vi.mock("@/lib/snippet-video", () => ({ pickSnippetVideo: vi.fn() }));
vi.mock("@/lib/supabase", () => ({
  deleteSnippetVideo: vi.fn(),
  removeProfileVoiceIntro: vi.fn(),
  saveProfileVoiceIntroFile: vi.fn(),
  saveSnippetVideo: vi.fn().mockResolvedValue("user-1/0.mp4"),
  saveUserProfile: (...args: unknown[]) => mocks.saveUserProfile(...args),
}));
vi.mock("@/lib/theme-context", () => ({
  useAppTheme: () => ({
    palette: {
      background: "#f3f1ee",
      surface: "#fff",
      card: "#fff",
      foreground: "#1e1817",
      muted: "#f4ece6",
      mutedForeground: "#6a5d59",
      secondary: "#efe5dd",
      accent: "#b83436",
      accentInk: "#b83436",
      accentForeground: "#fff",
      destructive: "#c72121",
      border: "#ddd",
      inkBorder: "#ccc",
      resonanceGlow: "#fee",
    },
  }),
}));
vi.mock("@/typography", () => ({
  typography: {
    display: "Display",
    title: "Title",
    body: "Body",
    emphasis: "Emphasis",
    strong: "Strong",
  },
}));

describe("OnboardingScreen", () => {
  beforeEach(() => {
    mocks.kvStore.clear();
    mocks.videoMounts = 0;
    mocks.videoProps = {};
    mocks.videoPlaying = false;
    mocks.saveUserProfile.mockClear();
    mocks.saveSnippetDraftFile.mockClear();
  });

  it("centers onboarding stages vertically and renders recorded snippet previews with textureView and retake remount", () => {
    mocks.kvStore.set(
      "antidote:onboarding:user-1",
      JSON.stringify({
        stage: "snippets",
        profileStep: 4,
        name: "Jana",
        birthDate: "1998-05-10",
        gender: "female",
        target: "male",
        weights: [],
        reflection: "",
      }),
    );

    render(<OnboardingScreen userId="user-1" />);
    expect(mocks.scrollContentStyle.flexGrow).toBe(1);
    expect(mocks.scrollContentStyle.justifyContent).toBe("center");

    expect(screen.getByText("Videá sa prehrávajú bez zvuku.")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Nahrať video 1 kamerou"));
    expect(screen.getByTestId("recorder-open")).toBeTruthy();

    act(() => {
      mocks.triggerCapture?.(0, "file:///tmp/rec1.mp4");
    });

    expect(screen.getByTestId("snippet-video")).toBeTruthy();
    expect(screen.getByText("Hotovo. Ďalšie videá sú voliteľné.")).toBeTruthy();
    expect(mocks.videoProps.surfaceType).toBe("textureView");
    expect(mocks.videoPlaying).toBe(true);
    expect(mocks.videoMounts).toBe(1);

    // Retaking writes to the same snippet_0.mp4 path and must still remount the preview player.
    act(() => {
      mocks.triggerCapture?.(0, "file:///tmp/rec2.mp4");
    });
    expect(mocks.videoMounts).toBe(2);

    // Swiping/stepping to the second video moment slot shows slot 2 empty state.
    fireEvent.click(screen.getAllByLabelText("Nasledujúci moment")[0]!);
    expect(screen.getByText("Video 2 z 4")).toBeTruthy();
  });

  it("shows the video phase upfront and lets a user continue right after one video", async () => {
    const firstView = render(<OnboardingScreen userId="user-1" />);
    expect(screen.getByText("Profil")).toBeTruthy();
    expect(screen.getByText("Video a hlas")).toBeTruthy();
    expect(screen.getByText("Otázky")).toBeTruthy();
    firstView.unmount();

    mocks.kvStore.set(
      "antidote:onboarding:user-1",
      JSON.stringify({
        stage: "snippets",
        profileStep: 4,
        name: "Jana",
        birthDate: "1998-05-10",
        gender: "female",
        target: "male",
        weights: [],
        reflection: "",
      }),
    );

    render(<OnboardingScreen userId="user-1" />);
    fireEvent.click(screen.getByLabelText("Nahrať video 1 kamerou"));
    act(() => {
      mocks.triggerCapture?.(0, "file:///tmp/rec1.mp4");
    });

    fireEvent.click(screen.getByLabelText("Pokračovať"));
    await screen.findByText("Tvoj hlas a hudba");
  });

  it("runs PressureTest after PriorityBankroll and saves attachment results on completion", async () => {
    mocks.kvStore.set(
      "antidote:onboarding:user-1",
      JSON.stringify({
        stage: "priorities",
        profileStep: 4,
        name: "Jana",
        birthDate: "1998-05-10",
        gender: "female",
        target: "male",
        weights: [1, 0.75, 1],
        reflection: "",
      }),
    );

    render(<OnboardingScreen userId="user-1" />);
    fireEvent.click(screen.getByText("ConfirmPriorities"));
    expect(screen.getByText("CompletePressure")).toBeTruthy();

    fireEvent.click(screen.getByText("CompletePressure"));
    fireEvent.click(screen.getByLabelText("Preskočiť"));

    await waitFor(() => expect(mocks.saveUserProfile).toHaveBeenCalledTimes(1));
    expect(mocks.saveUserProfile).toHaveBeenCalledWith(
      "user-1",
      expect.objectContaining({
        attachmentStyle: "Secure",
        avgResponseTime: 2.1,
        hesitated: false,
        completedPressureScenarios: ["scenario_01_ghosting"],
      }),
    );
  });
});
