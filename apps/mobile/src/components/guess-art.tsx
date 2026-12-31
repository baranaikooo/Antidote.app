import React from "react";
import Svg, { G, Path, Circle, Rect } from "react-native-svg";
import { useAppTheme } from "@/lib/theme-context";
import { getIllustrationPalette, type IllustrationPalette } from "@/theme";

function penProps(colors: IllustrationPalette) {
  return {
    stroke: colors.ink,
    strokeWidth: 3,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    fill: "none" as const,
  };
}

function Character({ heart, colors }: { heart: boolean; colors: IllustrationPalette }) {
  return (
    <G {...penProps(colors)}>
      <Rect x={-43} y={-56} width={90} height={118} rx={14} fill={colors.solidInk} />
      <Rect x={-45} y={-60} width={90} height={118} rx={14} fill={colors.paper} />
      <Path d="M-33 -49v9m-4 -5h8M33 47v-9m4 5h-8" strokeWidth={2.2} />
      {heart ? (
        <Path
          d="M0 32C-7 24 -41 5 -30 -17Q-17 -36 0 -16Q17 -36 30 -17C41 5 7 24 0 32Z"
          fill={colors.red}
        />
      ) : (
        <Path
          d="M0 -34Q6 -21 29 -15L28 17Q12 21 0 33Q-9 22 -29 17L-30 -15Q-9 -19 0 -34Z"
          fill={colors.green}
        />
      )}
      <Path d={heart ? "M-14 -4v4M5 -4l7 3 -7 2" : "M-7 -4v4M12 -4v4"} strokeWidth={4} />
      <Path d={heart ? "M-9 7q5 7 12 0" : "M-3 7q6 7 12 0"} strokeWidth={2.5} />
    </G>
  );
}

export function GuessPair({
  height = 202,
  onLightGround = false,
}: {
  height?: number;
  onLightGround?: boolean;
}) {
  const { palette } = useAppTheme();
  const colors = getIllustrationPalette(onLightGround ? false : palette.dark);
  return (
    <Svg width="100%" height={height} viewBox="0 0 320 214" accessible={false}>
      <G {...penProps(colors)}>
        <Path
          d="M62 192Q143 184 261 194Q230 204 62 197Z"
          fill={colors.solidInk}
          opacity={colors.shadowOpacity}
          stroke="none"
        />
        <Path
          d="M91 153q6 25 -15 31l-4 -6q-8 1 -11 15h18M125 154l12 32q15 -5 16 7h-19M204 154q-16 13 -10 32q-14 -6 -16 7h21M235 152q-4 23 19 29l4 -6q11 6 9 15l-16 -2"
          strokeWidth={4}
        />
        <Path d="M65 111Q28 116 25 86M21 88l-8 -7m12 6v-12m4 14 7 -10M253 111Q291 111 293 82m-5 4 -5 -10m10 7 3 -12m1 14 9 -7" />
        <G transform="translate(103 106) rotate(-14)">
          <Character heart={false} colors={colors} />
        </G>
        <G transform="translate(216 106) rotate(13)">
          <Character heart colors={colors} />
        </G>
        <Path d="M131 119Q140 147 161 136Q178 149 190 120" strokeWidth={4} />
        <Path d="M154 137q-1 -13 8 -6q10 -4 5 8q-8 7 -13 -2Z" fill={colors.paper} />
        <Path
          d="M159 45C153 39 134 30 142 19Q151 10 160 23Q170 9 178 19Q186 30 159 45Z"
          fill={colors.red}
        />
        <Path d="M126 31l-10 -7m16 -6 -5 -11m65 25 12 -7m-17 -9 6 -10M54 26v14m-7 -7h14m207 118v14m-7 -7h14" />
      </G>
    </Svg>
  );
}

export function ChoiceArt({
  label,
  right,
  height,
}: {
  label: string;
  right: boolean;
  height: number;
}) {
  const { palette } = useAppTheme();
  const colors = getIllustrationPalette(palette.dark);
  let picture;
  switch (label) {
    case "Na hory":
      picture = (
        <>
          <Circle cx={107} cy={38} r={20} fill={colors.gold} />
          <Path d="M7 101L62 22L89 59L105 43L151 102Z" fill={colors.green} />
          <Path d="M37 58L62 22L89 59L72 52L63 63L54 50Z" fill={colors.paper} />
          <Path d="M59 101L89 59M97 86l12 -15M18 37q8 -1 11 5q2 -8 11 -9" />
          <Path d="M104 101l20 -33 17 33Z" fill={colors.solidInk} />
        </>
      );
      break;
    case "Do mesta":
      picture = (
        <>
          <Circle cx={42} cy={39} r={21} fill={colors.red} />
          <Path d="M17 100V58L43 44L69 58V100Z" fill={colors.paper} />
          <Path d="M53 100V33L83 15L99 32V100Z" fill={colors.red} />
          <Path d="M83 16v84M65 42v5m0 12v5m0 12v5M29 68h10m-10 13h10" />
          <Path d="M91 101V60q25 -35 47 0v41Z" fill={colors.gold} />
          <Path d="M103 101V83q11 -21 22 0v18M90 62h49M8 101h142M115 41V24m0 0 15 4 -15 5" />
        </>
      );
      break;
    case "Hranolky":
      picture = (
        <G transform="rotate(-9 80 60)">
          <Path
            d="M44 70L34 23l12 -4 11 35 -4 -43 13 -1 6 37 4 -32 13 1 -1 33 12 -36 12 4 -10 40 14 -25 11 7 -20 36Z"
            fill={colors.gold}
          />
          <Path d="M36 47Q78 69 122 48L111 103H48Z" fill={colors.red} />
          <Path d="M65 72v4m26 -4v4m-19 6q6 8 13 0M18 45l7 4M19 66h9M130 67l9 -3" />
        </G>
      );
      break;
    case "Zmrzlinu":
      picture = (
        <G transform="rotate(10 80 60)">
          <Path d="M48 49L81 112L109 49Z" fill={colors.gold} />
          <Path d="M65 65l24 23M75 61l20 17M91 63L72 86M98 71L78 96" strokeWidth={2} />
          <Path
            d="M47 39C45 -1 111 -3 111 39Q127 62 100 58Q90 56 92 70Q84 81 80 63L78 56Q38 70 40 50Z"
            fill={colors.paper}
          />
          <Path d="M67 24q9 -21 23 -6l6 19Z" fill={colors.red} />
          <Path d="M65 39v3m24 -3v3m-18 4q6 8 12 0M31 28l-8 -6m6 22 -9 1m111 -4 8 -7" />
        </G>
      );
      break;
    case "Hudbu":
      picture = (
        <G transform="rotate(-12 80 60)">
          <Path d="M30 74V55C30 -9 130 -9 130 55V74H119V55C119 4 41 4 41 55V74Z" fill={colors.paper} />
          <Rect x={24} y={56} width={30} height={43} rx={11} fill={colors.red} />
          <Rect x={106} y={56} width={30} height={43} rx={11} fill={colors.red} />
          <Path d="M45 59v37m70 -37v37M79 78V46L97 42v12L79 59" />
          <Path d="M79 75c-8 -6 -20 3 -14 10q11 5 14 -10" fill={colors.solidInk} />
        </G>
      );
      break;
    case "Navigáciu":
      picture = (
        <>
          <Circle cx={80} cy={59} r={48} fill={colors.paper} />
          <Path d="M80 17v8m0 68v8M38 59h8m68 0h8M57 83l13 -32 35 -16 -15 34Z" fill={colors.green} />
          <Path d="M70 51L105 35L90 69Z" fill={colors.red} />
          <Circle cx={80} cy={59} r={5} fill={colors.paper} />
          <Path d="M129 29l9 -7m-3 19 10 -2M24 89l-9 6" />
        </>
      );
      break;
    default:
      picture = (
        <G
          transform={
            right
              ? "translate(80 60) rotate(10) scale(.8)"
              : "translate(80 60) rotate(-10) scale(.8)"
          }
        >
          <Character heart={right} colors={colors} />
        </G>
      );
  }
  return (
    <Svg width="100%" height={height} viewBox="0 0 160 120" accessible={false}>
      <G {...penProps(colors)}>{picture}</G>
    </Svg>
  );
}
