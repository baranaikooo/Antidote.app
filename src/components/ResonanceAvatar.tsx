const STICKER_PALETTES = [
  { bg: "#F6C445", fg: "#1B1714", shape: "#E5492C" },
  { bg: "#E5492C", fg: "#FFFDF9", shape: "#F6C445" },
  { bg: "#2752E7", fg: "#FFFDF9", shape: "#7AD6C4" },
  { bg: "#157A52", fg: "#FFFDF9", shape: "#F6C445" },
  { bg: "#FF8C42", fg: "#1B1714", shape: "#2752E7" },
  { bg: "#C84B78", fg: "#FFFDF9", shape: "#F6C445" },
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
  className = "size-12",
}: {
  name: string;
  seed: string;
  unread?: boolean;
  className?: string;
}) {
  const hash = hashSeed(seed || name);
  const palette = STICKER_PALETTES[hash % STICKER_PALETTES.length]!;
  const motif = (hash >> 3) % 3;
  const tilt = ((hash % 9) - 4) * 1.1;
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase("sk") ?? "?";

  return (
    <span
      className={`relative grid shrink-0 place-items-center overflow-hidden rounded-[1.125rem] border-[1.5px] font-display font-bold ${
        unread
          ? "border-coral ring-2 ring-coral ring-offset-2 ring-offset-background"
          : "border-foreground/20"
      } ${className}`}
      style={{
        backgroundColor: palette.bg,
        color: palette.fg,
        transform: `rotate(${tilt.toFixed(1)}deg)`,
      }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 48 48"
        className="pointer-events-none absolute inset-0 size-full"
        aria-hidden="true"
      >
        {motif === 0 && <circle cx="40" cy="8" r="10" fill={palette.shape} opacity="0.88" />}
        {motif === 1 && <path d="M0 34 Q14 26 24 48 H0 Z" fill={palette.shape} opacity="0.82" />}
        {motif === 2 && (
          <rect x="31" y="31" width="14" height="14" rx="4" fill={palette.shape} opacity="0.85" />
        )}
      </svg>
      <span className="relative z-10 leading-none">{initial}</span>
    </span>
  );
}
