import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import type { SharedValue } from "react-native-reanimated";
import { expect, it, vi } from "vitest";
import { DockScrollContext, useDockScroll } from "./dock-scroll";

vi.mock("react-native-reanimated", () => ({
  Easing: { out: () => undefined },
  ReduceMotion: { System: "system" },
  useAnimatedScrollHandler: (handler: unknown) => handler,
  withTiming: (value: number) => value,
}));

it("compacts on sustained downward movement and expands on reversal without reacting to bounce", () => {
  const progress = { set: vi.fn() } as unknown as SharedValue<number>;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <DockScrollContext value={{ index: progress, messages: progress, profile: progress }}>
      {children}
    </DockScrollContext>
  );
  const { result } = renderHook(() => useDockScroll("index"), { wrapper });
  const handleScroll = result.current as unknown as (
    event: {
      contentSize: { height: number };
      layoutMeasurement: { height: number };
      contentOffset: { y: number };
    },
    context: { anchor?: number; compact?: boolean },
  ) => void;
  const context = {};
  const scroll = (y: number) =>
    handleScroll(
      {
        contentSize: { height: 700 },
        layoutMeasurement: { height: 500 },
        contentOffset: { y },
      },
      context,
    );

  scroll(0);
  scroll(-30);
  scroll(12);
  expect(progress.set).not.toHaveBeenCalled();
  scroll(30);
  expect(progress.set).toHaveBeenLastCalledWith(1);
  scroll(225);
  scroll(200);
  scroll(190);
  expect(progress.set).toHaveBeenCalledTimes(1);
  scroll(178);
  expect(progress.set).toHaveBeenLastCalledWith(0);
});
