import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ThreadScreen } from "./thread-screen";

const mocks = vi.hoisted(() => ({
  status: {
    status: "active" as "active" | "deleted",
    is_unlocked: false,
    consent_pending: false,
  },
  question: {
    question: "Čo ťa dnes potešilo?",
    own_answer: null as string | null,
    partner_answer: null as string | null,
    skipped: false,
    required: true,
    voice_required: true,
    own_voice_path: "user-1/match-1_a" as string | null,
    partner_voice_path: null as string | null,
  },
  videos: ["https://cdn.example/video-1.mp4"],
  saveChatMessage: vi.fn(),
  setConversationChoice: vi.fn(),
  fetchSharedProfileVideos: vi.fn(),
}));

vi.mock("@shopify/flash-list", () => ({
  FlashList: React.forwardRef(function MockFlashList(
    {
      data,
      ListHeaderComponent,
      ListEmptyComponent,
      ListFooterComponent,
      renderItem,
    }: {
      data: unknown[];
      ListHeaderComponent?: React.ReactNode;
      ListEmptyComponent?: React.ReactNode;
      ListFooterComponent?: React.ReactNode;
      renderItem: (info: { item: unknown; target: string }) => React.ReactNode;
    },
    _ref,
  ) {
    return (
      <div data-testid="flash-list">
        {ListHeaderComponent}
        {data.length === 0
          ? ListEmptyComponent
          : data.map((item, idx) => (
              <React.Fragment key={idx}>{renderItem({ item, target: "Cell" })}</React.Fragment>
            ))}
        {ListFooterComponent}
      </div>
    );
  }),
}));

vi.mock("expo-image", () => ({ Image: () => null }));
vi.mock("expo-image-picker", () => ({ launchImageLibraryAsync: vi.fn() }));
vi.mock("expo-router", () => ({
  useIsFocused: () => true,
  useLocalSearchParams: () => ({ id: "match-1" }),
  useRouter: () => ({ canGoBack: () => false, back: vi.fn(), replace: vi.fn() }),
}));
vi.mock("lucide-react-native", () => {
  const Icon = () => null;
  return {
    ArrowDown: Icon,
    ArrowLeft: Icon,
    Camera: Icon,
    Eye: Icon,
    Image: Icon,
    Mic: Icon,
    MoreVertical: Icon,
    Reply: Icon,
    Send: Icon,
    ShieldCheck: Icon,
    X: Icon,
  };
});
vi.mock("react-native", () => ({
  ActivityIndicator: () => <div data-testid="loading" />,
  AppState: { currentState: "active", addEventListener: () => ({ remove: vi.fn() }) },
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
  ScrollView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  TextInput: React.forwardRef(function MockInput(
    {
      value,
      onChangeText,
      placeholder,
      accessibilityLabel,
    }: {
      value?: string;
      onChangeText?: (v: string) => void;
      placeholder?: string;
      accessibilityLabel?: string;
    },
    _ref,
  ) {
    return (
      <input
        aria-label={accessibilityLabel}
        placeholder={placeholder}
        value={value ?? ""}
        onChange={(e) => onChangeText?.(e.target.value)}
      />
    );
  }),
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-native-keyboard-controller", () => ({
  KeyboardAvoidingView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  KeyboardChatScrollView: React.forwardRef(function MockChatScroll(
    { children }: { children?: React.ReactNode },
    _ref,
  ) {
    return <div>{children}</div>;
  }),
  KeyboardGestureArea: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  KeyboardStickyView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-native-reanimated", () => {
  const animBuilder = () => ({ duration: () => ({ reduceMotion: () => ({}) }) });
  return {
    default: {
      View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    },
    FadeIn: animBuilder(),
    FadeOut: animBuilder(),
    LinearTransition: animBuilder(),
    ReduceMotion: { System: "system" },
    ZoomIn: animBuilder(),
    ZoomOut: animBuilder(),
    useSharedValue: (initial: number) => ({ value: initial }),
  };
});
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("@antidote/shared", () => ({
  FEATURED_GIFS: [],
  MESSAGE_REACTION_EMOJIS: ["❤️"],
  REPORT_REASONS: { spam: "Spam" },
  isKlipyGif: () => false,
  matchFeaturedGifs: () => [],
}));
vi.mock("@antidote/shared/match-intro", () => ({
  introductionFor: () => null,
}));
vi.mock("@/components/image-lightbox", () => ({
  ImageLightbox: ({ uri }: { uri: string | null }) =>
    uri ? <div data-testid="image-lightbox">{uri}</div> : null,
}));
vi.mock("@/components/video-avatar", () => ({
  VideoAvatar: ({ videoUrl, name }: { videoUrl?: string | null; name: string }) => (
    <div data-testid="video-avatar">{`${name}:${videoUrl ?? ""}`}</div>
  ),
}));
vi.mock("@/components/motion-pressable", () => ({
  MotionPressable: ({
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
}));
vi.mock("@/components/sheet-modal", () => ({
  SheetModal: ({ children, visible }: { children?: React.ReactNode; visible: boolean }) =>
    visible ? <div>{children}</div> : null,
}));
vi.mock("@/components/story-moments-card", () => ({
  StoryMomentsCard: ({ videos, name }: { videos: string[]; name?: string }) => (
    <div data-testid="story-moments">{`${name ?? ""}:${videos.length}`}</div>
  ),
}));
vi.mock("@/components/voice-recorder-box", () => ({
  VoiceRecorderBox: () => <div data-testid="voice-recorder" />,
}));
vi.mock("@/components/thread-shared-question", () => ({
  ThreadAction: ({
    label,
    onPress,
    disabled,
  }: {
    label: string;
    onPress: () => void;
    disabled?: boolean;
  }) => (
    <button disabled={disabled} onClick={onPress}>
      {label}
    </button>
  ),
  ThreadSharedQuestion: ({
    question,
    name,
  }: {
    question: typeof mocks.question;
    name: string;
  }) => (
    <div data-testid="shared-question">
      <span>{question.question}</span>
      <span>{question.partner_voice_path ? `Odpoveď: ${name}` : "Čakáš na odpoveď"}</span>
    </div>
  ),
}));
vi.mock("@/components/thread-voice-player", () => ({
  ThreadVoicePlayer: ({ label }: { label: string }) => <div>{label}</div>,
}));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ user: { id: "user-1" }, profile: { topPriority: "rodina" } }),
}));
vi.mock("@/lib/conversation-inbox", () => ({
  hasConversationPilotResponse: () => Promise.resolve(true),
  markConversationRead: vi.fn(),
  submitConversationPilotResponse: vi.fn(),
}));
vi.mock("@/lib/conversations", () => ({
  fetchConversationPartners: () => Promise.resolve([{ id: "user-2", name: "Jana", age: 25, city: "BA" }]),
  fetchSharedProfileVideos: (...args: unknown[]) => mocks.fetchSharedProfileVideos(...args),
  readConversationStatus: () => Promise.resolve({ ...mocks.status }),
  setConversationChoice: (...args: unknown[]) => mocks.setConversationChoice(...args),
}));
vi.mock("@/lib/haptics", () => ({ useHaptic: () => vi.fn() }));
vi.mock("@/lib/shared-question", () => ({
  readSharedQuestion: () => Promise.resolve({ ...mocks.question }),
}));
vi.mock("@/lib/storage", () => ({
  deleteLocalVoiceDraft: vi.fn(),
  kv: { get: () => null, set: vi.fn() },
  readLocalVoiceDraft: () => null,
  saveLocalVoiceDraft: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({
  saveChatMessage: (...args: unknown[]) => mocks.saveChatMessage(...args),
  sendChatImageFile: vi.fn(),
  toggleMessageReaction: vi.fn(),
  uploadVoiceMessageFile: vi.fn(),
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          single: () => Promise.resolve({ data: { user_p: "user-1", user_q: "user-2" }, error: null }),
        }),
      }),
    }),
  },
}));
vi.mock("@/lib/theme-context", () => ({
  useAppTheme: () => ({
    palette: {
      background: "#fff",
      surface: "#fff",
      foreground: "#111",
      muted: "#eee",
      mutedForeground: "#666",
      secondary: "#eee",
      accent: "#b83436",
      accentInk: "#b83436",
      accentForeground: "#fff",
      destructive: "#c72121",
      border: "#ddd",
      inkBorder: "#ccc",
      glassBg: "#fff",
      glassBgStrong: "#fff",
      glassBorder: "#ddd",
      resonanceGlow: "#fee",
    },
  }),
}));
vi.mock("@/lib/thread-messages", () => ({
  mergeThreadMessages: (a: unknown[], b: unknown[]) => [...a, ...b],
  useThreadMessages: () => ({
    messages: [],
    loading: false,
    failed: false,
    olderCursor: null,
    loadingOlder: false,
    olderFailed: false,
    loadOlder: vi.fn(),
    refresh: vi.fn(),
  }),
  useThreadPresence: () => ({ partnerActivity: null, broadcastActivity: vi.fn() }),
}));
vi.mock("@/lib/uuid", () => ({ createUuid: () => "uuid-1" }));

function renderThread() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <ThreadScreen />
    </QueryClientProvider>,
  );
  return { client, ...view };
}

describe("ThreadScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.status = { status: "active", is_unlocked: false, consent_pending: false };
    mocks.question = {
      question: "Čo ťa dnes potešilo?",
      own_answer: null,
      partner_answer: null,
      skipped: false,
      required: true,
      voice_required: true,
      own_voice_path: "user-1/match-1_a",
      partner_voice_path: null,
    };
    mocks.fetchSharedProfileVideos.mockResolvedValue(mocks.videos);
    mocks.saveChatMessage.mockResolvedValue({
      id: "saved-1",
      created_at: new Date().toISOString(),
    });
    mocks.setConversationChoice.mockResolvedValue({
      status: "active",
      is_unlocked: false,
      consent_pending: true,
    });
  });

  it("immediately shows the partner answer and video consent inline in the conversation", async () => {
    const { client } = renderThread();

    await waitFor(() => {
      expect(screen.getByText("Čakáš na odpoveď")).toBeTruthy();
    });

    mocks.question = { ...mocks.question, partner_voice_path: "user-2/match-1_b" };
    await client.invalidateQueries({ queryKey: ["shared-question", "match-1", "user-1"] });

    await waitFor(() => {
      expect(screen.getByTestId("flash-list")).toBeTruthy();
      expect(screen.getByText("Odpoveď: Jana")).toBeTruthy();
      expect(screen.getByText("Zdieľanie videí z profilu")).toBeTruthy();
      expect(screen.getByText("Súhlasím so zdieľaním videí")).toBeTruthy();
    });

    fireEvent.click(screen.getByText("Súhlasím so zdieľaním videí"));

    await waitFor(() => {
      expect(mocks.setConversationChoice).toHaveBeenCalledWith("match-1", "share");
      expect(screen.getByText("Súhlas uložený. Čakáme na rozhodnutie druhej osoby.")).toBeTruthy();
      expect(screen.getByText("Odvolať súhlas")).toBeTruthy();
    });

    mocks.status = { status: "active", is_unlocked: true, consent_pending: false };
    await client.invalidateQueries({ queryKey: ["thread-status", "match-1", "user-1"] });

    await waitFor(() => {
      expect(screen.getByTestId("story-moments").textContent).toBe("Jana:1");
      expect(screen.getByTestId("video-avatar").textContent).toBe(
        "Jana:https://cdn.example/video-1.mp4",
      );
    });
  });

  it("appends an optimistic message and clears input immediately before save resolves", async () => {
    mocks.question = { ...mocks.question, partner_voice_path: "user-2/match-1_b" };
    let resolveSave!: () => void;
    mocks.saveChatMessage.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSave = () => resolve({ id: "uuid-1", created_at: new Date().toISOString() });
        }),
    );

    renderThread();

    const input = await screen.findByLabelText("Správa");
    fireEvent.change(input, { target: { value: "Ahoj Jana" } });
    fireEvent.click(screen.getByLabelText("Odoslať správu"));

    await waitFor(() => {
      expect(screen.getByText("Ahoj Jana")).toBeTruthy();
      expect((screen.getByLabelText("Správa") as HTMLInputElement).value).toBe("");
    });
    expect(mocks.saveChatMessage).toHaveBeenCalledTimes(1);

    resolveSave();
    await waitFor(() => {
      expect(screen.getByText("Ahoj Jana")).toBeTruthy();
    });
  });

  it("rolls back optimistic message and restores draft when save fails", async () => {
    mocks.question = { ...mocks.question, partner_voice_path: "user-2/match-1_b" };
    mocks.saveChatMessage.mockRejectedValue(new Error("network"));

    renderThread();

    const input = await screen.findByLabelText("Správa");
    fireEvent.change(input, { target: { value: "Skúška spojenia" } });
    fireEvent.click(screen.getByLabelText("Odoslať správu"));

    await waitFor(() => {
      expect(screen.getByText("Správu sa nepodarilo odoslať. Skús to znova.")).toBeTruthy();
      expect((screen.getByLabelText("Správa") as HTMLInputElement).value).toBe("Skúška spojenia");
      expect(screen.queryByText("Skúška spojenia")).toBeNull();
    });
  });
});
