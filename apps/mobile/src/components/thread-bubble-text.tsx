import React from "react";
import { Platform, Text, type StyleProp, type TextProps, type TextStyle } from "react-native";

/**
 * Prevents Android Fabric text layout from clipping the final word of
 * shrink-wrapped chat bubbles when Yoga pixel rounding or API 35+ glyph
 * bounds make TextView wrap one line further than TextLayoutManager measured.
 */
export function ThreadBubbleText({
  children,
  style,
  ...props
}: Omit<TextProps, "children"> & {
  children: string;
  style?: StyleProp<TextStyle>;
}) {
  const android = Platform.OS === "android";
  return (
    <Text
      textBreakStrategy="simple"
      style={[style, android && { overflow: "visible" }]}
      {...props}
    >
      {children}
      {android ? <Text style={{ fontSize: 8 }}> </Text> : null}
    </Text>
  );
}
