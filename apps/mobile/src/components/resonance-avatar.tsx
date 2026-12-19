import React from "react";
import { Text, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";

const STICKER_PALETTES = [
  { bg: "#B83436", fg: "#FBF7F4", shape: "#F7D7A6" },
  { bg: "#A84931", fg: "#FBF7F4", shape: "#F7D7A6" },
  { bg: "#E6B672", fg: "#1E1817", shape: "#D8423F" },
  { bg: "#B84A62", fg: "#FBF7F4", shape: "#F7D7A6" },
  { bg: "#2A7B62", fg: "#FBF7F4", shape: "#F7D7A6" },
  { bg: "#63485E", fg: "#FBF7F4", shape: "#F7D7A6" },
] as const;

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
  unread = false,
  size = 48,
}: {
  name: string;
  seed: string;
  unread?: boolean;
  size?: number;
}) {
  const { palette } = useAppTheme();
  const hash = hashSeed(seed || name);
  const sticker = STICKER_PALETTES[hash % STICKER_PALETTES.length]!;
  const motif = (hash >> 3) % 3;
  const tilt = ((hash % 9) - 4) * 1.1;
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase("sk") ?? "?";

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.375),
        borderCurve: "continuous",
        backgroundColor: sticker.bg,
        borderWidth: unread ? 2 : 1.5,
        borderColor: unread ? palette.accent : palette.inkBorder,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        transform: [{ rotate: `${tilt.toFixed(1)}deg` }],
      }}
    >
      <Svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        style={{ position: "absolute", top: 0, left: 0 }}
      >
        {motif === 0 && <Circle cx={40} cy={8} r={10} fill={sticker.shape} opacity={0.88} />}
        {motif === 1 && (
          <Path d="M0 34 Q14 26 24 48 H0 Z" fill={sticker.shape} opacity={0.82} />
        )}
        {motif === 2 && (
          <Rect x={31} y={31} width={14} height={14} rx={4} fill={sticker.shape} opacity={0.85} />
        )}
      </Svg>
      <Text
        style={{
          color: sticker.fg,
          fontSize: Math.round(size * 0.42),
          fontFamily: typography.strong,
        }}
      >
        {initial}
      </Text>
    </View>
  );
}
