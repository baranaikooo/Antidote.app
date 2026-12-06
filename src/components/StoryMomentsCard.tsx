import { ChevronLeft, ChevronRight, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHaptic } from "@/hooks/use-haptics";

const STORY_MOMENT_SECONDS = 3;

export type StoryMomentItem = {
  url: string;
  prompt?: string | null;
};

function normalizeMoments(videos: ReadonlyArray<string | StoryMomentItem>): StoryMomentItem[] {
  return videos
    .map((entry) => (typeof entry === "string" ? { url: entry } : entry))
    .filter((entry) => Boolean(entry.url));
}

export function StoryMomentsCard({
  videos,
  name,
  age,
  prompt,
  onNextProfile,
  onPrevProfile,
  videoLabelPrefix = "Profilové video",
  className = "",
}: {
  videos: ReadonlyArray<string | StoryMomentItem>;
  name?: string | null;
  age?: number | null;
  prompt?: string | null;
  onNextProfile?: () => void;
  onPrevProfile?: () => void;
  videoLabelPrefix?: string;
  className?: string;
}) {
  const haptic = useHaptic();
  const items = useMemo(() => normalizeMoments(videos), [videos]);
  const [rawIndex, setRawIndex] = useState(0);
  const activeIndex = items.length ? Math.min(rawIndex, items.length - 1) : 0;
  const activeItem = items[activeIndex];
  const [muted, setMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const [videoFailed, setVideoFailed] = useState(false);
  const [dragX, setDragX] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const dragState = useRef<{ x: number; y: number; axis: "x" | "y" | null; moved: boolean } | null>(
    null,
  );
  const thresholdTicked = useRef(false);

  const loopSeconds = STORY_MOMENT_SECONDS;

  useEffect(() => {
    setProgress(0);
    setVideoFailed(false);
  }, [activeIndex, activeItem?.url]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = muted;
  }, [muted, activeItem?.url]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !activeItem?.url) return;
    el.currentTime = 0;
    const playPromise = el.play?.();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => {});
    }
  }, [activeItem?.url]);

  useEffect(() => {
    if (!activeItem?.url || videoFailed) return;
    let rafId = 0;
    const fallbackStart = performance.now();

    const tick = (now: number) => {
      const el = videoRef.current;
      if (el && Number.isFinite(el.duration) && el.duration > 0) {
        const effectiveDuration = Math.min(loopSeconds, el.duration);
        const ratio = Math.max(
          0,
          Math.min(1, (el.currentTime % effectiveDuration) / effectiveDuration),
        );
        setProgress(ratio);
      } else {
        const elapsed = ((now - fallbackStart) / 1000) % loopSeconds;
        setProgress(elapsed / loopSeconds);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [activeItem?.url, loopSeconds, videoFailed]);

  const goPrev = useCallback(() => {
    if (!items.length) return;
    if (activeIndex > 0) {
      haptic("tap");
      setRawIndex(activeIndex - 1);
      return;
    }
    if (onPrevProfile) {
      haptic("tap");
      onPrevProfile();
      return;
    }
    if (items.length > 1) {
      haptic("tap");
      setRawIndex(items.length - 1);
    } else if (videoRef.current) {
      haptic("tap");
      videoRef.current.currentTime = 0;
      setProgress(0);
    }
  }, [activeIndex, haptic, items.length, onPrevProfile]);

  const goNext = useCallback(() => {
    if (!items.length) return;
    if (activeIndex < items.length - 1) {
      haptic("tap");
      setRawIndex(activeIndex + 1);
      return;
    }
    if (onNextProfile) {
      haptic("tap");
      onNextProfile();
      return;
    }
    if (items.length > 1) {
      haptic("tap");
      setRawIndex(0);
    } else if (videoRef.current) {
      haptic("tap");
      videoRef.current.currentTime = 0;
      setProgress(0);
    }
  }, [activeIndex, haptic, items.length, onNextProfile]);

  if (!items.length) {
    return <p>Na profile zatiaľ nemáš žiadne videá.</p>;
  }

  const caption = activeItem.prompt?.trim() || prompt?.trim() || "";
  const identityLabel = name
    ? `${name}${typeof age === "number" && age > 0 ? `, ${age}` : ""}`
    : "";
  const showSideArrows = items.length > 1 || Boolean(onPrevProfile) || Boolean(onNextProfile);

  return (
    <div
      className={`story-moments-card relative mx-auto aspect-[4/5] w-full max-w-sm select-none overflow-hidden rounded-3xl bg-[#121011] shadow-[0_20px_48px_-16px_rgba(0,0,0,0.48)] touch-pan-y ${className}`}
      style={{
        transform: dragX
          ? `translate3d(${dragX}px, 0, 0) rotate(${(dragX * 0.025).toFixed(2)}deg)`
          : undefined,
        transition: dragX ? "none" : "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)",
      }}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement | null)?.closest("button")) return;
        dragState.current = { x: e.clientX, y: e.clientY, axis: null, moved: false };
        thresholdTicked.current = false;
      }}
      onPointerMove={(e) => {
        const state = dragState.current;
        if (!state) return;
        const dx = e.clientX - state.x;
        const dy = e.clientY - state.y;
        if (!state.axis) {
          if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
          state.axis = Math.abs(dx) > Math.abs(dy) * 1.15 ? "x" : "y";
        }
        if (state.axis !== "x") return;
        state.moved = true;
        const clamped = Math.max(-110, Math.min(110, dx));
        if (Math.abs(dx) >= 48 && !thresholdTicked.current) {
          thresholdTicked.current = true;
          haptic("tick");
        }
        setDragX(clamped);
      }}
      onPointerUp={(e) => {
        const state = dragState.current;
        dragState.current = null;
        setDragX(0);
        if (!state) return;

        const dx = e.clientX - state.x;
        const dy = e.clientY - state.y;
        if (state.axis === "x" && state.moved) {
          if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.15) {
            if (dx < 0) goNext();
            else goPrev();
          }
          return;
        }

        if ((e.target as HTMLElement | null)?.closest("button")) return;
        if (Math.abs(dx) >= 10 || Math.abs(dy) >= 10) return;

        const rect = e.currentTarget.getBoundingClientRect();
        if (rect.width <= 0) return;
        const relX = (e.clientX - rect.left) / rect.width;
        if (relX < 1 / 3) goPrev();
        else if (relX > 2 / 3) goNext();
      }}
      onPointerCancel={() => {
        dragState.current = null;
        thresholdTicked.current = false;
        setDragX(0);
      }}
    >
      {/* Top segmented progress bars */}
      <div
        className="pointer-events-none absolute inset-x-3 top-3 z-20 flex items-center gap-1.5"
        aria-hidden="true"
      >
        {items.map((item, idx) => {
          const fillPct =
            idx < activeIndex ? 100 : idx > activeIndex ? 0 : Math.round(progress * 1000) / 10;
          return (
            <div
              key={`${idx}:${item.url}`}
              className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/30"
            >
              <div className="h-full rounded-full bg-white" style={{ width: `${fillPct}%` }} />
            </div>
          );
        })}
      </div>

      {/* Video moment */}
      <video
        key={activeItem.url}
        ref={videoRef}
        src={activeItem.url}
        autoPlay
        loop
        muted={muted}
        playsInline
        preload="auto"
        aria-label={`${videoLabelPrefix} ${activeIndex + 1}`}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (Number.isFinite(v.duration) && v.duration > 3.2 && v.currentTime >= loopSeconds) {
            v.currentTime = 0;
          }
        }}
        onError={() => setVideoFailed(true)}
        className="size-full bg-black object-cover"
      />

      {videoFailed && (
        <div
          role="alert"
          className="absolute inset-0 z-10 grid place-items-center bg-black/70 px-6 text-center text-sm font-medium text-white/90"
        >
          Moment sa nepodarilo načítať.
        </div>
      )}

      {/* Subtle side arrows */}
      {showSideArrows && (
        <>
          <button
            type="button"
            aria-label="Predošlý moment"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            className="absolute left-2.5 top-1/2 z-20 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white/90 backdrop-blur-sm transition hover:bg-black/55 focus-visible:outline-2 focus-visible:outline-white"
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Nasledujúci moment"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            className="absolute right-2.5 top-1/2 z-20 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white/90 backdrop-blur-sm transition hover:bg-black/55 focus-visible:outline-2 focus-visible:outline-white"
          >
            <ChevronRight className="size-5" aria-hidden="true" />
          </button>
        </>
      )}

      {/* Bottom dark gradient overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-2/5 bg-gradient-to-t from-black/85 via-black/45 to-transparent"
      />

      {/* Bottom identity, prompt, and speaker toggle */}
      <div className="absolute inset-x-0 bottom-0 z-20 flex items-end justify-between gap-3 p-4 pt-10">
        <div className="min-w-0 flex-1">
          {identityLabel && (
            <p className="truncate font-display text-xl font-bold leading-tight text-white drop-shadow-sm">
              {identityLabel}
            </p>
          )}
          {caption && (
            <p className="mt-1 line-clamp-2 text-sm leading-snug text-white/90 drop-shadow-sm">
              {caption}
            </p>
          )}
        </div>
        <button
          type="button"
          aria-label={muted ? "Zapnúť zvuk" : "Vypnúť zvuk"}
          aria-pressed={!muted}
          onClick={(e) => {
            e.stopPropagation();
            haptic("tap");
            setMuted((prev) => !prev);
          }}
          className="flex size-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-md transition hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-white"
        >
          {muted ? (
            <VolumeX className="size-4" aria-hidden="true" />
          ) : (
            <Volume2 className="size-4" aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
}
