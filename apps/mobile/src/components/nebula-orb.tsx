import { Canvas, Circle, Group, RadialGradient, Skia, vec } from "@shopify/react-native-skia";
import React, { useEffect, useMemo } from "react";
import { View } from "react-native";
import {
  Easing,
  cancelAnimation,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { orbSeedFor, type FullAnswers, type OrbSeed } from "@antidote/shared";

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

type BlobLobe = {
  phase: number;
  orbit: number;
  radius: number;
  speedX: number;
  speedY: number;
  hueShift: number;
  alpha: number;
};

function createLobes(seed: OrbSeed): BlobLobe[] {
  return Array.from({ length: 5 }, (_, idx) => {
    const f = ((seed.hash * 9301 + idx * 49297 + 233280) % 233280) / 233280;
    const g = ((seed.hash * 49297 + idx * 9301 + 123457) % 233280) / 233280;
    return {
      phase: f * Math.PI * 2,
      orbit: 0.14 + g * 0.18,
      radius: 0.34 + f * 0.24,
      speedX: (0.45 + idx * 0.12) * seed.speed,
      speedY: (0.35 + ((idx + 2) % 5) * 0.11) * seed.speed,
      hueShift: idx % 2 === 0 ? 0.06 : -0.05,
      alpha: 0.36 + g * 0.28,
    };
  });
}

function hsla(hue: number, satPct: number, lightPct: number, alpha: number): string {
  const deg = (((hue % 1) + 1) % 1) * 360;
  return `hsla(${deg.toFixed(1)}, ${satPct.toFixed(0)}%, ${lightPct.toFixed(0)}%, ${alpha.toFixed(3)})`;
}

function SkiaLobe({
  lobe,
  seed,
  size,
  satPct,
  time,
}: {
  lobe: BlobLobe;
  seed: OrbSeed;
  size: number;
  satPct: number;
  time: ReturnType<typeof useSharedValue<number>>;
}) {
  const cx = size / 2;
  const cy = size / 2;
  const baseRadius = size * 0.44;
  const r = baseRadius * lobe.radius;

  const translation = useDerivedValue(() => {
    const t = time.value;
    const lx =
      cx + Math.cos(t * lobe.speedX + lobe.phase) * baseRadius * lobe.orbit * seed.turbulence * 0.4;
    const ly =
      cy +
      Math.sin(t * lobe.speedY + lobe.phase * 1.3) *
        baseRadius *
        lobe.orbit *
        seed.turbulence *
        0.4;
    return [{ translateX: lx - cx }, { translateY: ly - cy }];
  });

  const c1 = hsla(seed.hue + lobe.hueShift, Math.min(100, satPct + 8), 72, lobe.alpha);
  const c2 = hsla(seed.hue + lobe.hueShift, satPct, 40, 0);

  return (
    <Group transform={translation}>
      <Circle cx={cx} cy={cy} r={r} blendMode="screen">
        <RadialGradient c={vec(cx, cy)} r={r} colors={[c1, c2]} />
      </Circle>
    </Group>
  );
}

export function NebulaOrb({ seed, size = 180, staticFrame = false }: Props) {
  const lobes = useMemo(() => createLobes(seed), [seed]);
  const satPct = Math.max(25, Math.min(100, seed.saturation * 100));
  const reducedMotion = useReducedMotion();
  const shouldAnimate = !staticFrame && !reducedMotion;
  const start = seed.hash * 8;
  const time = useSharedValue(start);

  useEffect(() => {
    time.value = start;
    if (!shouldAnimate) return;
    time.value = withRepeat(
      withTiming(start + 120, { duration: 120000, easing: Easing.linear }),
      -1,
      false,
    );
    return () => cancelAnimation(time);
  }, [shouldAnimate, start, time]);

  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.44;
  const clip = useMemo(() => Skia.Path.Circle(cx, cy, radius), [cx, cy, radius]);

  const scale = useDerivedValue(() => {
    if (!shouldAnimate) return 1;
    return 1 + Math.sin(((time.value - start) * Math.PI * 2) / 4) * 0.04;
  });

  const transform = useDerivedValue(() => [{ scale: scale.value }]);

  const baseColors = [
    hsla(seed.hue, satPct, 74, 0.96),
    hsla(seed.hue + 0.08, satPct * 0.92, 46, 0.95),
    hsla(seed.hue + 0.52, satPct * 0.55, 16, 0.92),
  ];

  return (
    <View style={{ width: size, height: size }}>
      <Canvas style={{ width: size, height: size }}>
        <Group origin={vec(cx, cy)} transform={transform} clip={clip}>
          <Circle cx={cx} cy={cy} r={radius}>
            <RadialGradient
              c={vec(cx - radius * 0.22, cy - radius * 0.24)}
              r={radius * 1.15}
              colors={baseColors}
              positions={[0, 0.55, 1]}
            />
          </Circle>
          {lobes.map((lobe, index) => (
            <SkiaLobe key={index} lobe={lobe} seed={seed} size={size} satPct={satPct} time={time} />
          ))}
          <Circle cx={cx} cy={cy} r={radius} blendMode="plus">
            <RadialGradient
              c={vec(cx, cy)}
              r={radius}
              colors={[
                hsla(seed.hue - 0.04, 70, 75, 0),
                hsla(seed.hue - 0.04, 75, 72, 0.35),
                hsla(seed.hue, 80, 82, 0),
              ]}
              positions={[0.65, 0.86, 1]}
            />
          </Circle>
          <Circle
            cx={cx - radius * 0.32}
            cy={cy - radius * 0.34}
            r={radius * 0.42}
            blendMode="plus"
          >
            <RadialGradient
              c={vec(cx - radius * 0.32, cy - radius * 0.34)}
              r={radius * 0.42}
              colors={["rgba(255,255,255,0.38)", "rgba(255,255,255,0)"]}
            />
          </Circle>
        </Group>
      </Canvas>
    </View>
  );
}
