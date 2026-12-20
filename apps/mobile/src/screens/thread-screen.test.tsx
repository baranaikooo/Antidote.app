import type { ChatMessage } from "@antidote/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalVoiceDraft } from "@/lib/storage";
import type { ThreadMessage } from "@/lib/supabase";
import { ThreadScreen } from "./thread-screen";

const mocks = vi.hoisted(() => ({
  haptic: vi.fn(),
  rpc: vi.fn(),
  storage: new Map<string, string>(),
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
  messages: [] as ThreadMessage[],
  voiceDraft: null as LocalVoiceDraft | null,
  keyboardVisible: true,
  onKeyboardWillShow: undefined as (() => void) | undefined,
  restoreKeyboardFocus: vi.fn(),
  saveChatMessage: vi.fn(),
  pickImage: vi.fn(),
  sendChatImageFile: vi.fn(),
  signChatImage: vi.fn(),
  uploadVoiceMessageFile: vi.fn(),
  createUuid: vi.fn(),
  setConversationChoice: vi.fn(),
  fetchSharedProfileVideos: vi.fn(),
  readConversationStatus: vi.fn(),
  readSharedQuestion: vi.fn(),
  partnerActivity: null as "typing" | "recording" | null,
  scrollToEnd: vi.fn(),
  scrollToOffset: vi.fn(),
  messagesEnabled: vi.fn(),
  loadOlder: vi.fn(),
  olderCursor: null as { id: string; createdAt: string } | null,
  olderFailed: false,
}));

vi.mock("@shopify/flash-list", () => ({
  FlashList: React.forwardRef(function MockFlashList(
    {
      data,
      ListHeaderComponent,
      ListEmptyComponent,
      ListFooterComponent,
      inverted,
      maintainVisibleContentPosition,
      onEndReached,
      onScrollBeginDrag,
      onStartReached,
      renderItem,
      style,
    }: {
      data: unknown[];
      ListHeaderComponent?: React.ReactNode;
      ListEmptyComponent?: React.ReactNode;
      ListFooterComponent?: React.ReactNode;
      inverted?: boolean;
      maintainVisibleContentPosition?: { disabled?: boolean; autoscrollToTopThreshold?: number };
      onEndReached?: () => void;
      onScrollBeginDrag?: () => void;
      onStartReached?: () => void;
      renderItem: (info: { item: unknown; index: number; target: string }) => React.ReactNode;
      style?: React.CSSProperties;
    },
    ref,
  ) {
    React.useImperativeHandle(ref, () => ({
      scrollToEnd: mocks.scrollToEnd,
      scrollToOffset: mocks.scrollToOffset,
    }));
    return (
      <div
        data-testid="flash-list"
        data-inverted={Boolean(inverted)}
        data-anchor-disabled={maintainVisibleContentPosition?.disabled}
        data-native-autoscroll={maintainVisibleContentPosition?.autoscrollToTopThreshold}
        style={style}
        onPointerDown={onScrollBeginDrag}
        onScroll={inverted ? onEndReached : onStartReached}
      >
        {ListHeaderComponent}
        {data.length === 0
          ? ListEmptyComponent
          : data.map((item, idx) => (
              <React.Fragment key={idx}>{renderItem({ item, index: idx, target: "Cell" })}</React.Fragment>
            ))}
        {ListFooterComponent}
      </div>
    );
  }),
}));

vi.mock("expo-image", () => ({ Image: () => null }));
vi.mock("expo-image-picker", () => ({
  launchImageLibraryAsync: mocks.pickImage,
  UIImagePickerPreferredAssetRepresentationMode: { Compatible: "compatible" },
}));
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
    Compass: Icon,
    Eye: Icon,
    EyeOff: Icon,
    Flag: Icon,
    MessageCircleOff: Icon,
    Image: Icon,
    ImageIcon: Icon,
    MapPin: Icon,
    Maximize2: Icon,
    MessageCircle: Icon,
    MessageSquareText: Icon,
    Mic: Icon,
    MoreVertical: Icon,
    Pause: Icon,
    RotateCw: Icon,
    Reply: Icon,
    Send: Icon,
    Share2: Icon,
    ShieldCheck: Icon,
    X: Icon,
  };
});
vi.mock("react-native", () => ({
  Platform: { OS: "android" },
  ActivityIndicator: () => <div data-testid="loading" />,
  AppState: { currentState: "active", addEventListener: () => ({ remove: vi.fn() }) },
  BackHandler: { addEventListener: () => ({ remove: vi.fn() }) },
  Modal: ({ children, visible }: { children?: React.ReactNode; visible?: boolean }) =>
    visible ? <div data-testid="modal">{children}</div> : null,
  Pressable: ({
    children,
    onPress,
    onLongPress,
    disabled,
    accessibilityLabel,
  }: {
    children?: React.ReactNode;
    onPress?: () => void;
    onLongPress?: () => void;
    disabled?: boolean;
    accessibilityLabel?: string;
  }) => (
    <button
      aria-label={accessibilityLabel}
      disabled={disabled}
      onClick={onPress}
      onContextMenu={(e) => {
        if (onLongPress) {
          e.preventDefault();
          onLongPress();
        }
      }}
    >
      {children}
    </button>
  ),
  ScrollView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Share: { share: vi.fn().mockResolvedValue({ action: "sharedAction" }) },
  StyleSheet: { absoluteFill: {} },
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
    ref: React.ForwardedRef<HTMLInputElement>,
  ) {
    return (
      <input
        ref={ref}
        aria-label={accessibilityLabel}
        placeholder={placeholder}
        value={value ?? ""}
        onChange={(e) => onChangeText?.(e.target.value)}
      />
    );
  }),
  View: React.forwardRef(function MockView(
    { children }: { children?: React.ReactNode },
    _ref,
  ) {
    return <div>{children}</div>;
  }),
  useWindowDimensions: () => ({ width: 390, height: 844 }),
}));
vi.mock("react-native-keyboard-controller", () => ({
  KeyboardController: {
    dismiss: vi.fn(),
    isVisible: () => mocks.keyboardVisible,
    setFocusTo: mocks.restoreKeyboardFocus,
  },
  KeyboardEvents: {
    addListener: (_event: string, listener: () => void) => {
      mocks.onKeyboardWillShow = listener;
      return {
        remove: () => {
          mocks.onKeyboardWillShow = undefined;
        },
      };
    },
  },
  KeyboardAvoidingView: ({ children, style }: { children?: React.ReactNode; style: React.CSSProperties }) => (
    <div data-testid="sheet" style={style}>{children}</div>
  ),
  KeyboardChatScrollView: React.forwardRef(function MockChatScroll(
    { children }: { children?: React.ReactNode },
    _ref,
  ) {
    return <div>{children}</div>;
  }),
  KeyboardGestureArea: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  KeyboardStickyView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-native-gesture-handler", () => ({
  GestureHandlerRootView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-native-worklets", () => ({
  scheduleOnRN: (callback: () => void) => callback(),
}));
vi.mock("react-native-reanimated", () => {
  const makeBuilder = () => {
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    builder.duration = chain;
    builder.easing = chain;
    builder.springify = chain;
    builder.damping = chain;
    builder.stiffness = chain;
    builder.mass = chain;
    builder.reduceMotion = () => ({});
    return builder;
  };
  return {
    default: {
      Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
      View: ({ children, style }: {
        children?: React.ReactNode;
        style?: [{ width?: string }, object];
      }) => <div data-row-width={Array.isArray(style) ? style[0]?.width : undefined}>{children}</div>,
    },
    cancelAnimation: vi.fn(),
    Easing: { bezier: () => () => 0 },
    FadeIn: makeBuilder(),
    FadeInDown: makeBuilder(),
    FadeOut: makeBuilder(),
    FadeOutDown: makeBuilder(),
    LinearTransition: makeBuilder(),
    ReduceMotion: { System: "system" },
    ZoomIn: makeBuilder(),
    ZoomOut: makeBuilder(),
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => false,
    useSharedValue: (initial: number) => ({ value: initial, get: () => initial, set: vi.fn() }),
    withDelay: (_d: number, v: number) => v,
    withRepeat: (v: number) => v,
    withSequence: (...args: number[]) => args[0] ?? 0,
    withSpring: (v: number) => v,
    withTiming: (v: number, _config?: unknown, complete?: (finished: boolean) => void) => { complete?.(true); return v; },
  };
});
vi.mock("react-native-svg", () => ({
  G: () => null,
  Circle: () => null,
  Path: () => null,
  default: () => null,
  Defs: () => null,
  LinearGradient: () => null,
  Rect: () => null,
  Stop: () => null,
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("@antidote/shared", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@antidote/shared")>();
  const gifs = [{ label: "Ukážkový GIF", url: "https://cdn.example/a.gif", previewUrl: "https://cdn.example/preview.gif" }];
  return {
    ...actual,
    FEATURED_GIFS: gifs,
    MESSAGE_REACTION_EMOJIS: ["❤️"],
    PRIORITY_CATEGORIES: [{ id: "rodina", label: "Rodina" }],
    REPORT_REASONS: { spam: "Spam" },
    getReportReasons: () => ({ spam: "Spam" }),
    getFeaturedGifs: () => gifs,
    isKlipyGif: () => false,
    matchFeaturedGifs: () => [],
    visibleProfileReflection: (raw?: string | null) => raw?.trim() || null,
  };
});
vi.mock("@antidote/shared/match-intro", () => ({
  introductionFor: () => null,
}));
vi.mock("@/components/image-lightbox", () => ({
  ImageLightbox: ({ source }: { source: { uri: string } | null }) =>
    source ? <div data-testid="image-lightbox">{source.uri}</div> : null,
}));
vi.mock("@/components/video-avatar", () => ({
  VideoAvatar: ({
    videoUrl,
    name,
    onPress,
  }: {
    videoUrl?: string | null;
    name: string;
    onPress?: () => void;
  }) => (
    <button data-testid="video-avatar" onClick={onPress}>
      {`${name}:${videoUrl ?? ""}`}
    </button>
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
  SheetModal: ({ children, visible, onClosed }: {
    children?: React.ReactNode;
    visible: boolean;
    onClosed?: () => void;
  }) => {
    React.useEffect(() => {
      if (!visible) onClosed?.();
    }, [visible, onClosed]);
    return visible ? <div>{children}</div> : null;
  },
}));
vi.mock("@/components/story-moments-card", () => ({
  StoryMomentsCard: ({ videos, name }: { videos: string[]; name?: string }) => (
    <div data-testid="story-moments">{`${name ?? ""}:${videos.length}`}</div>
  ),
}));
vi.mock("@/components/voice-recorder-box", () => ({
  VoiceRecorderBox: ({ onSubmit }: { onSubmit: (uri: string, duration: number) => void }) => (
    <div data-testid="voice-recorder">
      <button onClick={() => onSubmit("file:///voice.m4a", 5)}>Odoslať skúšobnú nahrávku</button>
    </div>
  ),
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
  ThreadVoiceWaveformPreview: () => null,
  ThreadHistoryVoice: ({ label, path }: { label: string; path?: string }) =>
    <div data-voice-path={path}>{label}</div>,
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
  readConversationStatus: () => mocks.readConversationStatus(),
  setConversationChoice: (...args: unknown[]) => mocks.setConversationChoice(...args),
}));
vi.mock("@/lib/haptics", () => ({ useHaptic: () => mocks.haptic }));
vi.mock("@/lib/shared-question", () => ({
  readSharedQuestion: () => mocks.readSharedQuestion(),
}));
vi.mock("@/lib/storage", () => ({
  deleteLocalVoiceDraft: vi.fn(),
  kv: {
    get: (key: string) => mocks.storage.get(key) ?? null,
    set: (key: string, value: string) => mocks.storage.set(key, value),
  },
  readLocalVoiceDraft: () => mocks.voiceDraft,
  saveLocalVoiceDraft: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({
  saveChatMessage: (...args: unknown[]) => mocks.saveChatMessage(...args),
  sendChatImageFile: mocks.sendChatImageFile,
  signChatImage: mocks.signChatImage,
  toggleMessageReaction: vi.fn(),
  uploadVoiceMessageFile: mocks.uploadVoiceMessageFile,
  supabase: {
    rpc: mocks.rpc,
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
  mergeThreadMessages: (a: ChatMessage[], b: ChatMessage[]) =>
    [...new Map([...a, ...b].map((message) => [message.id, message])).values()],
  useThreadMessages: (_matchId: string, _userId: string, enabled: boolean) => {
    mocks.messagesEnabled(enabled);
    return {
      messages: mocks.messages,
      loading: false,
      failed: false,
      olderCursor: mocks.olderCursor,
      loadingOlder: false,
      olderFailed: mocks.olderFailed,
      loadOlder: mocks.loadOlder,
      refresh: vi.fn(),
      refreshReactions: vi.fn(),
    };
  },
  useThreadPresence: () => ({ partnerActivity: mocks.partnerActivity, broadcastActivity: vi.fn() }),
}));
vi.mock("@/lib/uuid", () => ({ createUuid: () => mocks.createUuid() }));
vi.mock("@/typography", () => ({
  typography: {
    display: "Display",
    title: "Title",
    body: "Body",
    emphasis: "Emphasis",
    strong: "Strong",
  },
}));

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
    mocks.storage.clear();
    vi.clearAllMocks();
    mocks.rpc.mockResolvedValue({ data: false, error: null });
    mocks.messages = [];
    mocks.partnerActivity = null;
    mocks.olderCursor = null;
    mocks.olderFailed = false;
    mocks.voiceDraft = null;
    mocks.keyboardVisible = true;
    mocks.status = { status: "active", is_unlocked: false, consent_pending: false };
    mocks.readConversationStatus.mockImplementation(async () => ({ ...mocks.status }));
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
    mocks.readSharedQuestion.mockImplementation(async () => ({ ...mocks.question }));
    mocks.createUuid.mockReset();
    mocks.createUuid.mockReturnValue("uuid-1");
    mocks.saveChatMessage.mockImplementation(async (_match, _sender, _text, _gif, id) => ({
      id,
      created_at: new Date().toISOString(),
    }));
    mocks.setConversationChoice.mockResolvedValue({
      status: "active",
      is_unlocked: false,
      consent_pending: true,
    });
  });

  it("keeps suggestions and announcements behind the shared question", async () => {
    renderThread();
    await screen.findByText("Čakáš na odpoveď");
    fireEvent.click(screen.getByLabelText("Možnosti rozhovoru"));
    expect(screen.getByText("Ukončiť rozhovor")).toBeTruthy();
    expect(screen.getByTestId("sheet").style.maxHeight).toBe("55%");
    expect(screen.queryByLabelText("Konverzačný pomocník")).toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalledWith("guess_game", expect.anything());
    expect(screen.queryByLabelText("Pozastaviť objavovanie")).toBeNull();
  });

  it("offers a quiet game in the thread and sends an invitation only after confirmation", async () => {
    mocks.question.partner_voice_path = "user-2/match-1_b";
    mocks.rpc.mockImplementation(async (name: string, args: { p_action: string }) => ({
      data:
        name === "guess_game"
          ? {
              round: args.p_action === "invite" ? 1 : 0,
              phase: args.p_action === "invite" ? "sent" : "idle",
              suggest: args.p_action === "read",
            }
          : false,
      error: null,
    }));
    renderThread();
    fireEvent.click(await screen.findByText("Odhadni ma"));
    expect(mocks.rpc).not.toHaveBeenCalledWith(
      "guess_game",
      expect.objectContaining({ p_action: "invite" }),
    );
    fireEvent.click(screen.getByText("Poslať pozvánku"));
    await screen.findByText("Hra sa začne po prijatí pozvánky.");
    expect(mocks.saveChatMessage).not.toHaveBeenCalled();
  });

  it("plays at the recipient's pace, confirms six choices and reveals the other tips", async () => {
    mocks.question.partner_voice_path = "user-2/match-1_b";
    mocks.rpc.mockImplementation(async (name: string, args: { p_action: string }) => ({
      data:
        name === "guess_game"
          ? {
              round: 1,
              tier: 0,
              suggest: false,
              ...(args.p_action === "submit"
                ? { phase: "done", own: "011010", other: "010011" }
                : { phase: args.p_action === "accept" ? "play" : "invited" }),
            }
          : false,
      error: null,
    }));
    renderThread();
    fireEvent.click(await screen.findByText("Pozvánka do hry"));
    fireEvent.click(screen.getByText("Prijať pozvánku"));
    await screen.findByText("Na hory");
    mocks.haptic.mockClear();
    for (const label of ["Na hory", "Do mesta", "Zmrzlinu", "Hranolky", "Navigáciu", "Hudbu"]) {
      fireEvent.click(screen.getByText(label));
    }
    expect(mocks.haptic).toHaveBeenCalledTimes(6);
    expect(mocks.haptic.mock.calls.every(([kind]) => kind === "tick")).toBe(true);
    expect(mocks.rpc).not.toHaveBeenCalledWith(
      "guess_game",
      expect.objectContaining({ p_action: "submit" }),
    );
    fireEvent.click(screen.getByText("Odoslať odpovede"));
    await screen.findByText("Späť do rozhovoru");
    expect(mocks.rpc).toHaveBeenCalledWith("guess_game", {
      p_action: "submit",
      p_match_id: "match-1",
      p_round: 1,
      p_picks: "011010",
    });
    expect(mocks.haptic).toHaveBeenCalledWith("success");
  });

  it("appends an editable question without sending anything", async () => {
    mocks.question.partner_voice_path = "user-2/match-1_b";
    renderThread();
    const input = await screen.findByLabelText("Správa");
    fireEvent.change(input, { target: { value: "Ahoj!" } });
    fireEvent.click(screen.getByLabelText("Konverzačný pomocník"));
    expect(screen.getByText(/Vyber tému a pridaj otázku/)).toBeTruthy();
    fireEvent.click(screen.getByText("Na rozbeh"));
    fireEvent.click(screen.getByText("Čo ti dnes nečakane zlepšilo náladu?"));
    expect(screen.getByDisplayValue("Ahoj! Čo ti dnes nečakane zlepšilo náladu?")).toBeTruthy();
    expect(mocks.saveChatMessage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("Konverzačný pomocník"));
    expect(screen.queryByText(/Vyber tému a pridaj otázku/)).toBeNull();
  });

  it("only requests an announced pause after confirmation in this conversation", async () => {
    mocks.question.partner_voice_path = "user-2/match-1_b";
    renderThread();
    await screen.findByLabelText("Správa");
    fireEvent.click(screen.getByLabelText("Možnosti rozhovoru"));
    expect(screen.getByText("Ukončiť rozhovor")).toBeTruthy();
    expect(screen.queryByText("Konverzačný pomocník")).toBeNull();
    expect(screen.queryByText("Pozastaviť objavovanie")).toBeNull();
    fireEvent.click(screen.getByLabelText("Zavrieť"));
    fireEvent.click(screen.getByLabelText("Pozastaviť objavovanie"));
    expect(await screen.findByText(/Skryješ svoj profil z odporúčaní/)).toBeTruthy();
    expect(mocks.rpc).not.toHaveBeenCalledWith("set_discovery_pause", expect.anything());
    fireEvent.click(screen.getByLabelText("Zavrieť"));
    fireEvent.click(screen.getByLabelText("Pozastaviť objavovanie"));
    expect(await screen.findByText(/Pozastavujem objavovanie nových ľudí/)).toBeTruthy();
    expect(screen.getByText(/Aj po obnovení/)).toBeTruthy();
    expect(screen.queryByText(/Skryješ svoj profil z odporúčaní/)).toBeNull();
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    fireEvent.click(screen.getByText("Pozastaviť a oznámiť"));
    await waitFor(() =>
      expect(mocks.rpc).toHaveBeenCalledWith("set_discovery_pause", { p_match_id: "match-1" }),
    );
  });

  it("shows where to resume discovery when the pause shortcut is opened while already paused", async () => {
    mocks.question.partner_voice_path = "user-2/match-1_b";
    mocks.rpc.mockImplementation(async (name: string) => ({
      data: name === "discovery_paused", error: null,
    }));
    renderThread();
    fireEvent.click(await screen.findByLabelText("Pozastaviť objavovanie"));
    expect(await screen.findByText("Objavovanie obnovíš v Spojeniach.")).toBeTruthy();
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("mutual_discovery_pause", { p_match_id: "match-1" }));
    expect(screen.queryByText("Obaja ste pozastavili objavovanie.")).toBeNull();
    expect(screen.queryByText("Pozastaviť a oznámiť")).toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalledWith("set_discovery_pause", expect.anything());
  });

  it("shows a mutual pause only when confirmed for this conversation", async () => {
    mocks.question.partner_voice_path = "user-2/match-1_b";
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    renderThread();
    expect(await screen.findByText("Obaja ste pozastavili objavovanie.")).toBeTruthy();
    expect(mocks.rpc).toHaveBeenCalledWith("mutual_discovery_pause", { p_match_id: "match-1" });
  });

  it("reserves the waveform width for both directions, including old audio with unknown duration", async () => {
    mocks.messages = [
      { id: "received", from: "them", text: "", ts: 1, voicePath: "legacy.m4a",
        media: { kind: "audio", url: "", duration: 0 } },
      { id: "sent", from: "me", text: "", ts: 2, voicePath: "sent.m4a",
        media: { kind: "audio", url: "", duration: 18 } },
    ];
    renderThread();
    const received = await screen.findByText("Hlasová správa");
    const sent = await screen.findByText("Tvoja hlasovka");
    expect(received.getAttribute("data-voice-path")).toBe("legacy.m4a");
    expect(received.closest("[data-row-width]")?.getAttribute("data-row-width")).toBe("82%");
    expect(sent.closest("[data-row-width]")?.getAttribute("data-row-width")).toBe("82%");
  });

  it("starts fetching history before status resolves and keeps closed threads hidden", async () => {
    mocks.messages = [{ id: "incoming-1", from: "them", text: "Staršia správa", ts: 1 }];
    let resolveStatus!: (status: typeof mocks.status) => void;
    mocks.readConversationStatus.mockImplementationOnce(
      () => new Promise((resolve) => { resolveStatus = resolve; }),
    );
    renderThread();

    expect(mocks.messagesEnabled).toHaveBeenLastCalledWith(true);
    expect(screen.queryByText("Staršia správa")).toBeNull();
    await act(async () => resolveStatus({ ...mocks.status, status: "deleted" }));
    await screen.findByText("Rozhovor je ukončený.");
    expect(mocks.messagesEnabled).toHaveBeenLastCalledWith(false);
    expect(screen.queryByText("Staršia správa")).toBeNull();
  });

  it("loads older messages at the top and leaves failed loads to manual retry", async () => {
    mocks.messages = [{ id: "incoming-1", from: "them", text: "Staršia správa", ts: 1 }];
    mocks.olderCursor = { id: "incoming-1", createdAt: "2026-12-10T00:00:00Z" };
    const view = renderThread();
    const list = await screen.findByTestId("flash-list");
    fireEvent.scroll(list);
    expect(mocks.loadOlder).not.toHaveBeenCalled();
    fireEvent.pointerDown(list);
    fireEvent.scroll(list);
    expect(mocks.loadOlder).toHaveBeenCalledTimes(1);

    mocks.olderCursor = { id: "older-2", createdAt: "2026-12-09T00:00:00Z" };
    view.rerender(
      <QueryClientProvider client={view.client}>
        <ThreadScreen />
      </QueryClientProvider>,
    );
    fireEvent.scroll(list);
    expect(mocks.loadOlder).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(list);
    fireEvent.scroll(list);
    expect(mocks.loadOlder).toHaveBeenCalledTimes(2);

    mocks.olderFailed = true;
    view.rerender(
      <QueryClientProvider client={view.client}>
        <ThreadScreen />
      </QueryClientProvider>,
    );
    fireEvent.scroll(list);
    expect(mocks.loadOlder).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByText("Skúsiť znova"));
    expect(mocks.loadOlder).toHaveBeenCalledTimes(3);
    expect(mocks.scrollToOffset).not.toHaveBeenCalled();
  });

  it("keeps the chat height stable while scrolling past the inline video control", async () => {
    mocks.status = { ...mocks.status, is_unlocked: true };
    mocks.messages = [{ id: "incoming-1", from: "them", text: "Staršia správa", ts: 1 }];
    renderThread();

    await screen.findByText("Zobraziť videá");
    expect(screen.queryByTestId("story-moments")).toBeNull();
    const list = screen.getByTestId("flash-list");
    fireEvent.pointerDown(list);
    fireEvent.scroll(list);
    expect(screen.queryByTestId("story-moments")).toBeNull();
    fireEvent.click(screen.getByText("Zobraziť videá"));
    expect(screen.getByTestId("story-moments").textContent).toBe("Jana:1");
  });

  it("waits for the initial question before laying out history with the newest message first", async () => {
    mocks.messages = [
      { id: "older", from: "them", text: "Staršia správa", ts: 1 },
      { id: "newer", from: "them", text: "Novšia správa", ts: 2 },
    ];
    let resolveQuestion!: (question: typeof mocks.question) => void;
    mocks.readSharedQuestion.mockImplementationOnce(
      () => new Promise((resolve) => { resolveQuestion = resolve; }),
    );
    const { client } = renderThread();
    await waitFor(() => {
      expect(client.getQueryState(["thread-status", "match-1", "user-1"])?.status).toBe("success");
    });
    expect(screen.queryByTestId("flash-list")).toBeNull();

    await act(async () => resolveQuestion({ ...mocks.question, partner_voice_path: "user-2/match-1_b" }));
    const list = await screen.findByTestId("flash-list");
    expect(list.getAttribute("data-inverted")).toBe("true");
    expect(list.getAttribute("data-anchor-disabled")).toBe("true");
    expect(list.hasAttribute("data-native-autoscroll")).toBe(false);
    expect(list.style.marginBottom).toBe("74px");
    expect(list.textContent!.indexOf("Novšia správa")).toBeLessThan(
      list.textContent!.indexOf("Staršia správa"),
    );
  });

  it("does not scroll the chat when the partner starts typing", async () => {
    mocks.messages = [{ id: "incoming-1", from: "them", text: "Ahoj", ts: 1 }];
    const { client, rerender } = renderThread();
    await screen.findByTestId("flash-list");

    mocks.partnerActivity = "typing";
    rerender(<QueryClientProvider client={client}><ThreadScreen /></QueryClientProvider>);
    await screen.findByText("Píše…");
    await act(async () => new Promise(requestAnimationFrame));
    expect(mocks.scrollToEnd).not.toHaveBeenCalled();
    expect(mocks.scrollToOffset).not.toHaveBeenCalled();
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

    fireEvent.click(await screen.findByText("Zobraziť videá"));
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

  it("retries a failed message by its original ID without overwriting the new draft", async () => {
    mocks.question = { ...mocks.question, partner_voice_path: "user-2/match-1_b" };
    let rejectSave!: (error: Error) => void;
    mocks.saveChatMessage.mockImplementationOnce(
      () => new Promise((_resolve, reject) => { rejectSave = reject; }),
    );

    renderThread();

    const input = await screen.findByLabelText("Správa");
    fireEvent.change(input, { target: { value: "Skúška spojenia" } });
    fireEvent.click(screen.getByLabelText("Odoslať správu"));
    fireEvent.change(input, { target: { value: "Nová správa" } });
    rejectSave(new Error("network"));

    const retry = await screen.findByLabelText("Správu sa nepodarilo odoslať. Odoslať znova");
    expect(screen.getByText("Skúška spojenia")).toBeTruthy();
    expect((input as HTMLInputElement).value).toBe("Nová správa");
    fireEvent.click(retry);

    await waitFor(() => expect(mocks.saveChatMessage).toHaveBeenCalledTimes(2));
    expect(mocks.saveChatMessage.mock.calls[1]).toEqual(mocks.saveChatMessage.mock.calls[0]);
    expect(screen.getAllByText("Skúška spojenia")).toHaveLength(1);
    expect((input as HTMLInputElement).value).toBe("Nová správa");
  });

  it("opens the Badoo-style partner profile popup when tapping the partner video in chat", async () => {
    mocks.status = { status: "active", is_unlocked: true, consent_pending: false };
    mocks.question = { ...mocks.question, partner_voice_path: "user-2/match-1_b" };

    renderThread();

    const avatar = await screen.findByTestId("video-avatar");
    fireEvent.click(avatar);

    await waitFor(() => {
      expect(screen.getByText("Jana, 25")).toBeTruthy();
      expect(screen.getByText("Poloha")).toBeTruthy();
      expect(screen.getAllByText("BA").length).toBeGreaterThanOrEqual(2);
      expect(screen.getByLabelText("Napísať správu")).toBeTruthy();
    });

    fireEvent.click(screen.getByLabelText("Zavrieť profil"));
    expect(screen.queryByText("Jana, 25")).toBeNull();
  });

  it("opens the Instagram-style emoji & action overlay when long-pressing a message", async () => {
    mocks.question = { ...mocks.question, partner_voice_path: "user-2/match-1_b" };

    renderThread();

    const input = await screen.findByLabelText("Správa");
    fireEvent.change(input, { target: { value: "Podrž ma" } });
    fireEvent.click(screen.getByLabelText("Odoslať správu"));

    const bubbleText = await screen.findByText("Podrž ma");
    fireEvent.contextMenu(bubbleText.closest("button")!);

    await waitFor(() => {
      expect(screen.getByLabelText("Reagovať ❤️")).toBeTruthy();
      expect(screen.getByLabelText("Odpovedať na správu")).toBeTruthy();
      expect(screen.getByLabelText("Zdieľať text správy")).toBeTruthy();
    });

    fireEvent.click(screen.getByLabelText("Odpovedať na správu"));

    expect(screen.queryByLabelText("Reagovať ❤️")).toBeNull();
    expect(screen.getByText("Odpovedáš na správu")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(input));
  });

  it("shows a picked photo while the upload is pending and removes a failed upload", async () => {
    mocks.messages = [{ id: "incoming-1", from: "them", text: "Ahoj", ts: 1 }];
    mocks.pickImage.mockResolvedValueOnce({ canceled: false, assets: [{ uri: "file:///photo.jpg" }] });
    mocks.createUuid.mockReturnValueOnce("pending-photo");
    let failUpload!: (error: Error) => void;
    mocks.sendChatImageFile.mockImplementationOnce(() => new Promise((_resolve, reject) => {
      failUpload = reject;
    }));
    renderThread();

    fireEvent.click(await screen.findByLabelText("Poslať fotku"));
    fireEvent.click(await screen.findByLabelText("Fotka sa odosiela"));
    expect(screen.getByTestId("image-lightbox").textContent).toBe("file:///photo.jpg");
    expect(mocks.signChatImage).not.toHaveBeenCalled();

    await act(async () => failUpload(new Error("Fotku sa nepodarilo odoslať.")));
    expect(screen.queryByLabelText("Fotka sa odosiela")).toBeNull();
    expect(screen.queryByTestId("image-lightbox")).toBeNull();
    expect(await screen.findByText("Fotku sa nepodarilo odoslať.")).toBeTruthy();
  });

  it.each(["GIF", "voice"] as const)("sends a %s as a reply and clears the quote", async (media) => {
    mocks.messages = [{ id: "incoming-1", from: "them", text: "Ahoj", ts: 1 }];
    mocks.uploadVoiceMessageFile.mockResolvedValueOnce({});
    renderThread();

    fireEvent.contextMenu((await screen.findByText("Ahoj")).closest("button")!);
    fireEvent.click(screen.getByLabelText("Odpovedať na správu"));
    expect(await screen.findByText("Odpovedáš na správu")).toBeTruthy();

    if (media === "GIF") {
      fireEvent.click(screen.getByLabelText("GIFy"));
      fireEvent.click(screen.getByLabelText("Odoslať GIF – Ukážkový GIF"));
      expect(mocks.saveChatMessage).toHaveBeenCalledWith(
        "match-1", "user-1", "", "https://cdn.example/a.gif", "uuid-1", "Ahoj", "incoming-1",
      );
    } else {
      fireEvent.click(screen.getByLabelText("Nahrať hlasovú správu"));
      fireEvent.click(await screen.findByText("Odoslať skúšobnú nahrávku"));
      expect(mocks.uploadVoiceMessageFile).toHaveBeenCalledWith(
        "match-1", "user-1", "file:///voice.m4a", 5, "uuid-1", "incoming-1",
      );
    }

    await waitFor(() => expect(screen.queryByText("Odpovedáš na správu")).toBeNull());
  });

  it("renders other messages while a photo link loads and retries the failed photo", async () => {
    const imagePath = "user-2/match-1_photo.jpg";
    const signedUrl = "https://cdn.example/photo.jpg?token=signed";
    mocks.messages = [
      { id: "incoming-1", from: "them", text: "Ahoj", ts: 1 },
      { id: "photo", from: "them", text: "", ts: 2, imagePath, media: { kind: "image", url: "" } },
    ];
    let failSigning!: (error: Error) => void;
    mocks.signChatImage
      .mockImplementationOnce(() => new Promise((_resolve, reject) => { failSigning = reject; }))
      .mockResolvedValueOnce(signedUrl);
    renderThread();

    expect(await screen.findByText("Ahoj")).toBeTruthy();
    expect(screen.getByLabelText("Fotka sa načítava")).toBeTruthy();
    expect(mocks.signChatImage).toHaveBeenCalledWith(imagePath);
    await act(async () => failSigning(new Error("network")));
    fireEvent.click(await screen.findByLabelText("Znova načítať fotku"));
    fireEvent.click(await screen.findByLabelText("Zväčšiť fotku"));
    expect(screen.getByTestId("image-lightbox").textContent).toBe(signedUrl);
  });

  it("keeps failed sends independently retryable while composing a reply", async () => {
    mocks.messages = [{ id: "incoming-1", from: "them", text: "Ahoj", ts: 1 }];
    mocks.createUuid.mockReturnValueOnce("failed-1").mockReturnValueOnce("failed-2");
    mocks.saveChatMessage.mockRejectedValueOnce(new Error("network"))
      .mockRejectedValueOnce(new Error("network"));
    renderThread();

    const input = await screen.findByLabelText("Správa");
    for (const text of ["Prvá správa", "Druhá správa"]) {
      fireEvent.change(input, { target: { value: text } });
      fireEvent.click(screen.getByLabelText("Odoslať správu"));
    }
    await waitFor(() => expect(screen.getAllByText("Neodoslané · Skúsiť znova")).toHaveLength(2));
    fireEvent.change(input, { target: { value: "Rozpísaná správa" } });

    fireEvent.contextMenu(screen.getByText("Ahoj").closest("button")!);
    fireEvent.click(screen.getByLabelText("Odpovedať na správu"));

    expect(screen.getByText("Odpovedáš na správu")).toBeTruthy();
    expect(screen.getAllByText("Neodoslané · Skúsiť znova")).toHaveLength(2);
    expect((input as HTMLInputElement).value).toBe("Rozpísaná správa");
  });

  it("reopens a dismissed keyboard when replying with the composer still focused", async () => {
    mocks.messages = [{ id: "incoming-1", from: "them", text: "Ahoj", ts: 1 }];
    renderThread();

    const input = await screen.findByLabelText("Správa");
    input.focus();
    Object.assign(input, { isFocused: () => document.activeElement === input });
    mocks.keyboardVisible = false;

    fireEvent.contextMenu(screen.getByText("Ahoj").closest("button")!);
    fireEvent.click(screen.getByLabelText("Odpovedať na správu"));

    await waitFor(() => expect(mocks.restoreKeyboardFocus).toHaveBeenCalledWith("current"));
    expect(document.activeElement).toBe(input);
    expect(screen.queryByText("Odpovedáš na správu")).toBeNull();
    act(() => mocks.onKeyboardWillShow?.());
    expect(screen.getByText("Odpovedáš na správu")).toBeTruthy();
  });

  it("focuses the text reply while keeping an open voice draft", async () => {
    mocks.messages = [{ id: "incoming-1", from: "them", text: "Ahoj", ts: 1 }];
    mocks.voiceDraft = {
      userId: "user-1",
      matchId: "match-1",
      kind: "message",
      id: "voice-draft",
      uri: "file:///voice.m4a",
      duration: 3,
      updatedAt: 1,
    };
    renderThread();

    await screen.findByTestId("voice-recorder");
    fireEvent.contextMenu(screen.getByText("Ahoj").closest("button")!);
    fireEvent.click(screen.getByLabelText("Odpovedať na správu"));

    const input = await screen.findByLabelText("Správa");
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(screen.getByTestId("voice-recorder")).toBeTruthy();
  });

  it("shows a reply even when focusing does not open a software keyboard", async () => {
    mocks.messages = [{ id: "incoming-1", from: "them", text: "Ahoj", ts: 1 }];
    mocks.keyboardVisible = false;
    renderThread();

    const input = await screen.findByLabelText("Správa");
    Object.assign(input, { isFocused: () => document.activeElement === input });
    fireEvent.contextMenu(screen.getByText("Ahoj").closest("button")!);
    fireEvent.click(screen.getByLabelText("Odpovedať na správu"));

    expect(document.activeElement).toBe(input);
    expect(await screen.findByText("Odpovedáš na správu")).toBeTruthy();
  });
});
