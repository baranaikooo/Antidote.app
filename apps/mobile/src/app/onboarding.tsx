import { Redirect } from "expo-router";
import React from "react";
import { useAuth } from "@/lib/auth-context";
import { OnboardingScreen } from "@/screens/onboarding-screen";

export default function OnboardingRoute() {
  const { ready, user, profileLoaded, profile, profileLoadFailed } = useAuth();
  if (user && profileLoadFailed && !profileLoaded) return <Redirect href="/" />;
  if (!ready || !profileLoaded) return null;
  if (!user) return <Redirect href="/landing" />;
  if (profile?.topPriority) return <Redirect href="/(tabs)" />;
  return <OnboardingScreen key={user.id} userId={user.id} />;
}
