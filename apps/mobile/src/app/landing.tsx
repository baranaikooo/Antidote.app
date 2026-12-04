import { Redirect } from "expo-router";
import React from "react";
import { useAuth } from "@/lib/auth-context";
import { LandingScreen } from "@/screens/landing-screen";

export default function LandingRoute() {
  const { user } = useAuth();
  if (user) return <Redirect href="/" />;
  return <LandingScreen />;
}
