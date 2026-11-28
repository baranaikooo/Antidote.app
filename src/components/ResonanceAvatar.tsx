const AVATAR_COLORS = ["#465a68", "#654c57", "#3c6156", "#5b5270", "#774e3d"] as const;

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
  const background = AVATAR_COLORS[hash % AVATAR_COLORS.length];
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase("sk") ?? "?";

  return (
    <span
      className={`grid shrink-0 place-items-center rounded-full font-display font-semibold text-[#F4EFE5] ${
        unread ? "ring-2 ring-accent ring-offset-2 ring-offset-background" : ""
      } ${className}`}
      style={{ background }}
      aria-hidden="true"
    >
      {initial}
    </span>
  );
}
