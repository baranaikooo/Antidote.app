import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DiscoverScreen } from "./discover-screen";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  haptic: vi.fn(),
  push: vi.fn(),
  profile: {
    id: "user-1",
    name: "Patrícia",
    age: 18,
    city: "Bratislava",
    gender: "female",
    orientation: "bi" as "bi" | "homo" | "hetero",
    verifiedOnly: false,
    radiusKm: 250,
    topPriority: "rodina",
    coords: undefined as { lat: number; lon: number } | undefined,
  },
  inbox: { conversations: [] as { id: string; matchId: string }[], excluded: new Set<string>() },
  refreshLocation: vi.fn(),
  getForegroundPermissionsAsync: vi.fn(),
  openSettings: vi.fn(),
  onAppStateChange: undefined as undefined | ((state: string) => void),
  rpc: vi.fn(),
}));

vi.mock("expo-location", () => ({
  getForegroundPermissionsAsync: (...args: unknown[]) =>
    mocks.getForegroundPermissionsAsync(...args),
}));

vi.mock("@expo/ui/community/slider", () => ({
  default: () => null,
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({ navigate: mocks.navigate, push: mocks.push }),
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
  const Text = ({ children, accessibilityLabel, accessibilityLiveRegion }: React.PropsWithChildren<{
    accessibilityLabel?: string;
    accessibilityLiveRegion?: "polite";
  }>) => <span aria-label={accessibilityLabel} aria-live={accessibilityLiveRegion}>{children}</span>;
  const ScrollView = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return {
    useWindowDimensions: () => ({ fontScale: 1 }),
    ActivityIndicator: () => <div data-testid="loading" />,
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
  Easing: { bezier: vi.fn() },
  FadeInLeft: entrance(),
  FadeInRight: entrance(),
  ReduceMotion: { System: "system" },
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => false,
  useSharedValue: (v: number) => ({ get: () => v, set: vi.fn() }),
  withSpring: (v: number) => v,
}));
function entrance() {
  return {
    duration: vi.fn().mockReturnThis(),
    withInitialValues: vi.fn().mockReturnThis(),
    easing: vi.fn().mockReturnThis(),
    reduceMotion: vi.fn().mockReturnThis(),
  };
}
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("react-native-worklets", () => ({
  scheduleOnRN: vi.fn(),
}));
vi.mock("@antidote/shared", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@antidote/shared")>();
  return {
    ...actual,
    PRIORITY_CATEGORIES: [{ id: "rodina", label: "Rodina" }],
    REPORT_REASONS: [],
    getReportReasons: () => [],
    computeMatchCompatibility: () => null,
    recommendationReason: () => null,
    toRankedMatch: (row: unknown) => row,
  };
});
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
  HiddenFieldNote: ({ block }: { block: { field: string; reason: string } }) => (
    <span>{`${block.field}:${block.reason}`}</span>
  ),
  MatchCardIdentity: ({ name }: { name: string }) => <span>{name}</span>,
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
  fetchConversationInbox: () => Promise.resolve(mocks.inbox),
}));
vi.mock("@/lib/conversations", () => ({
  fetchConversationPartners: () => Promise.resolve([]),
  reportDiscoveredProfile: vi.fn(),
}));
vi.mock("@/lib/haptics", () => ({ useHaptic: () => mocks.haptic }));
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
    mocks.navigate.mockReset();
    mocks.haptic.mockReset();
    mocks.push.mockReset();
    mocks.profile.radiusKm = 250;
    mocks.profile.orientation = "bi";
    mocks.profile.verifiedOnly = false;
    mocks.profile.coords = undefined;
    mocks.inbox = { conversations: [], excluded: new Set() };
    mocks.refreshLocation.mockReset().mockResolvedValue(undefined);
    mocks.getForegroundPermissionsAsync.mockReset().mockResolvedValue({ granted: false, canAskAgain: true });
    mocks.openSettings.mockReset().mockResolvedValue(undefined);
    mocks.onAppStateChange = undefined;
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
    expect(
      await screen.findByText(/Po obnovení dostane pôvodné spojenie správu, že objavovanie obnovuješ\./),
    ).toBeTruthy();
    fireEvent.click(screen.getByText("Obnoviť objavovanie"));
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

  it("handles 1 and 3 eligible profiles while excluding hidden or active partners", async () => {
    mocks.profile.coords = { lat: 48.15, lon: 17.11 };
    mocks.inbox = {
      conversations: [{ id: "m-1", matchId: "partner-1" }],
      excluded: new Set(["excluded-1"]),
    };
    const makeRow = (id: string, name: string) => ({
      id,
      name,
      age: 24,
      city: "Bratislava",
      top_priority: "rodina",
      score: 90,
      shared_reflection: "Odpoveď",
      featured_prompt: "Otázka",
    });

    mocks.rpc.mockResolvedValue({
      data: [makeRow("excluded-1", "Skrytý"), makeRow("partner-1", "Partner"), makeRow("p1", "Adam")],
      error: null,
    });

    const view = renderDiscover();
    await screen.findByText("Adam");
    expect(screen.getByText("Zatiaľ je tu jeden vhodný profil.")).toBeTruthy();

    mocks.rpc.mockResolvedValue({
      data: [
        makeRow("excluded-1", "Skrytý"),
        makeRow("p1", "Adam"),
        makeRow("p2", "Boris"),
        makeRow("p3", "Cyril"),
      ],
      error: null,
    });
    view.unmount();
    renderDiscover();

    await screen.findByText("Adam");
    expect(screen.getByText("Dnešný výber · 1 z 3")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Ďalší profil"));
    expect(screen.getByLabelText("Profil 2 z 3, Boris").getAttribute("aria-live")).toBe("polite");
    fireEvent.click(screen.getByLabelText("Ďalší profil"));
    expect(mocks.haptic.mock.calls).toEqual([["tick"], ["tick"]]);
    expect(screen.getByText("Cyril")).toBeTruthy();
    expect(screen.getByText("Tu sa končí dnešný výber.")).toBeTruthy();
  });

  it("stops at three profiles per day and explains the limit when a fourth exists", async () => {
    mocks.profile.coords = { lat: 48.15, lon: 17.11 };
    const makeRow = (id: string, name: string) => ({
      id,
      name,
      age: 24,
      city: "Bratislava",
      top_priority: "rodina",
      score: 90,
      shared_reflection: "Odpoveď",
      featured_prompt: "Otázka",
    });

    mocks.rpc.mockResolvedValue({
      data: [
        makeRow("p1", "Adam"),
        makeRow("p2", "Boris"),
        makeRow("p3", "Cyril"),
        makeRow("p4", "Dávid"),
      ],
      error: null,
    });

    renderDiscover();
    await screen.findByText("Adam");
    fireEvent.click(screen.getByLabelText("Ďalší profil"));
    fireEvent.click(screen.getByLabelText("Ďalší profil"));
    expect(screen.getByText("Dnešný výber · 3 z 3")).toBeTruthy();
    expect(screen.getByText("Dnes máš na výber najviac 3 ľudí. Ďalší sa ukážu zajtra.")).toBeTruthy();
    expect(screen.queryByText("Dávid")).toBeNull();
  });

  it("explains when all three daily picks have already been acted on", async () => {
    mocks.profile.coords = { lat: 48.15, lon: 17.11 };
    mocks.inbox = {
      conversations: [
        { id: "m1", matchId: "p1" },
        { id: "m2", matchId: "p2" },
      ],
      excluded: new Set(["p3"]),
    };
    const makeRow = (id: string, name: string) => ({
      id,
      name,
      age: 24,
      city: "Bratislava",
      top_priority: "rodina",
      score: 90,
      shared_reflection: "Odpoveď",
      featured_prompt: "Otázka",
    });
    mocks.rpc.mockResolvedValue({
      data: [makeRow("p1", "Adam"), makeRow("p2", "Boris"), makeRow("p3", "Cyril")],
      error: null,
    });

    renderDiscover();
    await screen.findByText("Dnešný výber je vyčerpaný");
    fireEvent.click(screen.getByText("Prejsť do Správ"));
    expect(mocks.navigate).toHaveBeenCalledWith("/(tabs)/messages");
  });

  it("offers filter adjustments worldwide when narrow filters hide profiles", async () => {
    mocks.profile.coords = { lat: 48.15, lon: 17.11 };
    mocks.profile.radiusKm = 500;
    mocks.profile.verifiedOnly = true;

    renderDiscover();
    fireEvent.click(await screen.findByText("Upraviť filtre"));
    expect(screen.getByText("Filtre odporúčaní")).toBeTruthy();
  });

  it("opens settings when location permission is blocked and recovers on return", async () => {
    const blockedError = new Error("Blocked");
    blockedError.name = "LocationPermissionBlockedError";
    mocks.refreshLocation.mockRejectedValueOnce(blockedError);
    mocks.getForegroundPermissionsAsync.mockResolvedValueOnce({ granted: true, canAskAgain: true });

    renderDiscover();
    fireEvent.click(await screen.findByText("Zapnúť polohu"));

    const settingsBtn = await screen.findByText("Otvoriť nastavenia");
    fireEvent.click(settingsBtn);
    expect(mocks.openSettings).toHaveBeenCalledOnce();

    await act(async () => {
      mocks.onAppStateChange?.("active");
    });
    await screen.findByText("Zapnúť polohu");
  });
});
