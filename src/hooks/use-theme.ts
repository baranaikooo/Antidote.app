import { Capacitor, registerPlugin, SystemBars, SystemBarType } from "@capacitor/core";
import { useEffect, useState } from "react";
import type { ThemeMode } from "@/lib/resonance";

const AppChrome = registerPlugin<{ setTheme(options: { dark: boolean }): Promise<void> }>(
  "AppChrome",
);

export function useTheme(): [ThemeMode, (m: ThemeMode) => void] {
  const [mode, setMode] = useState<ThemeMode>(() => {
    if (typeof window === "undefined") return "system";
    return (localStorage.getItem("reson:theme") as ThemeMode) || "system";
  });

  useEffect(() => {
    const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
    function applyTheme(systemDark: boolean) {
      const dark = mode === "system" ? systemDark : mode === "dark";
      document.documentElement.classList.toggle("dark", dark);
      document.documentElement.classList.toggle("light", !dark);
      if (Capacitor.isPluginAvailable("AppChrome")) {
        void AppChrome.setTheme({ dark }).catch(() => {});
      }
    }

    applyTheme(systemTheme.matches);
    if (Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("SystemBars")) {
      void SystemBars.show({ bar: SystemBarType.StatusBar }).catch(() => {});
      void SystemBars.show({ bar: SystemBarType.NavigationBar }).catch(() => {});
    }
    try {
      localStorage.setItem("reson:theme", mode);
    } catch {
      /* ignore */
    }
    if (mode !== "system") return;
    const onSystemTheme = (event: MediaQueryListEvent) => applyTheme(event.matches);
    systemTheme.addEventListener("change", onSystemTheme);
    return () => systemTheme.removeEventListener("change", onSystemTheme);
  }, [mode]);

  return [mode, setMode];
}
