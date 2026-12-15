import * as Haptics from "expo-haptics";
import { useCallback } from "react";
import { Platform } from "react-native";
import type { UserProfile } from "@antidote/shared";
import { useAuth } from "./auth-context";

export type HapticKind = "tap" | "tick" | "medium" | "heavy" | "success" | "warning" | "error";

const stronger: Partial<Record<HapticKind, HapticKind>> = {
  tick: "tap",
  tap: "medium",
  medium: "heavy",
};

export function triggerHapticForProfile(
  kind: HapticKind,
  profile: NonNullable<UserProfile["haptic_profile"]> = "TACTILE",
) {
  if (profile === "STEALTH") return;
  const effect = profile === "MECHANICAL" ? (stronger[kind] ?? kind) : kind;
  if (Platform.OS === "android") {
    // View feedback respects Android touch settings. Confirm/Reject need API 30.
    const native = Haptics.AndroidHaptics;
    const reject = Platform.Version >= 30 ? native.Reject : native.Long_Press;
    const effects = {
      tick: native.Clock_Tick,
      tap: native.Keyboard_Tap,
      medium: native.Context_Click,
      heavy: native.Long_Press,
      success: Platform.Version >= 30 ? native.Confirm : native.Context_Click,
      warning: reject,
      error: reject,
    };
    void Haptics.performAndroidHapticsAsync(effects[effect]).catch(() => {});
    return;
  }
  switch (effect) {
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
