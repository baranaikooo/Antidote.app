import { useEffect, useState } from "react";
import type { ThemeMode } from "@/lib/resonance";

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
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", dark ? "#151214" : "#f3f1ee");
    }

    applyTheme(systemTheme.matches);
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
