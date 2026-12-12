import { typography } from "@/typography";
import React from "react";
import { Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { useAppTheme } from "@/lib/theme-context";

export function AntidoteLogo({
  size = 28,
  showWordmark = true,
}: {
  size?: number;
  showWordmark?: boolean;
}) {
  const { palette } = useAppTheme();
  const width = Math.round((size * 76) / 72);

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Svg width={width} height={size} viewBox="0 0 76 72">
        <Path d="M8 62 28.5 10H36L20.5 62Z" fill={palette.foreground} />
        <Path d="M40 10h7.5L68 62H55.5Z" fill={palette.foreground} />
        <Circle cx={38} cy={48} r={4.5} fill={palette.accent} />
      </Svg>
      {showWordmark && (
        <Text
          style={{
            color: palette.foreground,
            fontSize: 20,
            fontFamily: typography.title,
            letterSpacing: -0.9,
          }}
        >
          ANTIDOTE
        </Text>
      )}
    </View>
  );
}
