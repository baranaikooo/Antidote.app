import React, { createContext, use, useCallback, useMemo, useState } from "react";
import {
  type AppLocale,
  type LocaleMode,
  detectSystemLocale,
  normalizeLocaleMode,
  pickLocaleText,
  resolveLocale,
} from "@antidote/shared";
import { kv } from "./storage";

export type { AppLocale, LocaleMode };

const LOCALE_STORAGE_KEY = "reson:locale";

type LocaleContextValue = {
  mode: LocaleMode;
  locale: AppLocale;
  systemLocale: AppLocale;
  isSlovak: boolean;
  isCzech: boolean;
  isEnglish: boolean;
  setMode: (next: LocaleMode) => void;
  setLocale: (next: LocaleMode) => void;
  t: <T>(sk: T, cs: T, en: T) => T;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

const FALLBACK_CONTEXT: LocaleContextValue = {
  mode: "sk",
  locale: "sk",
  systemLocale: "sk",
  isSlovak: true,
  isCzech: false,
  isEnglish: false,
  setMode: () => {},
  setLocale: () => {},
  t: (sk) => sk,
};

export function AppLocaleProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<LocaleMode>(() => {
    const saved = normalizeLocaleMode(kv.get(LOCALE_STORAGE_KEY));
    return saved ?? "system";
  });

  const systemLocale = useMemo(() => detectSystemLocale("en"), []);
  const locale = resolveLocale(mode, systemLocale, "en");

  const setMode = useCallback((next: LocaleMode) => {
    kv.set(LOCALE_STORAGE_KEY, next);
    setModeState(next);
  }, []);

  const t = useCallback(
    <T,>(sk: T, cs: T, en: T): T => pickLocaleText(locale, sk, cs, en),
    [locale],
  );

  const value = useMemo<LocaleContextValue>(
    () => ({
      mode,
      locale,
      systemLocale,
      isSlovak: locale === "sk",
      isCzech: locale === "cs",
      isEnglish: locale === "en",
      setMode,
      setLocale: setMode,
      t,
    }),
    [locale, mode, setMode, systemLocale, t],
  );

  return <LocaleContext value={value}>{children}</LocaleContext>;
}

export function useAppLocale(): LocaleContextValue {
  return use(LocaleContext) ?? FALLBACK_CONTEXT;
}
