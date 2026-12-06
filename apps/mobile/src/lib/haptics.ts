import * as Haptics from "expo-haptics";
import { useCallback } from "react";
import type { UserProfile } from "@antidote/shared";
import { useAuth } from "./auth-context";

export type HapticKind = "tap" | "tick" | "medium" | "heavy" | "success" | "warning" | "error";

export function triggerHapticForProfile(
  kind: HapticKind,
  profile: NonNullable<UserProfile["haptic_profile"]> = "TACTILE",
) {
  if (profile === "STEALTH") return;
  if (
    profile === "MECHANICAL" &&
    (kind === "tap" || kind === "tick" || kind === "medium" || kind === "heavy")
  ) {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    return;
  }
  switch (kind) {
    case "tick":
      void Haptics.selectionAsync().catch(() => {});
      break;
    case "tap":
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      break;
    case "medium":
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      break;
    case "heavy":
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
      break;
    case "success":
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      break;
    case "warning":
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      break;
    case "error":
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      break;
  }
}

export function useHaptic() {
  const { profile } = useAuth();
  const preference = profile?.haptic_profile ?? "TACTILE";
  return useCallback(
    (kind: HapticKind = "tap") => {
      triggerHapticForProfile(kind, preference);
    },
    [preference],
  );
}
