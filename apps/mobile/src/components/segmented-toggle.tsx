import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import Animated, {
  ReduceMotion,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useAppTheme } from "@/lib/theme-context";
import { Radius } from "@/theme";
import { typography } from "@/typography";

const SEGMENT_SPRING = {
  stiffness: 520,
  damping: 34,
  mass: 0.45,
  reduceMotion: ReduceMotion.System,
} as const;

const DIGIT_SPRING = {
  stiffness: 280,
  damping: 18,
  mass: 0.3,
  reduceMotion: ReduceMotion.System,
} as const;

const DIGITS = [0, 1, 2, 3, 4, 5] as const;

export function SegmentedToggle({
  options,
  selectedIndex,
  onSelect,
  activeBackgrounds,
  activeForegrounds,
  height = 44,
  fontSize = 14,
  compact = false,
  accessibilityPrefix,
}: {
  options: readonly [string, string];
  selectedIndex: 0 | 1;
  onSelect: (index: 0 | 1) => void;
  activeBackgrounds?: readonly [string, string];
  activeForegrounds?: readonly [string, string];
  height?: number;
  fontSize?: number;
  compact?: boolean;
  accessibilityPrefix?: string;
}) {
  const { palette } = useAppTheme();
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const progress = useSharedValue<number>(selectedIndex);

  useEffect(() => {
    if (reduceMotion) {
      progress.value = selectedIndex;
    } else {
      progress.value = withSpring(selectedIndex, SEGMENT_SPRING);
    }
  }, [progress, reduceMotion, selectedIndex]);

  const onLayout = (event: LayoutChangeEvent) => {
    const measured = event.nativeEvent.layout.width;
    if (measured > 0 && Math.abs(measured - width) > 0.5) setWidth(measured);
  };

  const thumbWidth = width > 0 ? (width - 6) / 2 : 0;
  const radius = compact ? Radius.sm : Radius.md;
  const thumbRadius = compact ? Math.max(6, radius - 2) : Math.max(8, radius - 2);
  const bg0 = activeBackgrounds?.[0] ?? palette.foreground;
  const bg1 = activeBackgrounds?.[1] ?? palette.foreground;
  const activeFg = activeForegrounds?.[selectedIndex] ?? palette.background;

  const thumbStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [bg0, bg1]),
    transform: [{ translateX: progress.value * thumbWidth }],
  }));

  const invertedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -progress.value * thumbWidth }],
  }));

  const labelStyle = {
    fontSize,
    fontFamily: typography.strong,
    textAlign: "center" as const,
  };

  return (
    <View
      onLayout={onLayout}
      accessibilityRole="tablist"
      style={{
        height,
        borderRadius: radius,
        backgroundColor: palette.muted,
        padding: 3,
        justifyContent: "center",
      }}
    >
      {/* Base muted labels */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { flexDirection: "row", padding: 3 }]}>
        {options.map((label, index) => (
          <View
            key={`base-${index}`}
            style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 }}
          >
            <Text numberOfLines={1} style={[labelStyle, { color: palette.foreground }]}>
              {label}
            </Text>
          </View>
        ))}
      </View>

      {/* Sliding thumb with counter-moving inverted labels clipped inside */}
      {thumbWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              top: 3,
              bottom: 3,
              left: 3,
              width: thumbWidth,
              borderRadius: thumbRadius,
              overflow: "hidden",
            },
            thumbStyle,
          ]}
        >
          <Animated.View
            style={[
              {
                width: width - 6,
                height: "100%",
                flexDirection: "row",
              },
              invertedStyle,
            ]}
          >
            {options.map((label, index) => (
              <View
                key={`inv-${index}`}
                style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 }}
              >
                <Text numberOfLines={1} style={[labelStyle, { color: activeFg }]}>
                  {label}
                </Text>
              </View>
            ))}
          </Animated.View>
        </Animated.View>
      )}

      {/* Interactive hit layer */}
      <View style={[StyleSheet.absoluteFill, { flexDirection: "row", padding: 3 }]}>
        {options.map((label, index) => {
          const idx = index as 0 | 1;
          const selected = selectedIndex === idx;
          return (
            <Pressable
              key={`hit-${index}`}
              accessibilityRole="button"
              accessibilityLabel={accessibilityPrefix ? `${accessibilityPrefix}: ${label}` : label}
              accessibilityState={{ selected }}
              onPress={() => onSelect(idx)}
              style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
            />
          );
        })}
      </View>
    </View>
  );
}

export function SlidingDigit({
  value,
  color,
  fontSize = 13,
  lineHeight = 17,
}: {
  value: number;
  color: string;
  fontSize?: number;
  lineHeight?: number;
}) {
  const reduceMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(5, Math.round(value)));
  const anim = useSharedValue(clamped);

  useEffect(() => {
    if (reduceMotion) {
      anim.value = clamped;
    } else {
      anim.value = withSpring(clamped, DIGIT_SPRING);
    }
  }, [anim, clamped, reduceMotion]);

  const columnStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -anim.value * lineHeight }],
  }));

  return (
    <View
      style={{
        height: lineHeight,
        minWidth: fontSize * 0.68,
        overflow: "hidden",
        alignItems: "center",
      }}
    >
      <Animated.View style={columnStyle}>
        {DIGITS.map((digit) => (
          <Text
            key={digit}
            style={{
              height: lineHeight,
              lineHeight,
              fontSize,
              color,
              fontFamily: typography.strong,
              fontVariant: ["tabular-nums"],
              textAlign: "center",
            }}
          >
            {digit}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}
