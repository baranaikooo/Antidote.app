import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { AudioLines, CircleUserRound, MessagesSquare } from "lucide-react-native";
import React, { use } from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, { interpolate, useAnimatedStyle } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { MotionPressable } from "@/components/motion-pressable";
import { DockScrollContext } from "@/lib/dock-scroll";
import { useHaptic } from "@/lib/haptics";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";

const TABS = {
  index: { label: "Spojenia", icon: AudioLines },
  messages: { label: "Správy", icon: MessagesSquare },
  profile: { label: "Profil", icon: CircleUserRound },
} as const;

export function GlassDock({
  state,
  emitter,
  navigateToTab,
  insets,
  unread,
}: BottomTabBarProps & { unread: number }) {
  const { palette, isDark } = useAppTheme();
  const { progress: keyboardProgress } = useReanimatedKeyboardAnimation();
  const { fontScale } = useWindowDimensions();
  const haptic = useHaptic();
  const nativeGlass = process.env.EXPO_OS === "ios" && isLiquidGlassAvailable();
  const progress = use(DockScrollContext)?.[state.routes[state.index].name as keyof typeof TABS];
  const keyboardHideStyle = useAnimatedStyle(() => {
    const hidden = keyboardProgress.get() > 0;
    return {
      opacity: hidden ? 0 : 1,
      transform: [{ translateY: hidden ? 200 : 0 }],
    };
  });
  const dockStyle = useAnimatedStyle(() => {
    const value = progress?.get() ?? 0;
    return {
      width: `${interpolate(value, [0, 1], [100, 79])}%`,
      maxWidth: interpolate(value, [0, 1], [360, 268]),
      height: interpolate(value, [0, 1], [58 + labelHeight, 54]),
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

  const labelHeight = 18 * Math.max(fontScale, 1);

  return (
    <Animated.View
      accessibilityRole="tablist"
      accessibilityLabel="Hlavná navigácia"
      pointerEvents="box-none"
      style={[
        {
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          paddingLeft: Math.max(insets.left, 20),
          paddingRight: Math.max(insets.right, 20),
          paddingBottom: Math.max(12, insets.bottom + 6),
          alignItems: "center",
        },
        keyboardHideStyle,
      ]}
    >
      <Animated.View
        style={[{
          padding: 3,
          gap: 2,
          flexDirection: "row",
          alignItems: "stretch",
          borderWidth: 1,
          borderColor: palette.glassBorder,
          borderRadius: 999,
          boxShadow: isDark ? "0 4px 16px -8px #000c" : "0 4px 16px -8px #1d191645",
        }, dockStyle]}
      >
        {nativeGlass ? (
          <GlassView
            pointerEvents="none"
            glassEffectStyle="regular"
            colorScheme={isDark ? "dark" : "light"}
            style={[StyleSheet.absoluteFill, { borderRadius: 999 }]}
          />
        ) : (
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { borderRadius: 999, overflow: "hidden" }]}
          >
            <Svg width="100%" height="100%">
              <Defs>
                <LinearGradient id="glass" x1="0%" y1="0%" x2="0%" y2="100%">
                  <Stop offset="0%" stopColor={isDark ? "#201b1e" : "#fdfcfa"} stopOpacity={0.88} />
                  <Stop
                    offset="100%"
                    stopColor={isDark ? "#1a1619" : "#f8f5f1"}
                    stopOpacity={0.84}
                  />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill="url(#glass)" />
            </Svg>
          </View>
        )}
        {state.routes.map((route, index) => {
          const tab = TABS[route.name as keyof typeof TABS];
          if (!tab) return null;
          const { label, icon: Icon } = tab;
          const active = state.index === index;
          const color = active && !isDark ? palette.accent : palette.foreground;
          const badge = route.name === "messages" ? unread : 0;
          return (
            <MotionPressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={badge ? label + ", neprečítané: " + badge : label}
              onPress={() => {
                const event = emitter.emit({
                  type: "tabPress",
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!active && !event.defaultPrevented) {
                  haptic("tap");
                  navigateToTab(route.key);
                }
              }}
              onLongPress={() => emitter.emit({ type: "tabLongPress", target: route.key })}
              style={{
                flex: 1,
                minHeight: 44,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: active ? palette.glassBorder : "transparent",
                backgroundColor: active ? palette.muted : "transparent",
                alignItems: "center",
                justifyContent: "center",
                paddingHorizontal: 4,
              }}
            >
              <View
                style={{ width: 32, height: 24, alignItems: "center", justifyContent: "center" }}
              >
                <Icon size={22} strokeWidth={2.25} color={color} />
                {badge > 0 && (
                  <View
                    style={{
                      position: "absolute",
                      top: -4,
                      right: -9,
                      minWidth: 19,
                      borderWidth: 1.5,
                      borderColor: palette.card,
                      borderRadius: 999,
                      backgroundColor: palette.accent,
                      paddingHorizontal: 4,
                      alignItems: "center",
                    }}
                  >
                    <Text
                      style={{
                        color: palette.accentForeground,
                        fontFamily: typography.title,
                        fontSize: 12,
                        lineHeight: 16,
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
    </Animated.View>
  );
}
