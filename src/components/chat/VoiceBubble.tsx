import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Pause, Play } from "lucide-react";
import { buildDeterministicWaveform, decodeAudioWaveform } from "@/lib/voice-waveform";
import { VoiceWaveformScrubber } from "./VoiceWaveformScrubber";

export type VoiceMsg = {
  id: string;
  from: "me" | "them";
  duration: number;
  audioUrl?: string;
  read?: boolean;
  peaks?: number[];
};

const BAR_COUNT = 24;

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function VoiceBubble({
  msg,
  playing,
  onToggle,
  onEnded,
}: {
  msg: VoiceMsg;
  playing: boolean;
  onToggle: () => void;
  onEnded: () => void;
}) {
  const mine = msg.from === "me";
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;

  const [progress, setProgress] = useState(0);
  const [currentSec, setCurrentSec] = useState(0);
  const [speed, setSpeed] = useState<1 | 1.25>(1);
  const [listened, setListened] = useState(Boolean(msg.read));
  const [decodedPeaks, setDecodedPeaks] = useState<number[] | null>(null);
  const [decodedDuration, setDecodedDuration] = useState<number | null>(null);
  const [playError, setPlayError] = useState(false);

  useEffect(() => {
    try {
      setListened(
        Boolean(msg.read) || localStorage.getItem(`antidote:voice-listened:${msg.id}`) === "true",
      );
    } catch {
      setListened(Boolean(msg.read));
    }
  }, [msg.id, msg.read]);

  useEffect(() => {
    setDecodedPeaks(null);
    setDecodedDuration(null);
    setPlayError(false);
    if (msg.peaks?.length || !msg.audioUrl) return;
    const controller = new AbortController();
    void decodeAudioWaveform(msg.audioUrl, BAR_COUNT, controller.signal).then((result) => {
      if (!controller.signal.aborted && result) {
        setDecodedPeaks(result.peaks);
        if (result.duration > 0) setDecodedDuration(result.duration);
      }
    });
    return () => controller.abort();
  }, [msg.audioUrl, msg.peaks]);

  const bars = useMemo(() => {
    if (msg.peaks && msg.peaks.length > 0) {
      if (msg.peaks.length === BAR_COUNT) return msg.peaks;
      return Array.from({ length: BAR_COUNT }, (_, i) => {
        const sourceIdx = Math.min(
          msg.peaks!.length - 1,
          Math.floor((i / BAR_COUNT) * msg.peaks!.length),
        );
        return Math.min(1, Math.max(0.16, msg.peaks![sourceIdx] ?? 0.3));
      });
    }
    return decodedPeaks ?? buildDeterministicWaveform(msg.id, BAR_COUNT, msg.duration);
  }, [msg.id, msg.duration, msg.peaks, decodedPeaks]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = speed;
    if (playing) {
      setPlayError(false);
      if (el.ended || (el.duration && el.currentTime >= el.duration - 0.05)) {
        el.currentTime = 0;
        setProgress(0);
        setCurrentSec(0);
      }
      void el.play().catch(() => {
        setPlayError(true);
        onEndedRef.current();
      });
    } else {
      el.pause();
    }
  }, [playing, speed]);

  const canPlay = Boolean(msg.audioUrl);

  function getEffectiveDuration(el: HTMLAudioElement | null): number {
    if (el && el.duration && Number.isFinite(el.duration) && el.duration > 0) return el.duration;
    if (decodedDuration && decodedDuration > 0) return decodedDuration;
    return msg.duration > 0 ? msg.duration : 0;
  }

  function handleSeekRatio(ratio: number) {
    if (!canPlay) return;
    const el = audioRef.current;
    const total = getEffectiveDuration(el);
    if (el && total > 0) {
      el.currentTime = ratio * total;
      setCurrentSec(el.currentTime);
    }
    setProgress(ratio);
    if (!playing) {
      onToggle();
    }
  }

  function toggleSpeed() {
    const next: 1 | 1.25 = speed === 1 ? 1.25 : 1;
    setSpeed(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  }

  const shownTime =
    playing || currentSec > 0
      ? `${formatClock(currentSec)} / ${formatClock(msg.duration)}`
      : formatClock(msg.duration);

  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <div
        className={`conversation-bubble w-full max-w-[85%] border-[1.5px] px-4 py-3 transition-colors ${
          mine
            ? "rounded-[1.45rem] rounded-br-sm border-foreground/15 bg-accent/14 text-foreground shadow-[0_2px_0_color-mix(in_srgb,var(--foreground)_10%,transparent)]"
            : "rounded-[1.45rem] rounded-bl-sm border-foreground/15 bg-card text-foreground shadow-[0_2px_0_color-mix(in_srgb,var(--foreground)_8%,transparent)]"
        }`}
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => canPlay && onToggle()}
            disabled={!canPlay}
            aria-label={playing ? "Pozastaviť hlasovku" : "Prehrať hlasovku"}
            className={`grid size-12 shrink-0 place-items-center rounded-full transition-transform active:scale-95 disabled:opacity-40 cursor-pointer ${
              playing
                ? "bg-coral text-coral-foreground"
                : mine
                  ? "bg-accent text-accent-foreground"
                  : "bg-muted text-foreground"
            }`}
          >
            {playing ? <Pause className="size-4" /> : <Play className="size-4 translate-x-[1px]" />}
          </button>

          <VoiceWaveformScrubber
            peaks={bars}
            progress={progress}
            disabled={!canPlay}
            tone={playing ? "coral" : "accent"}
            label="Priebeh hlasovej správy"
            onSeek={handleSeekRatio}
          />

          <button
            type="button"
            onClick={toggleSpeed}
            aria-label="Rýchlosť prehrávania"
            className="min-h-11 shrink-0 rounded-full bg-muted px-3 py-1 text-xs font-semibold tabular-nums text-foreground transition-colors hover:bg-accent/15 cursor-pointer"
          >
            {speed}×
          </button>
        </div>

        <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
          <span>{mine ? "Tvoja odpoveď" : "Hlasová správa"}</span>
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            {!mine && listened && (
              <span className="inline-flex items-center gap-0.5 text-xs text-accent-ink">
                <Check className="size-3" />
                vypočuté
              </span>
            )}
            <span>{shownTime}</span>
          </span>
        </div>

        {playError && (
          <p role="alert" className="mt-1.5 text-xs text-destructive">
            Hlasovú správu sa nepodarilo prehrať. Skús to znova.
          </p>
        )}

        {canPlay && (
          <audio
            ref={audioRef}
            src={msg.audioUrl}
            preload="metadata"
            playsInline
            onTimeUpdate={(e) => {
              const a = e.currentTarget;
              setCurrentSec(a.currentTime);
              const total = getEffectiveDuration(a);
              if (total > 0) {
                setProgress(Math.min(1, a.currentTime / total));
              }
            }}
            onEnded={() => {
              setProgress(1);
              setCurrentSec(0);
              setListened(true);
              if (!mine) {
                try {
                  localStorage.setItem(`antidote:voice-listened:${msg.id}`, "true");
                } catch {
                  // Playback remains available when local storage is disabled.
                }
              }
              if (audioRef.current) {
                audioRef.current.currentTime = 0;
              }
              onEndedRef.current();
            }}
            onError={() => {
              setPlayError(true);
              onEndedRef.current();
            }}
          />
        )}
      </div>
    </div>
  );
}
