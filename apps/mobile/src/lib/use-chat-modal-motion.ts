import { useLayoutEffect, useRef } from "react";
import {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

const enter = { duration: 300, easing: Easing.bezier(0.16, 1, 0.3, 1) };
const exit = { duration: 180, easing: Easing.bezier(0.4, 0, 0.8, 0.55) };

export function useChatModalMotion(visible: boolean, onClose: () => void) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(reduceMotion ? 1 : 0);
  const closeRequest = useRef<object | null>(null);

  useLayoutEffect(() => {
    progress.set(reduceMotion ? 1 : 0);
    return () => {
      closeRequest.current = null;
      cancelAnimation(progress);
    };
  }, [progress, reduceMotion, visible]);

  const onShow = () => {
    if (visible && !closeRequest.current) {
      progress.set(withTiming(1, { ...enter, reduceMotion: ReduceMotion.System }));
    }
  };

  const dismiss = (afterClose?: () => void) => {
    if (!visible || closeRequest.current) return;
    const request = {};
    closeRequest.current = request;
    const finish = () => {
      if (closeRequest.current !== request) return;
      onClose();
      afterClose?.();
    };
    if (reduceMotion) {
      finish();
      return;
    }
    progress.set(withTiming(0, { ...exit, reduceMotion: ReduceMotion.System }, (finished) => {
      if (finished) scheduleOnRN(finish);
    }));
  };

  return { progress, onShow, dismiss };
}
