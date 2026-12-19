import React from "react";
import { Text, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { useAppTheme } from "@/lib/theme-context";
import { illustration } from "@/theme";
import { typography } from "@/typography";

const STICKER_PALETTES = [
  { bg: illustration.mint, fg: illustration.ink, shape: "#fff8e6" },
  { bg: illustration.peach, fg: illustration.ink, shape: "#fff8e6" },
  { bg: "#f7d7a6", fg: illustration.ink, shape: "#b83436" },
  { bg: "#b83436", fg: "#fff8e6", shape: "#f7d7a6" },
  { bg: "#196b4d", fg: "#fff8e6", shape: "#afe6ce" },
  { bg: "#63485e", fg: "#fff8e6", shape: "#ffbcad" },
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
  const stroke = palette.dark ? "rgba(238, 229, 223, 0.28)" : illustration.ink;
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
            stroke={illustration.ink}
            strokeWidth={1.6}
            opacity={0.92}
          />
        )}
        {motif === 1 && (
          <Path
            d="M-2 36 Q13 26 25 49 H-2 Z"
            fill={sticker.shape}
            stroke={illustration.ink}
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
            stroke={illustration.ink}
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
