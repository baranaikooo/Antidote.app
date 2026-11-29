import { Moon, Sun } from "lucide-react";

export function ThemeToggleButton({
  isDark,
  onToggle,
  className = "",
}: {
  isDark: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const label = isDark ? "Prepnúť na svetlý režim" : "Prepnúť na tmavý režim";

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      aria-pressed={isDark}
      title={label}
      className={`theme-toggle-button ${className}`.trim()}
    >
      {isDark ? (
        <Sun className="size-[1.125rem]" aria-hidden="true" />
      ) : (
        <Moon className="size-[1.125rem]" aria-hidden="true" />
      )}
    </button>
  );
}
