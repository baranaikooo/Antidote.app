import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SheetModal } from "./sheet-modal";

const mocks = vi.hoisted(() => ({ set: vi.fn(), value: 0 }));

vi.mock("react-native", () => ({
  Modal: () => null,
  Pressable: () => null,
  View: () => null,
  StyleSheet: { absoluteFill: {} },
  useWindowDimensions: () => ({ height: 800 }),
}));
vi.mock("react-native-keyboard-controller", () => ({ KeyboardAvoidingView: () => null }));
vi.mock("react-native-worklets", () => ({ scheduleOnRN: vi.fn() }));
vi.mock("react-native-reanimated", () => ({
  default: { View: () => null },
  Easing: { bezier: () => () => 0 },
  ReduceMotion: { System: "system" },
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => false,
  useSharedValue: () => ({
    get: () => mocks.value,
    set: mocks.set,
  }),
  withTiming: (value: number) => value,
}));

describe("SheetModal", () => {
  it("reverses an interrupted close without jumping offscreen", () => {
    const { rerender } = render(<SheetModal visible onRequestClose={() => {}} />);
    rerender(<SheetModal visible={false} onRequestClose={() => {}} />);
    mocks.set.mockClear();

    rerender(<SheetModal visible onRequestClose={() => {}} />);

    expect(mocks.set).not.toHaveBeenCalledWith(800);
    expect(mocks.set).toHaveBeenCalledWith(0);
  });
});
