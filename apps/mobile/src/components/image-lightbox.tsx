import { Image, type ImageSource } from "expo-image";
import { X } from "lucide-react-native";
import React, { useEffect } from "react";
import { Modal, Pressable, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;

export function ImageLightbox({
  source,
  onClose,
}: {
  source: ImageSource | null;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);

  useEffect(() => {
    scale.set(1);
    savedScale.set(1);
    translateX.set(0);
    translateY.set(0);
    savedX.set(0);
    savedY.set(0);
  }, [savedScale, savedX, savedY, scale, source, translateX, translateY]);

  const clampOffset = (value: number, currentScale: number, axisSize: number) => {
    "worklet";
    const maxOffset = Math.max(0, ((currentScale - 1) * axisSize) / 2);
    return Math.min(maxOffset, Math.max(-maxOffset, value));
  };

  const pinch = Gesture.Pinch()
    .onUpdate((event) => {
      "worklet";
      const next = Math.min(MAX_SCALE, Math.max(1, savedScale.get() * event.scale));
      scale.set(next);
      translateX.set(clampOffset(translateX.get(), next, width));
      translateY.set(clampOffset(translateY.get(), next, height));
    })
    .onEnd(() => {
      "worklet";
      const next = Math.min(MAX_SCALE, Math.max(1, scale.get()));
      savedScale.set(next);
      if (next <= 1.02) {
        scale.set(withTiming(1));
        savedScale.set(1);
        translateX.set(withTiming(0));
        translateY.set(withTiming(0));
        savedX.set(0);
        savedY.set(0);
      } else {
        const cx = clampOffset(translateX.get(), next, width);
        const cy = clampOffset(translateY.get(), next, height);
        translateX.set(withTiming(cx));
        translateY.set(withTiming(cy));
        savedX.set(cx);
        savedY.set(cy);
      }
    });

  const pan = Gesture.Pan()
    .onUpdate((event) => {
      "worklet";
      const currentScale = scale.get();
      if (currentScale <= 1.02) return;
      translateX.set(clampOffset(savedX.get() + event.translationX, currentScale, width));
      translateY.set(clampOffset(savedY.get() + event.translationY, currentScale, height));
    })
    .onEnd(() => {
      "worklet";
      savedX.set(translateX.get());
      savedY.set(translateY.get());
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      "worklet";
      if (scale.get() > 1.05) {
        scale.set(withTiming(1));
        savedScale.set(1);
        translateX.set(withTiming(0));
        translateY.set(withTiming(0));
        savedX.set(0);
        savedY.set(0);
      } else {
        scale.set(withTiming(DOUBLE_TAP_SCALE));
        savedScale.set(DOUBLE_TAP_SCALE);
      }
    });

  const gesture = Gesture.Simultaneous(pinch, pan, doubleTap);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.get() },
      { translateY: translateY.get() },
      { scale: scale.get() },
    ],
  }));

  if (!source) return null;

  return (
    <Modal
      visible
      transparent
      statusBarTranslucent
      animationType="fade"
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: "rgba(0, 0, 0, 0.96)" }}>
        <View
          accessibilityViewIsModal
          style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Zavrieť fotku"
            hitSlop={10}
            onPress={onClose}
            style={{
              position: "absolute",
              top: insets.top + 12,
              right: 14,
              zIndex: 20,
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: "rgba(255, 255, 255, 0.16)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <X size={20} color="#ffffff" />
          </Pressable>
          <GestureDetector gesture={gesture}>
            <Animated.View
              style={[
                {
                  width: "100%",
                  height: "100%",
                  alignItems: "center",
                  justifyContent: "center",
                },
                animatedStyle,
              ]}
            >
              <Image
                accessibilityLabel="Fotka"
                source={source}
                cachePolicy={source.cacheKey ? "memory-disk" : "none"}
                style={{ width: "100%", height: "100%" }}
                contentFit="contain"
              />
            </Animated.View>
          </GestureDetector>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}
