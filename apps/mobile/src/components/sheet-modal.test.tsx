import { act, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { SheetModal } from "./sheet-modal";

const mocks = vi.hoisted(() => ({
  set: vi.fn(),
  value: 0,
  reduceMotion: false,
  finishAnimation: undefined as ((finished: boolean) => void) | undefined,
  queuedOnRN: undefined as (() => void) | undefined,
}));

vi.mock("react-native", () => ({
  Modal: ({ visible, children }: { visible: boolean; children: ReactNode }) =>
    visible ? children : null,
  Pressable: () => null,
  View: ({ children }: { children: ReactNode }) => children,
  StyleSheet: { absoluteFill: {} },
  useWindowDimensions: () => ({ height: 800 }),
}));
vi.mock("react-native-gesture-handler", () => ({
  GestureHandlerRootView: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("react-native-keyboard-controller", () => ({ KeyboardAvoidingView: () => null }));
vi.mock("react-native-worklets", () => ({
  scheduleOnRN: (callback: () => void) => {
    mocks.queuedOnRN = callback;
  },
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: ({ children }: { children: ReactNode }) => children },
  Easing: { bezier: () => () => 0 },
  ReduceMotion: { System: "system" },
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => mocks.reduceMotion,
  useSharedValue: () => sharedValue,
  withTiming: (value: number, _config: unknown, finish?: (finished: boolean) => void) => {
    mocks.finishAnimation = finish;
    return value;
  },
}));

const sharedValue = { get: () => mocks.value, set: mocks.set };

describe("SheetModal", () => {
  it("keeps the sheet mounted until the downward slide ends", () => {
    const onClosed = vi.fn();
    const { rerender } = render(<SheetModal visible onClosed={onClosed}>Položka</SheetModal>);
    rerender(<SheetModal visible={false} onClosed={onClosed}>Položka</SheetModal>);

    expect(screen.getByText("Položka")).toBeTruthy();
    expect(mocks.set).toHaveBeenLastCalledWith(800);
    expect(onClosed).not.toHaveBeenCalled();

    mocks.finishAnimation?.(true);
    act(() => mocks.queuedOnRN?.());

    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Položka")).toBeNull();
  });

  it("reverses an interrupted close without jumping offscreen", () => {
    const onClosed = vi.fn();
    const { rerender } = render(<SheetModal visible onClosed={onClosed} />);
    rerender(<SheetModal visible={false} onClosed={onClosed} />);
    mocks.finishAnimation?.(true);
    mocks.set.mockClear();

    rerender(<SheetModal visible onClosed={onClosed} />);
    act(() => mocks.queuedOnRN?.());

    expect(mocks.set).not.toHaveBeenCalledWith(800);
    expect(mocks.set).toHaveBeenCalledWith(0);
    expect(onClosed).not.toHaveBeenCalled();
  });

  it("closes immediately with reduced motion", () => {
    mocks.reduceMotion = true;
    try {
      const onClosed = vi.fn();
      const { rerender } = render(<SheetModal visible onClosed={onClosed}>Položka</SheetModal>);
      rerender(<SheetModal visible={false} onClosed={onClosed}>Položka</SheetModal>);

      expect(onClosed).toHaveBeenCalledTimes(1);
      expect(screen.queryByText("Položka")).toBeNull();
    } finally {
      mocks.reduceMotion = false;
    }
  });
});
