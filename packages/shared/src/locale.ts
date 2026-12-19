export type AppLocale = "sk" | "cs" | "en";
export type LocaleMode = "system" | AppLocale;

export function normalizeLocale(input?: string | null): AppLocale | null {
  if (!input) return null;
  const tag = input.trim().toLowerCase();
  if (!tag) return null;
  const base = tag.split(/[-_]/)[0];
  if (base === "sk") return "sk";
  if (base === "cs" || base === "cz") return "cs";
  if (base === "en") return "en";
  return null;
}

export function normalizeLocaleMode(input?: string | null): LocaleMode | null {
  if (!input) return null;
  const tag = input.trim().toLowerCase();
  if (tag === "system") return "system";
  return normalizeLocale(tag);
}

export function detectSystemLocale(fallback: AppLocale = "en"): AppLocale {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().locale;
    return normalizeLocale(resolved) ?? fallback;
  } catch {
    return fallback;
  }
}

export function resolveLocale(
  mode: LocaleMode,
  deviceLocale?: string | null,
  fallback: AppLocale = "en",
): AppLocale {
  if (mode === "sk" || mode === "cs" || mode === "en") return mode;
  if (deviceLocale !== undefined && deviceLocale !== null) {
    return normalizeLocale(deviceLocale) ?? fallback;
  }
  return detectSystemLocale(fallback);
}

export function pickLocaleText<T>(locale: AppLocale, sk: T, cs: T, en: T): T {
  if (locale === "cs") return cs;
  if (locale === "en") return en;
  return sk;
}
