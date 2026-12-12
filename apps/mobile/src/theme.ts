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
  sage: "#1e7c5a",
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
  resonanceGlow: "rgba(216, 66, 63, 0.16)",
};

export const DARK_THEME: ThemePalette = {
  dark: true,
  background: "#151214",
  surface: "#201b1e",
  card: "#201b1e",
  foreground: "#faf3ee",
  muted: "#282125",
  mutedForeground: "#c1b4b0",
  secondary: "#2f272b",
  accent: "#b83436",
  accentInk: "#df7f7c",
  accentForeground: "#ffffff",
  sage: "#68cfa3",
  sageForeground: "#151214",
  butter: "#e0b074",
  butterForeground: "#151214",
  destructive: "#ff8187",
  destructiveForeground: "#151214",
  border: "rgba(250, 243, 238, 0.14)",
  inkBorder: "rgba(250, 243, 238, 0.20)",
  glassBg: "rgba(34, 27, 31, 0.80)",
  glassBgStrong: "rgba(34, 27, 31, 0.92)",
  glassBorder: "rgba(255, 255, 255, 0.16)",
  cerebralMuted: "rgba(250, 243, 238, 0.11)",
  cerebralBorder: "rgba(250, 243, 238, 0.28)",
  resonanceGlow: "rgba(184, 52, 54, 0.22)",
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
