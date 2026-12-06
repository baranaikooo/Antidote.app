import type { ReactNode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PRESSURE_SCENARIOS,
  PRESSURE_TIME_LIMIT_SECONDS,
  PRESSURE_TYPING_DELAY_MS,
  PressureTest,
} from "./pressure-test";

vi.mock("lucide-react-native", () => ({
  ArrowRight: () => null,
  MessageCircle: () => null,
}));
vi.mock("react-native", () => ({
  Pressable: ({
    children,
    onPress,
    disabled,
    accessibilityLabel,
  }: {
    children: ReactNode | ((state: { pressed: boolean }) => ReactNode);
    onPress?: () => void;
    disabled?: boolean;
    accessibilityLabel?: string;
  }) => (
    <button aria-label={accessibilityLabel} disabled={disabled} onClick={onPress}>
      {typeof children === "function" ? children({ pressed: false }) : children}
    </button>
  ),
  Text: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-native-reanimated", () => ({
  useReducedMotion: () => false,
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
const mockHaptic = vi.fn();
vi.mock("@/lib/haptics", () => ({ useHaptic: () => mockHaptic }));
vi.mock("@/lib/theme-context", () => ({
  useAppTheme: () => ({
    palette: {
      card: "#fff",
      inkBorder: "#ccc",
      border: "#ddd",
      accent: "#b83436",
      accentInk: "#b83436",
      accentForeground: "#fff",
      foreground: "#111",
      muted: "#eee",
      mutedForeground: "#666",
      background: "#f3f1ee",
      secondary: "#efe5dd",
      destructive: "#c72121",
    },
  }),
}));

describe("PressureTest", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("reveals the partner message after typing and records attachment style and response time", () => {
    const onDone = vi.fn();
    render(<PressureTest excludeScenarioIds={PRESSURE_SCENARIOS.slice(1).map((s) => s.id)} onDone={onDone} />);

    expect(screen.getByText("Ako odpovieš na správu?")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Zobraziť správu"));

    expect(screen.getByText("prichádza správa…")).toBeTruthy();
    const firstOption = PRESSURE_SCENARIOS[0].options[2];
    expect((screen.getByText(firstOption.text).closest("button") as HTMLButtonElement).disabled).toBe(true);

    act(() => {
      vi.advanceTimersByTime(PRESSURE_TYPING_DELAY_MS);
    });

    expect(screen.getByText(`„${PRESSURE_SCENARIOS[0].message}“`)).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1200);
    });

    fireEvent.click(screen.getByText(firstOption.text));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith(
      expect.objectContaining({
        attachmentStyle: firstOption.style,
        hesitated: false,
        scenarioId: PRESSURE_SCENARIOS[0].id,
      }),
    );
    expect(onDone.mock.calls[0][0].responseTime).toBeGreaterThanOrEqual(1);
  });

  it("expires after 14 seconds and offers a different scenario on retry", () => {
    const onDone = vi.fn();
    render(<PressureTest excludeScenarioIds={PRESSURE_SCENARIOS.slice(1).map((s) => s.id)} onDone={onDone} />);

    fireEvent.click(screen.getByLabelText("Zobraziť správu"));
    act(() => {
      vi.advanceTimersByTime(PRESSURE_TYPING_DELAY_MS);
    });
    act(() => {
      vi.advanceTimersByTime(PRESSURE_TIME_LIMIT_SECONDS * 1000 + 200);
    });

    expect(screen.getByText("Čas vypršal")).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText("Zobraziť inú situáciu"));
    expect(screen.getByText("prichádza správa…")).toBeTruthy();
  });
});
