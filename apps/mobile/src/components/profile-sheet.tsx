import { X } from "lucide-react-native";
import type { ReactNode } from "react";
import {
  ScrollView,
  Text,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MotionPressable } from "@/components/motion-pressable";
import { SheetModal } from "@/components/sheet-modal";
import { useAppLocale } from "@/lib/locale-context";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";
import { Radius } from "@/theme";

export function ProfileAction({
  label,
  onPress,
  disabled,
  primary,
  sage,
  danger,
  style,
  children,
}: {
  label: string;
  onPress: (event: GestureResponderEvent) => void;
  disabled?: boolean;
  primary?: boolean;
  sage?: boolean;
  danger?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        {
          minHeight: 44,
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderRadius: Radius.pill,
          backgroundColor: primary
            ? palette.accent
            : sage
              ? palette.sage
              : palette.muted,
          opacity: disabled ? 0.5 : 1,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
        },
        style,
      ]}
    >
      {children}
      <Text
        style={{
          flexShrink: 1,
          textAlign: "center",
          color: primary
            ? palette.accentForeground
            : sage
              ? palette.sageForeground
              : danger
                ? palette.destructive
                : palette.foreground,
          fontFamily: typography.strong,
        }}
      >
        {label}
      </Text>
    </MotionPressable>
  );
}

export function ProfileSheet({
  title,
  visible,
  onClose,
  onClosed,
  closeDisabled = false,
  fullHeight = false,
  scrollKey,
  stickyHeader,
  children,
}: {
  title: string;
  visible: boolean;
  onClose: () => void;
  onClosed: () => void;
  closeDisabled?: boolean;
  fullHeight?: boolean;
  scrollKey?: string;
  stickyHeader?: ReactNode;
  children: ReactNode;
}) {
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
  const insets = useSafeAreaInsets();
  return (
    <SheetModal
      visible={visible}
      onClosed={onClosed}
      avoidKeyboard={fullHeight}
      onRequestClose={() => {
        if (!closeDisabled) onClose();
      }}
    >
      <View
        style={{
          backgroundColor: palette.surface,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          borderCurve: "continuous",
          maxHeight: "88%",
          height: fullHeight ? "88%" : undefined,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingTop: 14,
            paddingBottom: 10,
            paddingHorizontal: 18,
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
            accessibilityLabel={t("Zavrieť", "Zavřít", "Close")}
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
        {stickyHeader && (
          <View
            style={{
              paddingHorizontal: 16,
              paddingTop: 2,
              paddingBottom: 12,
              borderBottomWidth: 1,
              borderBottomColor: palette.border,
              gap: 10,
            }}
          >
            {stickyHeader}
          </View>
        )}
        <ScrollView
          key={scrollKey}
          style={fullHeight ? { flex: 1 } : undefined}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{
            padding: 16,
            paddingTop: stickyHeader ? 14 : 6,
            paddingBottom: insets.bottom + 18,
            gap: 14,
          }}
        >
          {children}
        </ScrollView>
      </View>
    </SheetModal>
  );
}
