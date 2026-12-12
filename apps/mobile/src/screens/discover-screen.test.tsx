import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DiscoverScreen } from "./discover-screen";

const mocks = vi.hoisted(() => ({
  profile: {
    id: "user-1",
    name: "Patrícia",
    age: 18,
    city: "Bratislava",
    gender: "female",
    orientation: "bi",
    radiusKm: 250,
    topPriority: "rodina",
    coords: undefined as { lat: number; lon: number } | undefined,
  },
  refreshLocation: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@expo/ui/community/slider", () => ({
  default: () => null,
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("lucide-react-native", () => {
  const Icon = () => null;
  return {
    ChevronLeft: Icon,
    ChevronRight: Icon,
    Compass: Icon,
    Flag: Icon,
    MapPin: Icon,
    MessageCircle: Icon,
    Radar: Icon,
    RefreshCw: Icon,
    ShieldCheck: Icon,
    SlidersHorizontal: Icon,
    X: Icon,
  };
});
vi.mock("react-native", () => {
  const View = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  const Text = ({ children }: { children?: React.ReactNode }) => <span>{children}</span>;
  const ScrollView = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return {
    useWindowDimensions: () => ({ fontScale: 1 }),
    ActivityIndicator: () => <div data-testid="loading" />,
    ScrollView,
    Text,
    View,
  };
});
vi.mock("react-native-gesture-handler", () => ({
  GestureDetector: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  usePanGesture: () => ({}),
}));
vi.mock("react-native-reanimated", () => ({
  default: {
    ScrollView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  },
  FadeInLeft: { duration: () => ({ reduceMotion: () => ({}) }) },
  FadeInRight: { duration: () => ({ reduceMotion: () => ({}) }) },
  ReduceMotion: { System: "system" },
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => false,
  useSharedValue: (v: number) => ({ get: () => v, set: vi.fn() }),
  withSpring: (v: number) => v,
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("react-native-worklets", () => ({
  scheduleOnRN: vi.fn(),
}));
vi.mock("@antidote/shared", () => ({
  PRIORITY_CATEGORIES: [{ id: "rodina", label: "Rodina" }],
  REPORT_REASONS: [],
  computeMatchCompatibility: () => null,
  recommendationReason: () => null,
  toRankedMatch: (row: unknown) => row,
}));
vi.mock("@/components/antidote-logo", () => ({ AntidoteLogo: () => null }));
vi.mock("@/components/app-switch", () => ({ AppSwitch: () => null }));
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
vi.mock("@/components/profile-card-details", () => ({
  MatchCardIdentity: () => null,
  ProfileCardDetails: () => null,
}));
vi.mock("@/components/sheet-modal", () => ({
  SheetModal: ({ visible, children }: { visible: boolean; children: React.ReactNode }) =>
    visible ? children : null,
}));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: { id: "user-1" },
    profile: mocks.profile,
    setProfile: vi.fn(),
  }),
}));
vi.mock("@/lib/discover-swipe", () => ({ swipeDirection: () => 0 }));
vi.mock("@/lib/dock-scroll", () => ({ useDockScroll: () => vi.fn() }));
vi.mock("@/lib/conversation-inbox", () => ({
  fetchConversationInbox: () => Promise.resolve({ conversations: [], excluded: new Set() }),
}));
vi.mock("@/lib/conversations", () => ({
  fetchConversationPartners: () => Promise.resolve([]),
  reportDiscoveredProfile: vi.fn(),
}));
vi.mock("@/lib/haptics", () => ({ useHaptic: () => vi.fn() }));
vi.mock("@/lib/startup-permissions", () => ({
  useRefreshLocation: () => mocks.refreshLocation,
}));
vi.mock("@/lib/supabase", () => ({
  getOrCreateMatch: vi.fn(),
  getSignedMediaUrl: vi.fn(),
  supabase: {
    rpc: (...args: unknown[]) => mocks.rpc(...args),
  },
}));
vi.mock("@/lib/theme-context", () => ({
  useAppTheme: () => ({
    palette: {
      dark: false,
      background: "#f3f1ee",
      surface: "#fff",
      foreground: "#1e1817",
      muted: "#f4ece6",
      mutedForeground: "#6a5d59",
      accent: "#b83436",
      accentInk: "#b83436",
      accentForeground: "#fff",
      destructive: "#c72121",
      glassBgStrong: "#fff",
      glassBorder: "#ddd",
    },
  }),
}));
vi.mock("@/typography", () => ({
  typography: { title: "Title" },
}));

function renderDiscover() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DiscoverScreen />
    </QueryClientProvider>,
  );
}

describe("DiscoverScreen", () => {
  beforeEach(() => {
    mocks.profile.radiusKm = 250;
    mocks.profile.coords = undefined;
    mocks.refreshLocation.mockReset().mockResolvedValue(undefined);
    mocks.rpc.mockReset().mockResolvedValue({ data: [], error: null });
  });

  it("explains missing location inside radius filters and triggers location refresh", async () => {
    renderDiscover();

    await waitFor(() => {
      expect(screen.getByText("Chýba tvoja poloha")).toBeTruthy();
    });
    expect(screen.getByText(/okruhu do 250 km/i)).toBeTruthy();

    fireEvent.click(screen.getByText("Zapnúť polohu"));
    await waitFor(() => {
      expect(mocks.refreshLocation).toHaveBeenCalledTimes(1);
    });
  });

  it("offers resume instead of profiles while paused", async () => {
    let paused = true;
    mocks.rpc.mockImplementation(async (name: string) => {
      if (name === "set_discovery_pause") paused = false;
      return { data: name === "get_recommended_profiles" ? [] : paused, error: null };
    });
    renderDiscover();
    fireEvent.click(await screen.findByText("Obnoviť objavovanie"));
    await screen.findByText("Chýba tvoja poloha");
    expect(mocks.rpc).toHaveBeenCalledWith("set_discovery_pause", { p_match_id: null });
  });

  it("offers radius filters when there are no nearby profiles", async () => {
    mocks.profile.coords = { lat: 48.15, lon: 17.11 };
    renderDiscover();
    fireEvent.click(await screen.findByText("Zväčšiť okruh"));
    expect(screen.getByText("Filtre odporúčaní")).toBeTruthy();
  });

  it("shows a visibility reminder when searching worldwide without saved coordinates", async () => {
    mocks.profile.radiusKm = 500;
    renderDiscover();

    await waitFor(() => {
      expect(
        screen.getByText("Bez polohy ťa nevidia ľudia s filtrom okruhu. Ťukni pre zapnutie."),
      ).toBeTruthy();
    });
  });
});
