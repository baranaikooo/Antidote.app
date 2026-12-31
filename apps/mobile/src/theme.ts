export type ThemePalette = {
  dark: boolean;
  background: string;
  surface: string;
  card: string;
  foreground: string;
  muted: string;
  mutedForeground: string;
  secondary: string;
  accent: string;
  accentInk: string;
  accentForeground: string;
  sage: string;
  sageForeground: string;
  butter: string;
  butterForeground: string;
  destructive: string;
  destructiveForeground: string;
  border: string;
  inkBorder: string;
  glassBg: string;
  glassBgStrong: string;
  glassBorder: string;
  cerebralMuted: string;
  cerebralBorder: string;
  resonanceGlow: string;
};

export const LIGHT_THEME: ThemePalette = {
  dark: false,
  background: "#f3f1ee",
  surface: "#ffffff",
  card: "#ffffff",
  foreground: "#1e1817",
  muted: "#f4ece6",
  mutedForeground: "#6a5d59",
  secondary: "#efe5dd",
  accent: "#b83436",
  accentInk: "#b83436",
  accentForeground: "#ffffff",
  sage: "#196b4d",
  sageForeground: "#ffffff",
  butter: "#f7d7a6",
  butterForeground: "#1e1817",
  destructive: "#c72121",
  destructiveForeground: "#ffffff",
  border: "rgba(30, 24, 23, 0.13)",
  inkBorder: "rgba(30, 24, 23, 0.18)",
  glassBg: "rgba(253, 252, 250, 0.78)",
  glassBgStrong: "rgba(255, 254, 252, 0.94)",
  glassBorder: "rgba(49, 43, 37, 0.17)",
  cerebralMuted: "rgba(30, 24, 23, 0.08)",
  cerebralBorder: "rgba(30, 24, 23, 0.24)",
  resonanceGlow: "rgba(184, 52, 54, 0.16)",
};

export const DARK_THEME: ThemePalette = {
  dark: true,
  background: "#141110",
  surface: "#201a19",
  card: "#201a19",
  foreground: "#eee5df",
  muted: "#292120",
  mutedForeground: "#b8aaa5",
  secondary: "#342427",
  accent: "#b8475e",
  accentInk: "#df909d",
  accentForeground: "#ffffff",
  sage: "#83c6a5",
  sageForeground: "#141110",
  butter: "#dab47f",
  butterForeground: "#141110",
  destructive: "#f18a86",
  destructiveForeground: "#141110",
  border: "rgba(238, 229, 223, 0.14)",
  inkBorder: "rgba(238, 229, 223, 0.20)",
  glassBg: "rgba(32, 26, 25, 0.80)",
  glassBgStrong: "rgba(32, 26, 25, 0.92)",
  glassBorder: "rgba(238, 229, 223, 0.16)",
  cerebralMuted: "rgba(238, 229, 223, 0.11)",
  cerebralBorder: "rgba(238, 229, 223, 0.28)",
  resonanceGlow: "rgba(184, 71, 94, 0.18)",
};

export function getThemePalette(dark: boolean): ThemePalette {
  return dark ? DARK_THEME : LIGHT_THEME;
}

export const Radius = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 26,
  pill: 999,
} as const;

export const illustration = {
  ink: "#301e28",
  mint: "#afe6ce",
  peach: "#ffbcad",
} as const;

export type IllustrationPalette = {
  ink: string;
  solidInk: string;
  paper: string;
  red: string;
  green: string;
  gold: string;
  mint: string;
  peach: string;
  shadowOpacity: number;
};

export function getIllustrationPalette(dark: boolean): IllustrationPalette {
  if (dark) {
    return {
      ink: "rgba(238, 229, 223, 0.52)",
      solidInk: "#eee5df",
      paper: "#292120",
      red: "#b8475e",
      green: "#5c9e82",
      gold: "#dab47f",
      mint: "#2f473f",
      peach: "#503538",
      shadowOpacity: 0.28,
    };
  }
  return {
    ink: illustration.ink,
    solidInk: illustration.ink,
    paper: "#fff8e6",
    red: "#c84345",
    green: "#3a8f6f",
    gold: "#f2c67c",
    mint: illustration.mint,
    peach: illustration.peach,
    shadowOpacity: 0.12,
  };
}

const PRIORITY_TINTS = {
  light: {
    rodina: "rgba(184, 52, 54, 0.08)",
    kariera: "rgba(48, 30, 40, 0.05)",
    stabilita: "rgba(25, 107, 77, 0.08)",
    kreativita: "rgba(218, 165, 86, 0.14)",
    sloboda: "rgba(74, 140, 124, 0.10)",
  },
  dark: {
    rodina: "rgba(184, 71, 94, 0.15)",
    kariera: "rgba(238, 229, 223, 0.07)",
    stabilita: "rgba(131, 198, 165, 0.12)",
    kreativita: "rgba(218, 180, 127, 0.13)",
    sloboda: "rgba(110, 168, 152, 0.12)",
  },
} as const;

export function getPriorityTint(priority: string | null | undefined, dark: boolean): string | null {
  if (!priority) return null;
  const key = priority.trim().toLowerCase() as keyof typeof PRIORITY_TINTS.light;
  const table = dark ? PRIORITY_TINTS.dark : PRIORITY_TINTS.light;
  return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : null;
}
