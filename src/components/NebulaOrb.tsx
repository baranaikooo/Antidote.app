import { useEffect, useRef } from "react";
import type { OrbSeed } from "@/lib/resonance";

type Props = {
  seed: OrbSeed;
  size?: number;
  className?: string;
  /** When true, render a single frame (no animation, no breathing). */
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

export function NebulaOrb({ seed, size = 220, className, staticFrame = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const lobes = createLobes(seed);
    const satPct = Math.max(25, Math.min(100, seed.saturation * 100));
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    function drawFrame(t: number) {
      if (!ctx) return;
      const cx = size / 2;
      const cy = size / 2;
      const breathe = staticFrame || reducedMotion ? 1 : 1 + Math.sin((t * Math.PI * 2) / 4) * 0.04;
      const radius = size * 0.44 * breathe;

      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();

      // Base core gradient
      const base = ctx.createRadialGradient(
        cx - radius * 0.22,
        cy - radius * 0.24,
        radius * 0.08,
        cx,
        cy,
        radius,
      );
      base.addColorStop(0, hsla(seed.hue, satPct, 74, 0.96));
      base.addColorStop(0.55, hsla(seed.hue + 0.08, satPct * 0.92, 46, 0.95));
      base.addColorStop(1, hsla(seed.hue + 0.52, satPct * 0.55, 16, 0.92));
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, size, size);

      // Swirling nebula lobes
      ctx.globalCompositeOperation = "screen";
      for (const lobe of lobes) {
        const lx =
          cx + Math.cos(t * lobe.speedX + lobe.phase) * radius * lobe.orbit * seed.turbulence * 0.4;
        const ly =
          cy +
          Math.sin(t * lobe.speedY + lobe.phase * 1.3) *
            radius *
            lobe.orbit *
            seed.turbulence *
            0.4;
        const lr = radius * lobe.radius;
        const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, lr);
        g.addColorStop(
          0,
          hsla(seed.hue + lobe.hueShift, Math.min(100, satPct + 8), 72, lobe.alpha),
        );
        g.addColorStop(1, hsla(seed.hue + lobe.hueShift, satPct, 40, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Soft fresnel rim and specular highlight
      ctx.globalCompositeOperation = "lighter";
      const rim = ctx.createRadialGradient(cx, cy, radius * 0.65, cx, cy, radius);
      rim.addColorStop(0, hsla(seed.hue - 0.04, 70, 75, 0));
      rim.addColorStop(0.86, hsla(seed.hue - 0.04, 75, 72, 0.35));
      rim.addColorStop(1, hsla(seed.hue, 80, 82, 0));
      ctx.fillStyle = rim;
      ctx.fillRect(0, 0, size, size);

      const spec = ctx.createRadialGradient(
        cx - radius * 0.32,
        cy - radius * 0.34,
        0,
        cx - radius * 0.32,
        cy - radius * 0.34,
        radius * 0.42,
      );
      spec.addColorStop(0, "rgba(255, 255, 255, 0.38)");
      spec.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = spec;
      ctx.fillRect(0, 0, size, size);

      ctx.restore();
    }

    if (staticFrame || reducedMotion) {
      drawFrame(seed.hash * 8);
      return;
    }

    let raf = 0;
    let lastFrame = 0;
    const FRAME_MS = 1000 / 30;
    const start = performance.now();

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - lastFrame < FRAME_MS) return;
      lastFrame = now;
      const t = (now - start) / 1000 + seed.hash * 8;
      drawFrame(t);
    };
    drawFrame(seed.hash * 8);
    raf = requestAnimationFrame(tick);

    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [seed, size, staticFrame]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ width: size, height: size, display: "block" }}
      aria-hidden="true"
    />
  );
}
