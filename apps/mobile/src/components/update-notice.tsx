import { RefreshCw, X } from "lucide-react-native";
import React from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppUpdates } from "@/lib/app-updates";
import { useHaptic } from "@/lib/haptics";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";

export function UpdateNotice() {
  const {
    noticeKind,
    readyToReload,
    busy,
    applyUpdate,
    dismissNotice,
    androidRelease,
    showAndroidNotice,
    downloadAndroidUpdate,
    androidDownloadMessage,
  } = useAppUpdates();
  const { palette } = useAppTheme();
  const { top } = useSafeAreaInsets();
  const haptic = useHaptic();

  if (!showAndroidNotice && !noticeKind) return null;

  return (
    <View
      style={{
        position: "absolute",
        zIndex: 45,
        top: top + 12,
        left: 14,
        right: 14,
        maxWidth: 450,
        alignSelf: "center",
        backgroundColor: palette.surface,
        borderWidth: 1.5,
        borderColor: palette.glassBorder,
        borderRadius: 20,
        boxShadow: "0 8px 18px -8px #0005",
        flexDirection: "row",
        alignItems: "center",
        paddingLeft: 14,
        paddingRight: 6,
        paddingVertical: 6,
        gap: 8,
      }}
    >
      <RefreshCw size={18} color={palette.accentInk} />
      <Text
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
        style={{
          color: palette.foreground,
          fontFamily: typography.strong,
          flex: 1,
          paddingVertical: 6,
        }}
      >
        {showAndroidNotice
          ? androidDownloadMessage || `Dostupná je verzia ${androidRelease?.name}.`
          : noticeKind === "available"
            ? "K dispozícii je nová verzia."
            : "Aplikácia bola aktualizovaná."}
      </Text>
      {(showAndroidNotice || (noticeKind === "available" && readyToReload)) && (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => {
            haptic("medium");
            void (showAndroidNotice ? downloadAndroidUpdate() : applyUpdate());
          }}
          style={{ minHeight: 44, paddingHorizontal: 10, justifyContent: "center" }}
        >
          {busy ? (
            <ActivityIndicator size="small" color={palette.accentInk} />
          ) : (
            <Text style={{ color: palette.accentInk, fontFamily: typography.strong }}>
              {showAndroidNotice ? "Stiahnuť" : "Obnoviť"}
            </Text>
          )}
        </Pressable>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Zavrieť oznámenie"
        disabled={busy}
        onPress={() => {
          haptic("tap");
          dismissNotice();
        }}
        style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
      >
        <X size={18} color={palette.mutedForeground} />
      </Pressable>
    </View>
  );
}

export function AppUpdateSettings() {
  const {
    installedDetail,
    readyToReload,
    busy,
    statusMessage,
    checkNow,
    applyUpdate,
    androidRelease,
    downloadAndroidUpdate,
  } = useAppUpdates();
  const { palette } = useAppTheme();
  const haptic = useHaptic();

  return (
    <View style={{ gap: 10 }}>
      <View
        style={{
          minHeight: 44,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <Text style={{ color: palette.foreground, fontWeight: "600" }}>Verzia aplikácie</Text>
        <Text selectable style={{ color: palette.mutedForeground }}>
          {installedDetail}
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => {
          haptic("tap");
          void (androidRelease
            ? downloadAndroidUpdate()
            : readyToReload
              ? applyUpdate()
              : checkNow());
        }}
        style={{
          minHeight: 48,
          borderRadius: 999,
          paddingHorizontal: 16,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          backgroundColor: androidRelease || readyToReload ? palette.accent : palette.muted,
          opacity: busy ? 0.7 : 1,
        }}
      >
        {busy ? (
          <ActivityIndicator
            size="small"
            color={androidRelease || readyToReload ? palette.accentForeground : palette.foreground}
          />
        ) : (
          <RefreshCw
            size={16}
            color={androidRelease || readyToReload ? palette.accentForeground : palette.foreground}
          />
        )}
        <Text
          style={{
            color: androidRelease || readyToReload ? palette.accentForeground : palette.foreground,
            fontWeight: "700",
          }}
        >
          {androidRelease
            ? "Stiahnuť aktualizáciu"
            : readyToReload
              ? "Obnoviť na novú verziu"
              : "Skontrolovať aktualizácie"}
        </Text>
      </Pressable>

      {!!statusMessage && (
        <Text
          selectable
          accessibilityLiveRegion="polite"
          style={{ color: palette.mutedForeground, fontSize: 13 }}
        >
          {statusMessage}
        </Text>
      )}
    </View>
  );
}
