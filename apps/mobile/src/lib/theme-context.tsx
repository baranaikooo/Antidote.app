import * as NavigationBar from "expo-navigation-bar";
import * as SystemUI from "expo-system-ui";
import React, { createContext, use, useCallback, useEffect, useState } from "react";
import { useColorScheme } from "react-native";
import type { ThemeMode } from "@antidote/shared";
import { getThemePalette, type ThemePalette } from "@/theme";
import { kv } from "./storage";

const THEME_STORAGE_KEY = "reson:theme";

type ThemeContextValue = {
  mode: ThemeMode;
  isDark: boolean;
  palette: ThemePalette;
  setMode: (next: ThemeMode) => void;
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>(() => {
    const saved = kv.get(THEME_STORAGE_KEY);
    return saved === "dark" || saved === "light" || saved === "system" ? saved : "system";
  });

  const isDark = mode === "dark" || (mode === "system" && systemScheme !== "light");
  const palette = getThemePalette(isDark);

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(palette.background).catch(() => {});
    if (process.env.EXPO_OS === "android") {
      NavigationBar.setStyle(isDark ? "light" : "dark");
    }
  }, [isDark, palette.background]);

  const setMode = useCallback((next: ThemeMode) => {
    kv.set(THEME_STORAGE_KEY, next);
    setModeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setMode(isDark ? "light" : "dark");
  }, [isDark, setMode]);

  return (
    <ThemeContext value={{ mode, isDark, palette, setMode, toggleTheme }}>
      {children}
    </ThemeContext>
  );
}

export function useAppTheme(): ThemeContextValue {
  const ctx = use(ThemeContext);
  if (!ctx) throw new Error("useAppTheme must be used inside AppThemeProvider");
  return ctx;
}
