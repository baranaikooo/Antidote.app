import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { InboxConversation } from "@/lib/conversation-inbox";
import type { ConversationPartner } from "@/lib/conversations";
import { MessagesScreen } from "./messages-screen";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  push: vi.fn(),
  conversations: [] as InboxConversation[],
  partners: [] as ConversationPartner[],
}));

vi.mock("@shopify/flash-list", () => ({
  FlashList: ({
    data,
    renderItem,
  }: {
    data: InboxConversation[];
    renderItem: (info: { item: InboxConversation; index: number; target: string }) => React.ReactNode;
  }) => (
    <div>
      {data.map((item, index) => (
        <React.Fragment key={item.id}>{renderItem({ item, index, target: "Cell" })}</React.Fragment>
      ))}
    </div>
  ),
}));

vi.mock("expo-router", () => ({
  useFocusEffect: vi.fn(),
  useIsFocused: () => true,
  useRouter: () => ({ navigate: mocks.navigate, push: mocks.push }),
}));

vi.mock("lucide-react-native", () => {
  const Icon = () => null;
  return { ChevronRight: Icon, Clock: Icon, Mic: Icon };
});

vi.mock("react-native", () => ({
  ActivityIndicator: () => <div data-testid="loading" />,
  Pressable: ({
    children,
    onPress,
    accessibilityLabel,
  }: {
    children?: React.ReactNode;
    onPress?: () => void;
    accessibilityLabel?: string;
  }) => (
    <button aria-label={accessibilityLabel} onClick={onPress}>
      {children}
    </button>
  ),
  RefreshControl: () => null,
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("react-native-reanimated", () => ({
  default: { createAnimatedComponent: (Component: unknown) => Component },
}));

vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

vi.mock("@/components/antidote-logo", () => ({ AntidoteLogo: () => null }));
vi.mock("@/components/voice-pair", () => ({ VoicePair: () => null }));
vi.mock("@/components/video-avatar", () => ({ VideoAvatar: () => null }));
vi.mock("@/components/motion-pressable", () => ({
  MotionPressable: ({
    children,
    onPress,
    accessibilityLabel,
  }: {
    children?: React.ReactNode;
    onPress?: () => void;
    accessibilityLabel?: string;
  }) => (
    <button aria-label={accessibilityLabel} onClick={onPress}>
      {children}
    </button>
  ),
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));

vi.mock("@/lib/conversation-inbox", () => ({
  fetchConversationInbox: async () => ({
    conversations: mocks.conversations,
    excluded: new Set<string>(),
  }),
  inboxMessageLabel: (preview: { text?: string }) => preview.text || "Správa",
}));

vi.mock("@/lib/conversations", () => ({
  fetchConversationPartners: async () => mocks.partners,
  fetchUnlockedConversationVideos: async () => ({}),
}));

vi.mock("@/lib/dock-scroll", () => ({ useDockScroll: () => vi.fn() }));
vi.mock("@/lib/haptics", () => ({ useHaptic: () => vi.fn() }));
vi.mock("@/lib/theme-context", () => ({
  useAppTheme: () => ({
    palette: {
      background: "#f3f1ee",
      surface: "#fff",
      foreground: "#1e1817",
      mutedForeground: "#6a5d59",
      accent: "#b83436",
      accentInk: "#b83436",
      accentForeground: "#fff",
      destructive: "#c72121",
    },
  }),
}));
vi.mock("@/typography", () => ({
  typography: { title: "Title", strong: "Strong", emphasis: "Emphasis", body: "Body" },
}));

function renderMessages() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MessagesScreen />
    </QueryClientProvider>,
  );
}

describe("MessagesScreen", () => {
  beforeEach(() => {
    mocks.navigate.mockReset();
    mocks.push.mockReset();
    mocks.conversations = [];
    mocks.partners = [];
  });

  it("offers a direct action to Discover when there are no conversations", async () => {
    renderMessages();
    fireEvent.click(await screen.findByText("Prejsť do Spojení"));
    expect(mocks.navigate).toHaveBeenCalledWith("/(tabs)");
  });

  it("prioritizes voice drafts and filters unread threads", async () => {
    mocks.partners = [
      { id: "p-read", name: "Adam", age: 25, city: "Bratislava", top_priority: "rodina", shared_reflection: "" },
      { id: "p-unread", name: "Beáta", age: 24, city: "Košice", top_priority: "rodina", shared_reflection: "" },
      { id: "p-draft", name: "Cyril", age: 26, city: "Žilina", top_priority: "rodina", shared_reflection: "" },
    ];
    mocks.conversations = [
      {
        id: "m-read",
        matchId: "p-read",
        messages: [],
        unread: false,
        hasVoiceDraft: false,
        questionStage: "ready",
        createdAt: 100,
      },
      {
        id: "m-unread",
        matchId: "p-unread",
        messages: [],
        unread: true,
        hasVoiceDraft: false,
        questionStage: "your_turn",
        createdAt: 200,
      },
      {
        id: "m-draft",
        matchId: "p-draft",
        messages: [],
        unread: false,
        hasVoiceDraft: true,
        questionStage: "your_turn",
        createdAt: 300,
      },
    ];

    const { container } = renderMessages();
    await screen.findByText("Cyril");

    const text = container.textContent ?? "";
    expect(text.indexOf("Cyril")).toBeLessThan(text.indexOf("Beáta"));
    expect(text.indexOf("Beáta")).toBeLessThan(text.indexOf("Adam"));

    fireEvent.click(screen.getByText("Neprečítané (1)"));
    expect(screen.getByText("Beáta")).toBeTruthy();
    expect(screen.queryByText("Adam")).toBeNull();
    expect(screen.queryByText("Cyril")).toBeNull();

    fireEvent.click(screen.getByText("Všetky"));
    expect(screen.getByText("Adam")).toBeTruthy();
  });
});
