import { Redirect } from "expo-router";
import React from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { AntidoteLogo } from "@/components/antidote-logo";
import { useAuth } from "@/lib/auth-context";
import { useAppLocale } from "@/lib/locale-context";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";
import { Radius } from "@/theme";

export default function IndexGate() {
  const { ready, user, profile, profileLoaded, profileLoadFailed, refreshProfile } = useAuth();
  const { palette } = useAppTheme();
  const { t } = useAppLocale();

  if (!ready || (user && !profileLoaded)) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: palette.background,
          gap: 20,
        }}
      >
        <AntidoteLogo size={40} />
        {profileLoadFailed ? (
          <>
            <Text selectable accessibilityRole="alert" style={{ color: palette.foreground }}>
              {t(
                "Profil sa nepodarilo načítať.",
                "Profil se nepodařilo načíst.",
                "Could not load profile.",
              )}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void refreshProfile()}
              style={{
                minHeight: 48,
                paddingHorizontal: 20,
                justifyContent: "center",
                borderRadius: Radius.pill,
                backgroundColor: palette.accent,
              }}
            >
              <Text style={{ color: palette.accentForeground, fontFamily: typography.strong }}>
                {t("Skúsiť znova", "Zkusit znovu", "Try again")}
              </Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator
            accessibilityLabel={t("Načítava sa", "Načítá se", "Loading")}
            color={palette.accent}
          />
        )}
      </View>
    );
  }

  if (!user) {
    return <Redirect href="/landing" />;
  }

  if (!profile?.topPriority) {
    return <Redirect href="/onboarding" />;
  }

  return <Redirect href="/(tabs)" />;
}
