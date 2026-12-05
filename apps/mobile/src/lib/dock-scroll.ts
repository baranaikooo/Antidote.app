import { createContext, use } from "react";
import {
  Easing,
  ReduceMotion,
  useAnimatedScrollHandler,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

type DockTab = "index" | "messages" | "profile";
export const DockScrollContext = createContext<Record<DockTab, SharedValue<number>> | null>(null);

const dockEasing = Easing.out(Easing.cubic);

export function useDockScroll(tab: DockTab) {
  const progress = use(DockScrollContext)?.[tab];
  return useAnimatedScrollHandler<{ anchor?: number; compact?: boolean }>((event, context) => {
    if (!progress) return;
    const maxY = Math.max(0, event.contentSize.height - event.layoutMeasurement.height);
    const y = Math.max(0, Math.min(event.contentOffset.y, maxY));
    const anchor = context.anchor ?? y;
    const compact = context.compact ?? false;
    // Measure direction from the furthest point to ignore small reversals and overscroll.
    const nextCompact = compact ? y > 12 && anchor - y < 16 : y - anchor >= 24;
    context.anchor =
      nextCompact !== compact ? y : compact ? Math.max(anchor, y) : Math.min(anchor, y);
    if (compact === nextCompact) return;
    context.compact = nextCompact;
    progress.set(
      withTiming(nextCompact ? 1 : 0, {
        duration: nextCompact ? 190 : 240,
        easing: dockEasing,
        reduceMotion: ReduceMotion.System,
      }),
    );
  });
}
