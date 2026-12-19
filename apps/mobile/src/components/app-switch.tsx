import { useEffect } from "react";
import { Pressable } from "react-native";
import Animated, {
  interpolateColor,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useAppTheme } from "@/lib/theme-context";
import { Radius } from "@/theme";

type AppSwitchProps = {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  accessibilityLabel: string;
};

const TRACK_WIDTH = 50;
const TRACK_HEIGHT = 30;
const THUMB_SIZE = 24;
const TRACK_PADDING = 2;
const THUMB_TRAVEL = TRACK_WIDTH - TRACK_PADDING * 2 - THUMB_SIZE - 2;

export function AppSwitch({
  value,
  onValueChange,
  disabled = false,
  accessibilityLabel,
}: AppSwitchProps) {
  const { palette } = useAppTheme();
  const progress = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    progress.value = withTiming(value ? 1 : 0, {
      duration: 170,
      reduceMotion: ReduceMotion.System,
    });
  }, [progress, value]);

  const offTrack = palette.secondary;
  const onTrack = palette.accent;
  const offBorder = palette.inkBorder;
  const onBorder = palette.accent;
  const offThumb = palette.dark ? palette.mutedForeground : palette.surface;
  const onThumb = palette.accentForeground;

  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [offTrack, onTrack]),
    borderColor: interpolateColor(progress.value, [0, 1], [offBorder, onBorder]),
  }));

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: progress.value * THUMB_TRAVEL }],
    backgroundColor: interpolateColor(progress.value, [0, 1], [offThumb, onThumb]),
  }));

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={() => onValueChange(!value)}
      style={{
        minHeight: 48,
        minWidth: TRACK_WIDTH,
        justifyContent: "center",
        alignItems: "center",
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Animated.View
        style={[
          {
            width: TRACK_WIDTH,
            height: TRACK_HEIGHT,
            borderRadius: Radius.pill,
            borderWidth: 1,
            padding: TRACK_PADDING,
            justifyContent: "center",
          },
          trackStyle,
        ]}
      >
        <Animated.View
          style={[
            {
              width: THUMB_SIZE,
              height: THUMB_SIZE,
              borderRadius: THUMB_SIZE / 2,
              borderWidth: value ? 0 : 1,
              borderColor: palette.border,
              boxShadow: "0 1px 3px rgba(0,0,0,0.18)",
            },
            thumbStyle,
          ]}
        />
      </Animated.View>
    </Pressable>
  );
}
