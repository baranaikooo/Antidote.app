import * as Sentry from "@sentry/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import * as Notifications from "expo-notifications";
import { Stack, useRouter } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import React, { useEffect } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { useReducedMotion } from "react-native-reanimated";
import { OfflineBanner } from "@/components/offline-banner";
import { ForegroundMessageAlert } from "@/components/foreground-message-alert";
import { UpdateNotice } from "@/components/update-notice";
import { AppUpdatesProvider } from "@/lib/app-updates";
import { StartupPermissions } from "@/lib/startup-permissions";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { initMobileSentry } from "@/lib/sentry";
import { AppLocaleProvider } from "@/lib/locale-context";
import { AppThemeProvider, useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";
import displayFont from "../../assets/fonts/BricolageGrotesque-700.ttf";
import titleFont from "../../assets/fonts/BricolageGrotesque-800.ttf";
import bodyFont from "../../assets/fonts/DMSans-400.ttf";
import emphasisFont from "../../assets/fonts/DMSans-600.ttf";
import strongFont from "../../assets/fonts/DMSans-700.ttf";

initMobileSentry();
void SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
    },
  },
});

function RootNavigator() {
  const { palette, isDark } = useAppTheme();
  const { ready, user } = useAuth();
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const entryAnimation = reduceMotion ? "none" : "fade";
  const [fontsLoaded, fontError] = useFonts({
    [typography.display]: displayFont,
    [typography.title]: titleFont,
    [typography.body]: bodyFont,
    [typography.emphasis]: emphasisFont,
    [typography.strong]: strongFont,
  });

  useEffect(() => {
    if (ready && (fontsLoaded || fontError)) {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontError, fontsLoaded, ready]);

  useEffect(() => {
    if (!ready || !user?.id) return;
    const openTarget = (response: Notifications.NotificationResponse | null) => {
      const data = response?.notification.request.content.data as
        | { match_id?: unknown; antidote_kind?: unknown }
        | undefined;
      if (typeof data?.match_id === "string" && data.match_id) {
        router.push(`/thread/${data.match_id}`);
      } else if (data?.antidote_kind) {
        router.navigate("/(tabs)/messages");
      }
    };
    void Notifications.getLastNotificationResponseAsync()
      .then((last) => openTarget(last))
      .catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(openTarget);
    return () => sub.remove();
  }, [ready, router, user?.id]);

  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <StatusBar style={isDark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: palette.background },
          animation: reduceMotion ? "none" : "slide_from_right",
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="landing" options={{ animation: entryAnimation }} />
        <Stack.Screen name="onboarding" options={{ animation: entryAnimation }} />
        <Stack.Screen name="(tabs)" options={{ animation: entryAnimation }} />
        <Stack.Screen name="thread/[id]" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="legal/[doc]" options={{ presentation: "modal" }} />
      </Stack>
      <OfflineBanner />
      <UpdateNotice />
      {user && <ForegroundMessageAlert key={user.id} userId={user.id} />}
    </View>
  );
}

function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <QueryClientProvider client={queryClient}>
          <AppLocaleProvider>
            <AppThemeProvider>
              <AuthProvider>
                <AppUpdatesProvider>
                  <StartupPermissions>
                    <RootNavigator />
                  </StartupPermissions>
                </AppUpdatesProvider>
              </AuthProvider>
            </AppThemeProvider>
          </AppLocaleProvider>
        </QueryClientProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

export default Sentry.wrap(RootLayout);
