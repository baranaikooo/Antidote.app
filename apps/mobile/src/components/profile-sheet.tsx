import { X } from "lucide-react-native";
import type { ReactNode } from "react";
import { Modal, ScrollView, Text, View, type GestureResponderEvent } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MotionPressable } from "@/components/motion-pressable";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";

export function ProfileAction({
  label,
  onPress,
  disabled,
  primary,
  danger,
  children,
}: {
  label: string;
  onPress: (event: GestureResponderEvent) => void;
  disabled?: boolean;
  primary?: boolean;
  danger?: boolean;
  children?: ReactNode;
}) {
  const { palette } = useAppTheme();
  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 44,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: primary ? palette.accent : palette.muted,
        opacity: disabled ? 0.5 : 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
      }}
    >
      {children}
      <Text
        style={{
          color: primary
            ? palette.accentForeground
            : danger
              ? palette.destructive
              : palette.foreground,
          fontWeight: "700",
        }}
      >
        {label}
      </Text>
    </MotionPressable>
  );
}

export function ProfileSheet({
  title,
  onClose,
  closeDisabled = false,
  children,
}: {
  title: string;
  onClose: () => void;
  closeDisabled?: boolean;
  children: ReactNode;
}) {
  const { palette } = useAppTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  return (
    <Modal
      visible
      animationType={reduceMotion ? "none" : "slide"}
      transparent
      onRequestClose={() => {
        if (!closeDisabled) onClose();
      }}
    >
      <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "#0007" }}>
        <View
          accessibilityViewIsModal
          style={{
            backgroundColor: palette.surface,
            borderTopLeftRadius: 26,
            borderTopRightRadius: 26,
            maxHeight: "88%",
            borderWidth: 1,
            borderColor: palette.glassBorder,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingVertical: 8,
              paddingHorizontal: 16,
            }}
          >
            <Text
              accessibilityRole="header"
              style={{
                flex: 1,
                color: palette.foreground,
                fontSize: 20,
                fontFamily: typography.display,
              }}
            >
              {title}
            </Text>
            <MotionPressable
              accessibilityRole="button"
              accessibilityLabel="Zavrieť"
              accessibilityState={{ disabled: closeDisabled }}
              disabled={closeDisabled}
              onPress={onClose}
              style={{
                width: 44,
                height: 44,
                justifyContent: "center",
                alignItems: "center",
                borderRadius: 22,
                backgroundColor: palette.muted,
                opacity: closeDisabled ? 0.5 : 1,
              }}
            >
              <X size={20} color={palette.foreground} />
            </MotionPressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{
              padding: 16,
              paddingTop: 6,
              paddingBottom: insets.bottom + 16,
              gap: 14,
            }}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
