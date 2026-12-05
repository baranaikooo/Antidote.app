import { Modal, View, type ModalProps } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

export function SheetModal({
  visible = true,
  onRequestClose,
  children,
}: Pick<ModalProps, "visible" | "onRequestClose" | "children">) {
  const reduceMotion = useReducedMotion();

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduceMotion ? "none" : "slide"}
      onRequestClose={onRequestClose}
    >
      <View
        accessibilityViewIsModal
        style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(21, 18, 20, 0.24)" }}
      >
        {children}
      </View>
    </Modal>
  );
}
