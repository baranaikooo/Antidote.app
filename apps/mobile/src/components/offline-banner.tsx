import { useNetworkState } from "expo-network";
import { WifiOff } from "lucide-react-native";
import React from "react";
import { Text } from "react-native";
import Animated, { FadeInUp, FadeOut, ReduceMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppLocale } from "@/lib/locale-context";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";
import { Radius } from "@/theme";

const entering = FadeInUp.duration(270).reduceMotion(ReduceMotion.System);
const exiting = FadeOut.duration(150).reduceMotion(ReduceMotion.System);

export function OfflineBanner() {
  const network = useNetworkState();
  const insets = useSafeAreaInsets();
  const { palette } = useAppTheme();
  const { t } = useAppLocale();

  if (network.isConnected !== false && network.isInternetReachable !== false) return null;

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      entering={entering}
      exiting={exiting}
      style={{
        position: "absolute",
        alignSelf: "center",
        top: insets.top + 12,
        maxWidth: "90%",
        zIndex: 55,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        borderRadius: Radius.pill,
        borderWidth: 1,
        borderColor: palette.destructive,
        backgroundColor: palette.glassBgStrong,
        paddingHorizontal: 16,
        paddingVertical: 8,
        boxShadow: "0 8px 16px -6px #0005",
      }}
    >
      <WifiOff size={16} color={palette.destructive} />
      <Text
        style={{
          flexShrink: 1,
          color: palette.foreground,
          fontSize: 14,
          fontFamily: typography.emphasis,
        }}
      >
        {t("Nie si pripojený k internetu", "Nejsi připojen k internetu", "You are offline")}
      </Text>
    </Animated.View>
  );
}
