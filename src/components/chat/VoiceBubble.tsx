import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Pause, Play } from "lucide-react";
import { buildDeterministicWaveform } from "@/lib/voice-waveform";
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
    if (msg.peaks?.length || !msg.audioUrl) return;
    const AudioContextClass = window.AudioContext;
    if (!AudioContextClass) return;
    const controller = new AbortController();
    const context = new AudioContextClass();

    async function readWaveform() {
      try {
        const response = await fetch(msg.audioUrl!, { signal: controller.signal });
        if (!response.ok) return;
        const buffer = await context.decodeAudioData(await response.arrayBuffer());
        if (controller.signal.aborted) return;
        const samples = buffer.getChannelData(0);
        const peaks = Array.from({ length: BAR_COUNT }, (_, index) => {
          const start = Math.floor((index * samples.length) / BAR_COUNT);
          const end = Math.floor(((index + 1) * samples.length) / BAR_COUNT);
          let peak = 0;
          for (let i = start; i < end; i++) peak = Math.max(peak, Math.abs(samples[i]));
          return peak;
        });
        const maximum = Math.max(0.08, ...peaks);
        setDecodedPeaks(peaks.map((peak) => Math.max(0.16, peak / maximum)));
      } catch {
        // Keep the existing fallback waveform when decoding is unavailable.
      } finally {
        void context.close().catch(() => {});
      }
    }

    void readWaveform();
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
      if (el.ended || (el.duration && el.currentTime >= el.duration - 0.05)) {
        el.currentTime = 0;
        setProgress(0);
        setCurrentSec(0);
      }
      void el.play().catch(() => onEndedRef.current());
    } else {
      el.pause();
    }
  }, [playing, speed]);

  const canPlay = Boolean(msg.audioUrl);

  function handleSeekRatio(ratio: number) {
    if (!canPlay) return;
    const el = audioRef.current;
    if (el && el.duration && Number.isFinite(el.duration)) {
      el.currentTime = ratio * el.duration;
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

        {canPlay && (
          <audio
            ref={audioRef}
            src={msg.audioUrl}
            preload="metadata"
            playsInline
            onTimeUpdate={(e) => {
              const a = e.currentTarget;
              setCurrentSec(a.currentTime);
              if (a.duration && Number.isFinite(a.duration)) {
                setProgress(a.currentTime / a.duration);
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
            onError={() => onEndedRef.current()}
          />
        )}
      </div>
    </div>
  );
}
