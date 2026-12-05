import { useEffect, useRef, useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type ModalProps,
} from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

const sheetEasing = Easing.bezier(0.23, 1, 0.32, 1);

export function SheetModal({
  visible = true,
  onRequestClose,
  children,
  avoidKeyboard = false,
}: Pick<ModalProps, "visible" | "onRequestClose" | "children"> & {
  avoidKeyboard?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const { height } = useWindowDimensions();
  const offscreenY = Math.max(height, 400);
  const offscreenYRef = useRef(offscreenY);
  const [rendered, setRendered] = useState(visible);
  const renderedRef = useRef(visible);
  const translateY = useSharedValue(visible && !reduceMotion ? offscreenY : 0);

  useEffect(() => {
    offscreenYRef.current = offscreenY;
  }, [offscreenY]);

  useEffect(() => {
    const targetY = offscreenYRef.current;
    if (visible) {
      if (!renderedRef.current && !reduceMotion) translateY.set(targetY);
      renderedRef.current = true;
      setRendered(true);
      if (reduceMotion) {
        translateY.set(0);
        return;
      }
      translateY.set(
        withTiming(0, { duration: 260, easing: sheetEasing, reduceMotion: ReduceMotion.System }),
      );
      return;
    }
    if (!renderedRef.current) return;
    if (reduceMotion) {
      renderedRef.current = false;
      setRendered(false);
      return;
    }
    const finishClose = () => {
      renderedRef.current = false;
      setRendered(false);
    };
    translateY.set(
      withTiming(
        targetY,
        { duration: 200, easing: sheetEasing, reduceMotion: ReduceMotion.System },
        (finished) => {
          if (finished) scheduleOnRN(finishClose);
        },
      ),
    );
  }, [reduceMotion, translateY, visible]);

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.get() }],
  }));

  const requestClose = () => {
    if (!visible) return;
    onRequestClose?.({} as Parameters<NonNullable<ModalProps["onRequestClose"]>>[0]);
  };

  return (
    <Modal
      visible={rendered}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={requestClose}
    >
      <View
        accessibilityViewIsModal
        style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "transparent" }}
      >
        <Pressable accessible={false} onPress={requestClose} style={StyleSheet.absoluteFill} />
        <Animated.View
          pointerEvents="box-none"
          style={[{ flex: 1, justifyContent: "flex-end" }, sheetStyle]}
        >
          {avoidKeyboard ? (
            <KeyboardAvoidingView
              behavior="padding"
              pointerEvents="box-none"
              style={{ flex: 1, justifyContent: "flex-end" }}
            >
              {children}
            </KeyboardAvoidingView>
          ) : children}
        </Animated.View>
      </View>
    </Modal>
  );
}
