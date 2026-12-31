import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { AudioLines, CircleUserRound, MessagesSquare } from "lucide-react-native";
import React, { use } from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useKeyboardState } from "react-native-keyboard-controller";
import Animated, {
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  withTiming,
} from "react-native-reanimated";
import { MotionPressable } from "@/components/motion-pressable";
import { dockLayout } from "@/lib/dock-layout";
import { DockScrollContext } from "@/lib/dock-scroll";
import { useHaptic } from "@/lib/haptics";
import { useAppLocale } from "@/lib/locale-context";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";
import { Radius } from "@/theme";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

const TABS = {
  index: { icon: AudioLines },
  messages: { icon: MessagesSquare },
  profile: { icon: CircleUserRound },
} as const;

export function GlassDock({
  state,
  emitter,
  navigateToTab,
  insets,
  unread,
}: BottomTabBarProps & { unread: number }) {
  const { palette, isDark } = useAppTheme();
  const { t } = useAppLocale();
  const ink = palette.foreground;
  const rim = palette.border;
  const keyboardVisible = useKeyboardState((keyboard) => keyboard.isVisible);
  const { fontScale } = useWindowDimensions();
  const { labelHeight, height, paddingBottom } = dockLayout(fontScale, insets.bottom);
  const haptic = useHaptic();
  const nativeGlass = process.env.EXPO_OS === "ios" && isLiquidGlassAvailable();
  const progress = use(DockScrollContext)?.[state.routes[state.index].name as keyof typeof TABS];
  const dockStyle = useAnimatedStyle(() => {
    const value = progress?.get() ?? 0;
    return {
      width: `${interpolate(value, [0, 1], [100, 79])}%`,
      maxWidth: interpolate(value, [0, 1], [360, 268]),
      height: interpolate(value, [0, 1], [height, 54]),
    };
  });
  const labelStyle = useAnimatedStyle(() => {
    const value = progress?.get() ?? 0;
    return {
      height: labelHeight * (1 - value),
      opacity: Math.max(0, 1 - value * 1.8),
      transform: [{ translateY: value * 4 }],
    };
  });

  const activeIndex = state.index;
  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: withTiming(`${activeIndex * 100}%` as const, {
          duration: 220,
          reduceMotion: ReduceMotion.System,
        }),
      },
    ],
  }));

  const hidden = Boolean(keyboardVisible);

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={t("Hlavná navigácia", "Hlavní navigace", "Main navigation")}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
      pointerEvents={hidden ? "none" : "box-none"}
      style={{
        opacity: hidden ? 0 : 1,
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        paddingLeft: Math.max(insets.left, 20),
        paddingRight: Math.max(insets.right, 20),
        paddingBottom,
        alignItems: "center",
      }}
    >
      {!nativeGlass && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: height + paddingBottom + 28,
          }}
        >
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id="dockFade" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={palette.background} stopOpacity={0} />
                <Stop offset="0.6" stopColor={palette.background} stopOpacity={0.78} />
                <Stop offset="1" stopColor={palette.background} stopOpacity={0.96} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#dockFade)" />
          </Svg>
        </View>
      )}
      <Animated.View
        style={[
          {
            padding: 4,
            flexDirection: "row",
            alignItems: "stretch",
            borderWidth: 1,
            borderColor: rim,
            borderRadius: Radius.pill,
            boxShadow: isDark ? "0 8px 24px -8px rgba(0,0,0,0.65)" : "0 8px 24px -10px rgba(30,24,23,0.18)",
          },
          dockStyle,
        ]}
      >
        {nativeGlass ? (
          <GlassView
            pointerEvents="none"
            glassEffectStyle="regular"
            colorScheme={isDark ? "dark" : "light"}
            style={[StyleSheet.absoluteFill, { borderRadius: Radius.pill }]}
          />
        ) : (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: Radius.pill,
                backgroundColor: palette.surface,
              },
            ]}
          />
        )}
        <View pointerEvents="none" style={{ position: "absolute", inset: 4 }}>
          <Animated.View
            style={[
              {
                width: `${100 / state.routes.length}%`,
                height: "100%",
                borderRadius: Radius.pill,
                backgroundColor: isDark ? palette.secondary : palette.muted,
                alignItems: "center",
                justifyContent: "flex-end",
                paddingBottom: 3,
              },
              indicatorStyle,
            ]}
          >
            <View
              style={{
                width: 4,
                height: 4,
                borderRadius: Radius.pill,
                backgroundColor: palette.accent,
              }}
            />
          </Animated.View>
        </View>
        {state.routes.map((route, index) => {
          const tab = TABS[route.name as keyof typeof TABS];
          if (!tab) return null;
          const { icon: Icon } = tab;
          const label =
            route.name === "index"
              ? t("Spojenia", "Spojení", "Matches")
              : route.name === "messages"
                ? t("Správy", "Zprávy", "Messages")
                : t("Profil", "Profil", "Profile");
          const active = state.index === index;
          const color = active ? ink : palette.mutedForeground;
          const badge = route.name === "messages" ? unread : 0;
          return (
            <MotionPressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={
                badge
                  ? `${label}, ${t("neprečítané", "nepřečtené", "unread")}: ${badge}`
                  : label
              }
              onPress={() => {
                const event = emitter.emit({
                  type: "tabPress",
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!active && !event.defaultPrevented) {
                  haptic("tick");
                  navigateToTab(route.key);
                }
              }}
              onLongPress={() => emitter.emit({ type: "tabLongPress", target: route.key })}
              style={{
                flex: 1,
                minHeight: 44,
                borderRadius: Radius.pill,
                alignItems: "center",
                justifyContent: "center",
                paddingHorizontal: 4,
              }}
            >
              <View
                style={{ width: 32, height: 24, alignItems: "center", justifyContent: "center" }}
              >
                <Icon size={20} strokeWidth={active ? 2.25 : 1.75} color={color} />
                {badge > 0 && (
                  <View
                    style={{
                      position: "absolute",
                      top: -4,
                      right: -9,
                      minWidth: 18,
                      borderWidth: 1.5,
                      borderColor: palette.surface,
                      borderRadius: Radius.pill,
                      backgroundColor: palette.accent,
                      paddingHorizontal: 4,
                      alignItems: "center",
                    }}
                  >
                    <Text
                      style={{
                        color: palette.accentForeground,
                        fontFamily: typography.strong,
                        fontSize: 11,
                        lineHeight: 14,
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {badge}
                    </Text>
                  </View>
                )}
              </View>
              <Animated.View
                accessible={false}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[{ overflow: "hidden" }, labelStyle]}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    color,
                    fontSize: 12.5,
                    lineHeight: 18,
                    fontFamily: typography.strong,
                    textAlign: "center",
                  }}
                >
                  {label}
                </Text>
              </Animated.View>
            </MotionPressable>
          );
        })}
      </Animated.View>
    </View>
  );
}
