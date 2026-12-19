import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LandingScreen } from "./landing-screen";

const mocks = vi.hoisted(() => ({
  signInWithGoogle: vi.fn(),
  signInWithApple: vi.fn(),
}));

vi.mock("expo-apple-authentication", () => ({
  isAvailableAsync: async () => false,
  AppleAuthenticationButton: () => null,
  AppleAuthenticationButtonType: { CONTINUE: 0 },
  AppleAuthenticationButtonStyle: { BLACK: 0, WHITE: 1 },
}));

vi.mock("expo-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("lucide-react-native", () => {
  const Icon = () => null;
  return { Check: Icon, Moon: Icon, Sun: Icon };
});

vi.mock("react-native", () => ({
  ActivityIndicator: () => null,
  ScrollView: React.forwardRef(function MockScroll(
    { children }: { children?: React.ReactNode },
    _ref,
  ) {
    return <div>{children}</div>;
  }),
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  useWindowDimensions: () => ({ width: 390, height: 844 }),
}));

vi.mock("react-native-reanimated", () => ({
  default: { View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div> },
  FadeInUp: { duration: () => ({ reduceMotion: () => undefined }) },
  ReduceMotion: { System: "system" },
  useReducedMotion: () => false,
}));

vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

vi.mock("react-native-svg", () => ({
  default: ({ children }: { children?: React.ReactNode }) => <svg>{children}</svg>,
  G: ({ children }: { children?: React.ReactNode }) => <g>{children}</g>,
  Path: () => <path />,
}));

vi.mock("@/components/antidote-logo", () => ({ AntidoteLogo: () => null }));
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

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    signInWithGoogle: mocks.signInWithGoogle,
    signInWithApple: mocks.signInWithApple,
    signingIn: false,
    authError: null,
  }),
}));

vi.mock("@/lib/haptics", () => ({ useHaptic: () => vi.fn() }));
vi.mock("@/lib/locale-context", () => ({
  useAppLocale: () => ({
    mode: "sk",
    locale: "sk",
    systemLocale: "sk",
    isSlovak: true,
    isCzech: false,
    isEnglish: false,
    setMode: vi.fn(),
    setLocale: vi.fn(),
    t: (sk: string) => sk,
  }),
}));
vi.mock("@/lib/theme-context", () => ({
  useAppTheme: () => ({
    isDark: false,
    toggleTheme: vi.fn(),
    palette: {
      background: "#f3f1ee",
      foreground: "#1e1817",
      mutedForeground: "#6a5d59",
      accentInk: "#b83436",
      inkBorder: "#ccc",
    },
  }),
}));
vi.mock("@/typography", () => ({
  typography: { title: "Title", body: "Body", strong: "Strong", emphasis: "Emphasis" },
}));

describe("LandingScreen", () => {
  beforeEach(() => {
    mocks.signInWithGoogle.mockReset();
    mocks.signInWithApple.mockReset();
  });

  it("lets returning users open sign-in without choosing a prompt option", () => {
    render(<LandingScreen />);

    expect(screen.queryByText("Pokračovať cez Google")).toBeNull();
    fireEvent.click(screen.getByText("Už mám účet"));

    expect(screen.getByText("Vitaj späť v Antidote.")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Pokračovať cez Google"));
    expect(mocks.signInWithGoogle).toHaveBeenCalledOnce();
  });

  it("shows trial framing and reveals Google sign-in after picking a card", () => {
    render(<LandingScreen />);

    expect(screen.getByText("Maj to pod kontrolou.")).toBeTruthy();
    expect(screen.getByText("Vyber si na skúšku. Odpoveď sa neuloží.")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Cestovania"));

    expect(screen.getByText("Zoznamovanie bez hádania.")).toBeTruthy();
    expect(screen.getByText(/najviac 3 profily denne/)).toBeTruthy();
    expect(screen.getByText("Pokračovať cez Google")).toBeTruthy();
  });
});
