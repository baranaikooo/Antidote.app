import React from "react";
import { Text, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { useAppTheme } from "@/lib/theme-context";
import { getIllustrationPalette, type IllustrationPalette } from "@/theme";
import { typography } from "@/typography";

type StickerColor = { bg: string; fg: string; shape: string };

function getStickerPalettes(art: IllustrationPalette, dark: boolean): readonly StickerColor[] {
  if (dark) {
    return [
      { bg: art.mint, fg: art.solidInk, shape: art.paper },
      { bg: art.peach, fg: art.solidInk, shape: art.paper },
      { bg: "#4a3b2a", fg: art.gold, shape: art.red },
      { bg: "#5a2a36", fg: "#f3dfe3", shape: art.gold },
      { bg: "#27473c", fg: "#d8efe4", shape: art.green },
      { bg: "#3f3340", fg: "#ede2ea", shape: art.peach },
    ];
  }
  return [
    { bg: art.mint, fg: art.solidInk, shape: art.paper },
    { bg: art.peach, fg: art.solidInk, shape: art.paper },
    { bg: "#f7d7a6", fg: art.solidInk, shape: "#b83436" },
    { bg: "#b83436", fg: art.paper, shape: "#f7d7a6" },
    { bg: "#196b4d", fg: art.paper, shape: art.mint },
    { bg: "#63485e", fg: art.paper, shape: art.peach },
  ];
}

const PRIORITY_STYLE: Record<string, { paletteIndex: number; motif: number }> = {
  rodina: { paletteIndex: 3, motif: 0 },
  kariera: { paletteIndex: 5, motif: 2 },
  stabilita: { paletteIndex: 4, motif: 1 },
  kreativita: { paletteIndex: 2, motif: 0 },
  sloboda: { paletteIndex: 0, motif: 1 },
};

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = (h * 16777619) >>> 0;
  }
  return h;
}

export function ResonanceAvatar({
  name,
  seed,
  priority,
  unread = false,
  size = 48,
}: {
  name: string;
  seed: string;
  priority?: string | null;
  unread?: boolean;
  size?: number;
}) {
  const { palette } = useAppTheme();
  const art = getIllustrationPalette(palette.dark);
  const palettes = getStickerPalettes(art, palette.dark);
  const hash = hashSeed(seed || name);
  const mapped = priority ? PRIORITY_STYLE[priority.trim().toLowerCase()] : undefined;
  const sticker = palettes[mapped ? mapped.paletteIndex : hash % palettes.length]!;
  const motif = mapped ? mapped.motif : (hash >> 3) % 3;
  const stroke = palette.dark ? "rgba(238, 229, 223, 0.30)" : art.ink;
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase("sk") ?? "?";

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.36),
        borderCurve: "continuous",
        backgroundColor: sticker.bg,
        borderWidth: unread ? 2.5 : 1.75,
        borderColor: unread ? palette.accent : stroke,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <Svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        style={{ position: "absolute", top: 0, left: 0 }}
      >
        {motif === 0 && (
          <Circle
            cx={39}
            cy={9}
            r={9}
            fill={sticker.shape}
            stroke={stroke}
            strokeWidth={1.6}
            opacity={0.92}
          />
        )}
        {motif === 1 && (
          <Path
            d="M-2 36 Q13 26 25 49 H-2 Z"
            fill={sticker.shape}
            stroke={stroke}
            strokeWidth={1.6}
            strokeLinejoin="round"
            opacity={0.9}
          />
        )}
        {motif === 2 && (
          <Rect
            x={30}
            y={30}
            width={15}
            height={15}
            rx={4}
            fill={sticker.shape}
            stroke={stroke}
            strokeWidth={1.6}
            opacity={0.9}
          />
        )}
      </Svg>
      <Text
        style={{
          color: sticker.fg,
          fontSize: Math.round(size * 0.42),
          fontFamily: typography.title,
        }}
      >
        {initial}
      </Text>
    </View>
  );
}
