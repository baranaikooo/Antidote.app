import { useLayoutEffect, useRef, useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type ModalProps,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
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

const enterEasing = Easing.bezier(0.16, 1, 0.3, 1);
const exitEasing = Easing.bezier(0.4, 0, 0.8, 0.55);

export function SheetModal({
  visible = true,
  onRequestClose,
  children,
  avoidKeyboard = false,
  dimBackground = false,
  onClosed,
}: Pick<ModalProps, "visible" | "onRequestClose" | "children"> & {
  avoidKeyboard?: boolean;
  dimBackground?: boolean;
  onClosed?: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const { height } = useWindowDimensions();
  const offscreenY = Math.max(height, 400);
  const offscreenYRef = useRef(offscreenY);
  const [rendered, setRendered] = useState(visible);
  const renderedRef = useRef(visible);
  const onClosedRef = useRef(onClosed);
  const translateY = useSharedValue(visible && !reduceMotion ? offscreenY : 0);

  useLayoutEffect(() => {
    offscreenYRef.current = offscreenY;
    onClosedRef.current = onClosed;
  }, [offscreenY, onClosed]);

  useLayoutEffect(() => {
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
        withTiming(0, { duration: 280, easing: enterEasing, reduceMotion: ReduceMotion.System }),
      );
      return;
    }
    if (!renderedRef.current) return;
    let active = true;
    const finishClose = () => {
      if (!active) return;
      renderedRef.current = false;
      setRendered(false);
      onClosedRef.current?.();
    };
    if (reduceMotion) {
      finishClose();
      return;
    }
    translateY.set(
      withTiming(
        targetY,
        { duration: 220, easing: exitEasing, reduceMotion: ReduceMotion.System },
        (finished) => {
          if (finished) scheduleOnRN(finishClose);
        },
      ),
    );
    return () => {
      active = false;
    };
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
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View
          accessibilityViewIsModal
          style={{ flex: 1, justifyContent: "flex-end", backgroundColor: dimBackground ? "rgba(0,0,0,0.36)" : "transparent" }}
        >
          <Pressable accessible={false} onPress={requestClose} style={StyleSheet.absoluteFill} />
          <Animated.View
            pointerEvents={visible ? "box-none" : "none"}
            accessibilityElementsHidden={!visible}
            importantForAccessibility={visible ? "auto" : "no-hide-descendants"}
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
      </GestureHandlerRootView>
    </Modal>
  );
}
