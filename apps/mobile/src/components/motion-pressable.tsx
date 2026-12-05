import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const pressEasing = Easing.bezier(0.23, 1, 0.32, 1);

export function MotionPressable({
  style,
  ...props
}: Omit<PressableProps, "style" | "onPressIn" | "onPressOut"> & { style?: StyleProp<ViewStyle> }) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const pressedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  return (
    <AnimatedPressable
      {...props}
      style={[style, reduceMotion ? undefined : pressedStyle]}
      onPressIn={() => {
        if (!reduceMotion) {
          scale.set(
            withTiming(0.97, { duration: 100, easing: pressEasing, reduceMotion: ReduceMotion.System }),
          );
        }
      }}
      onPressOut={() => {
        if (!reduceMotion) {
          scale.set(
            withTiming(1, { duration: 150, easing: pressEasing, reduceMotion: ReduceMotion.System }),
          );
        }
      }}
    />
  );
}
