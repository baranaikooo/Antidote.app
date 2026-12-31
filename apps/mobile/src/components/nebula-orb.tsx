import React, { useEffect, useMemo } from "react";
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, G, Path } from "react-native-svg";
import { orbSeedFor, type FullAnswers, type OrbSeed } from "@antidote/shared";
import { useAppTheme } from "@/lib/theme-context";
import { getIllustrationPalette, type IllustrationPalette } from "@/theme";

export function orbSeedFromId(id: string): OrbSeed {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = (h * 16777619) >>> 0;
  }
  const bit = (n: number) => (((h >> n) & 1) === 0 ? "A" : "B");
  const answers: FullAnswers = {
    q1: bit(0),
    q2: bit(1),
    q3: bit(2),
    q4: bit(3),
    q5: bit(4),
    q6: bit(5),
  };
  return orbSeedFor(answers);
}

type Props = {
  seed: OrbSeed;
  size?: number;
  staticFrame?: boolean;
};

function getEmblemPalettes(colors: IllustrationPalette) {
  return [
    { outer: colors.mint, mid: colors.paper, inner: colors.peach, dot: colors.red },
    { outer: colors.peach, mid: colors.paper, inner: colors.gold, dot: colors.green },
    { outer: colors.gold, mid: colors.paper, inner: colors.mint, dot: colors.red },
  ] as const;
}

function organicBlobPath(seed: OrbSeed, radius: number): string {
  const cx = 90;
  const cy = 90;
  const points = 8;
  const coords = Array.from({ length: points }, (_, index) => {
    const angle = (index / points) * Math.PI * 2;
    const wave = Math.sin(seed.hash * 17.3 + index * 2.1) * 0.11 + Math.cos(seed.hue * 19 + index * 1.4) * 0.06;
    const r = radius * (1 + wave);
    return { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r };
  });
  let d = "";
  for (let i = 0; i < points; i += 1) {
    const curr = coords[i]!;
    const next = coords[(i + 1) % points]!;
    const midX = (curr.x + next.x) / 2;
    const midY = (curr.y + next.y) / 2;
    if (i === 0) {
      const prev = coords[points - 1]!;
      d += `M ${((prev.x + curr.x) / 2).toFixed(1)} ${((prev.y + curr.y) / 2).toFixed(1)}`;
    }
    d += ` Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  return `${d} Z`;
}

/** Warm ink-and-paper emblem matching Antidote's illustration language. */
export function NebulaOrb({ seed, size = 180, staticFrame = false }: Props) {
  const { palette } = useAppTheme();
  const art = getIllustrationPalette(palette.dark);
  const emblemPalettes = getEmblemPalettes(art);
  const reducedMotion = useReducedMotion();
  const shouldAnimate = !staticFrame && !reducedMotion;
  const pulse = useSharedValue(1);
  const colors = emblemPalettes[Math.floor(seed.hash * emblemPalettes.length) % emblemPalettes.length]!;
  const outerPath = useMemo(() => organicBlobPath(seed, 64), [seed]);
  const innerPath = useMemo(() => organicBlobPath({ ...seed, hash: seed.hash + 0.37 }, 39), [seed]);
  const dotX = 64 + (seed.hash % 1) * 52;
  const dotY = 58 + ((seed.hash * 7) % 1) * 44;

  useEffect(() => {
    if (!shouldAnimate) {
      pulse.set(1);
      return;
    }
    pulse.set(
      withRepeat(
        withSequence(
          withTiming(1.035, { duration: 1800, easing: Easing.inOut(Easing.sin), reduceMotion: ReduceMotion.System }),
          withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.sin), reduceMotion: ReduceMotion.System }),
        ),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(pulse);
  }, [pulse, shouldAnimate]);

  const animatedStyle = useAnimatedStyle(() => ({
    width: size,
    height: size,
    transform: [{ scale: pulse.get() }],
  }));

  return (
    <Animated.View style={animatedStyle}>
      <Svg width={size} height={size} viewBox="0 0 180 180" accessible={false}>
        <G stroke={art.ink} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
          <Path d={outerPath} fill={colors.outer} />
          <Path d={innerPath} fill={colors.inner} />
          <Circle cx={90} cy={90} r={16} fill={colors.mid} />
          <Circle cx={dotX} cy={dotY} r={6} fill={colors.dot} />
          <Path d="M81 88v3M99 88v3" strokeWidth={4} fill="none" />
          <Path d="M84 96q6 6 12 0" strokeWidth={2.5} fill="none" />
          <Path d="M24 38v10M19 43h10M152 132v10M147 137h10" strokeWidth={2.5} fill="none" />
        </G>
      </Svg>
    </Animated.View>
  );
}
