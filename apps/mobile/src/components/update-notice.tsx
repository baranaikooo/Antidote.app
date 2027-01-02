import { RefreshCw, X } from "lucide-react-native";
import React from "react";
import { ActivityIndicator, Pressable, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppUpdates } from "@/lib/app-updates";
import { useHaptic } from "@/lib/haptics";
import { useAppLocale } from "@/lib/locale-context";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";
import { Radius } from "@/theme";

export function UpdateNotice() {
  const {
    noticeKind,
    busy,
    applyUpdate,
    dismissNotice,
    androidRelease,
    showAndroidNotice,
    downloadAndroidUpdate,
    androidDownloadMessage,
  } = useAppUpdates();
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
  const { top } = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const stackAction = fontScale >= 1.5;
  const haptic = useHaptic();

  if (!showAndroidNotice && !noticeKind) return null;

  const message = showAndroidNotice
    ? androidDownloadMessage ||
      t(
        `Dostupná je verzia ${androidRelease?.name}.`,
        `Dostupná je verze ${androidRelease?.name}.`,
        `Version ${androidRelease?.name} is available.`,
      )
    : noticeKind === "available"
      ? t(
          "K dispozícii je nová verzia.",
          "K dispozici je nová verze.",
          "A new version is available.",
        )
      : t(
          "Aplikácia bola aktualizovaná.",
          "Aplikace byla aktualizována.",
          "App updated.",
        );
  const hasAction = showAndroidNotice || noticeKind === "available";
  const actionLabel = showAndroidNotice
    ? t("Stiahnuť", "Stáhnout", "Download")
    : t("Obnoviť", "Obnovit", "Reload");

  return (
    <View
      style={{
        backgroundColor: palette.background,
        paddingTop: top + 8,
        paddingBottom: 4,
        paddingHorizontal: 14,
        zIndex: 45,
      }}
    >
      <View
        style={{
          width: "100%",
          maxWidth: 450,
          alignSelf: "center",
          backgroundColor: palette.surface,
          borderWidth: 1.5,
          borderColor: palette.glassBorder,
          borderRadius: Radius.lg,
          boxShadow: "0 8px 18px -8px #0005",
          paddingLeft: 14,
          paddingRight: 4,
          paddingVertical: 4,
          gap: stackAction ? 2 : 0,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <RefreshCw size={18} color={palette.accentInk} />
          <Text
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
            style={{
              color: palette.foreground,
              fontFamily: typography.strong,
              flex: 1,
              flexShrink: 1,
              paddingVertical: 6,
            }}
          >
            {message}
          </Text>
          {!stackAction && hasAction && (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy }}
              disabled={busy}
              onPress={() => {
                haptic("medium");
                void (showAndroidNotice ? downloadAndroidUpdate() : applyUpdate());
              }}
              style={{ minHeight: 48, paddingHorizontal: 10, justifyContent: "center" }}
            >
              <Text
                style={{
                  color: palette.accentInk,
                  fontFamily: typography.strong,
                  opacity: busy ? 0.6 : 1,
                }}
              >
                {actionLabel}
              </Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Zavrieť oznámenie", "Zavřít oznámení", "Dismiss notice")}
            onPress={() => {
              haptic("tap");
              dismissNotice();
            }}
            style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
          >
            <X size={18} color={palette.mutedForeground} />
          </Pressable>
        </View>
        {stackAction && hasAction && (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ busy }}
            disabled={busy}
            onPress={() => {
              haptic("medium");
              void (showAndroidNotice ? downloadAndroidUpdate() : applyUpdate());
            }}
            style={{
              minHeight: 48,
              alignSelf: "flex-start",
              paddingLeft: 26,
              paddingRight: 12,
              justifyContent: "center",
            }}
          >
            <Text
              style={{
                color: palette.accentInk,
                fontFamily: typography.strong,
                opacity: busy ? 0.6 : 1,
              }}
            >
              {actionLabel}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

export function AppUpdateSettings() {
  const {
    installedVersion,
    readyToReload,
    busy,
    statusMessage,
    checkNow,
    applyUpdate,
    androidRelease,
    downloadAndroidUpdate,
  } = useAppUpdates();
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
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
        <Text style={{ color: palette.foreground, fontFamily: typography.emphasis }}>
          {t("Verzia aplikácie", "Verze aplikace", "App version")}
        </Text>
        <Text selectable style={{ color: palette.mutedForeground }}>
          {installedVersion}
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
          borderRadius: Radius.pill,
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
            fontFamily: typography.strong,
          }}
        >
          {androidRelease
            ? t("Stiahnuť aktualizáciu", "Stáhnout aktualizaci", "Download update")
            : readyToReload
              ? t("Obnoviť na novú verziu", "Obnovit na novou verzi", "Reload to update")
              : t("Skontrolovať aktualizácie", "Zkontrolovat aktualizace", "Check for updates")}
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
