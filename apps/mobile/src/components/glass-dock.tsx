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
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { MotionPressable } from "@/components/motion-pressable";
import { dockLayout } from "@/lib/dock-layout";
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
  const { isDark } = useAppTheme();
  const ink = isDark ? "#fff" : "#101114";
  const rim = isDark ? "#ffffff45" : "#10111426";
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
      accessibilityLabel="Hlavná navigácia"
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
      <Animated.View
        style={[
          {
            padding: 3,
            flexDirection: "row",
            alignItems: "stretch",
            borderWidth: 1,
            borderColor: rim,
            borderRadius: 999,
            boxShadow: isDark ? "0 6px 20px -5px #000a" : "0 6px 20px -5px #10111435",
          },
          dockStyle,
        ]}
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
                  <Stop offset="0%" stopColor={isDark ? "#48494c" : "#ffffff"} stopOpacity={0.96} />
                  <Stop offset="44%" stopColor={isDark ? "#222326" : "#f7f8fa"} stopOpacity={0.9} />
                  <Stop
                    offset="100%"
                    stopColor={isDark ? "#17181b" : "#e4e6ea"}
                    stopOpacity={0.95}
                  />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill="url(#glass)" />
            </Svg>
            <View
              style={[
                StyleSheet.absoluteFill,
                {
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: isDark ? "#ffffff12" : "#ffffff90",
                  borderTopColor: isDark ? "#ffffff50" : "#fff",
                },
              ]}
            />
          </View>
        )}
        <View pointerEvents="none" style={{ position: "absolute", inset: 3 }}>
          <Animated.View
            style={[
              {
                width: `${100 / state.routes.length}%`,
                height: "100%",
                borderRadius: 999,
                backgroundColor: isDark ? "#ffffff24" : "#ffffffc9",
                borderWidth: 1,
                borderColor: isDark ? "#ffffff30" : "#1416201c",
                borderTopColor: isDark ? "#ffffff70" : "#fff",
                boxShadow: "0 2px 6px #00000023",
              },
              indicatorStyle,
            ]}
          />
        </View>
        {state.routes.map((route, index) => {
          const tab = TABS[route.name as keyof typeof TABS];
          if (!tab) return null;
          const { label, icon: Icon } = tab;
          const active = state.index === index;
          const color = active ? ink : isDark ? "#dedfe2" : "#424348";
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
                  haptic("tick");
                  navigateToTab(route.key);
                }
              }}
              onLongPress={() => emitter.emit({ type: "tabLongPress", target: route.key })}
              style={{
                flex: 1,
                minHeight: 44,
                borderRadius: 999,
                alignItems: "center",
                justifyContent: "center",
                paddingHorizontal: 4,
              }}
            >
              <View
                style={{ width: 32, height: 24, alignItems: "center", justifyContent: "center" }}
              >
                <Icon size={22} strokeWidth={active ? 2.6 : 2} color={color} />
                {badge > 0 && (
                  <View
                    style={{
                      position: "absolute",
                      top: -4,
                      right: -9,
                      minWidth: 19,
                      borderWidth: 1.5,
                      borderColor: rim,
                      borderRadius: 999,
                      backgroundColor: isDark ? "#fffffff2" : "#101114e6",
                      paddingHorizontal: 4,
                      alignItems: "center",
                    }}
                  >
                    <Text
                      style={{
                        color: isDark ? "#101114" : "#fff",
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
    </View>
  );
}
