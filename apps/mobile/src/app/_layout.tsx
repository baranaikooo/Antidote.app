import * as Sentry from "@sentry/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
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
  const reduceMotion = useReducedMotion();
  const entryAnimation = reduceMotion ? "none" : "slide_from_right";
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
          <AppThemeProvider>
            <AuthProvider>
              <AppUpdatesProvider>
                <StartupPermissions>
                  <RootNavigator />
                </StartupPermissions>
              </AppUpdatesProvider>
            </AuthProvider>
          </AppThemeProvider>
        </QueryClientProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

export default Sentry.wrap(RootLayout);
