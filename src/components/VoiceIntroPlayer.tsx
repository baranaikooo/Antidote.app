import { Loader2, Mic, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useHaptic } from "@/hooks/use-haptics";

const WAVE_BARS = [0.42, 0.78, 0.56, 0.96, 0.64, 0.88, 0.5, 0.74];

function formatSeconds(sec: number) {
  const rounded = Math.max(0, Math.round(sec));
  const mins = Math.floor(rounded / 60);
  const rem = rounded % 60;
  return `${mins}:${rem.toString().padStart(2, "0")}`;
}

export function VoiceIntroPlayer({
  url,
  duration,
  loading = false,
  title = "Hlasová vizitka",
  compact = false,
  onBeforePlay,
  registerPause,
}: {
  url?: string | null;
  duration?: number | null;
  loading?: boolean;
  title?: string;
  compact?: boolean;
  onBeforePlay?: () => void;
  registerPause?: (pauseFn: () => void) => void;
}) {
  const haptic = useHaptic();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [measuredDuration, setMeasuredDuration] = useState<number | null>(duration ?? null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMeasuredDuration(duration ?? null);
  }, [duration]);

  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setError(null);
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
  }, [url]);

  useEffect(() => {
    registerPause?.(() => {
      audioRef.current?.pause();
    });
  }, [registerPause]);

  useEffect(() => {
    const audioEl = audioRef.current;
    return () => {
      audioEl?.pause();
    };
  }, []);

  async function togglePlay() {
    const el = audioRef.current;
    if (!el || !url || loading) return;
    haptic("tap");
    setError(null);

    if (playing) {
      el.pause();
      return;
    }

    onBeforePlay?.();
    try {
      await el.play();
    } catch {
      setPlaying(false);
      setError("Hlasovú vizitku sa nepodarilo prehrať.");
    }
  }

  const totalSeconds = measuredDuration ?? (duration && duration > 0 ? duration : null);
  const progressPct =
    totalSeconds && totalSeconds > 0
      ? Math.min(100, Math.max(0, (currentTime / totalSeconds) * 100))
      : 0;

  return (
    <div className="voice-intro-player" data-playing={playing} data-compact={compact}>
      <audio
        ref={audioRef}
        src={url || undefined}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
        }}
        onLoadedMetadata={(event) => {
          const d = event.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setMeasuredDuration(Math.round(d));
        }}
        onTimeUpdate={(event) => {
          setCurrentTime(event.currentTarget.currentTime);
        }}
        onError={() => {
          setPlaying(false);
          if (url) setError("Zvuk sa nepodarilo načítať.");
        }}
      />

      <button
        type="button"
        onClick={() => void togglePlay()}
        disabled={loading || !url}
        aria-label={playing ? `Pozastaviť: ${title}` : `Prehrať: ${title}`}
        aria-pressed={playing}
        className="voice-intro-play-btn"
      >
        {loading ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : playing ? (
          <Pause className="size-4" aria-hidden="true" />
        ) : (
          <Play className="size-4 translate-x-[1px]" aria-hidden="true" />
        )}
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-accent-ink">
            <Mic className="size-3.5 shrink-0" aria-hidden="true" />
            {title}
          </span>
          <span className="text-xs font-semibold tabular-nums text-muted-foreground">
            {loading
              ? "Načítavam…"
              : playing && totalSeconds
                ? `${formatSeconds(currentTime)} / ${formatSeconds(totalSeconds)}`
                : totalSeconds
                  ? formatSeconds(totalSeconds)
                  : "do 10 s"}
          </span>
        </div>

        <div className="voice-intro-bars mt-1.5" aria-hidden="true">
          {WAVE_BARS.map((height, index) => {
            const barProgress = ((index + 1) / WAVE_BARS.length) * 100;
            const active = playing && progressPct >= barProgress - 12;
            return (
              <span
                key={index}
                className="voice-intro-bar"
                data-active={active}
                style={{
                  height: `${Math.round(height * 100)}%`,
                  animationDelay: `${index * 90}ms`,
                }}
              />
            );
          })}
        </div>

        {error && (
          <p role="alert" className="mt-1 text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
