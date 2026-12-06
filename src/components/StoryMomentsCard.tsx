import {
  ArrowLeft,
  ArrowRight,
  Camera,
  ChevronLeft,
  ChevronRight,
  Film,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHaptic } from "@/hooks/use-haptics";

const STORY_MOMENT_SECONDS = 3;

export type StoryMomentItem = {
  url: string;
  prompt?: string | null;
};

export type StoryMomentSlot = {
  slot: number;
  url?: string | null;
  prompt?: string | null;
};

type NormalizedSlot = {
  slot: number;
  url: string;
  prompt?: string | null;
};

function normalizeMoments(
  videos: ReadonlyArray<string | StoryMomentItem>,
  slots?: ReadonlyArray<StoryMomentSlot>,
): NormalizedSlot[] {
  if (slots && slots.length > 0) {
    return slots.map((entry) => ({
      slot: entry.slot,
      url: entry.url ?? "",
      prompt: entry.prompt,
    }));
  }
  return videos
    .map((entry, idx) =>
      typeof entry === "string"
        ? { slot: idx, url: entry }
        : { slot: idx, url: entry.url, prompt: entry.prompt },
    )
    .filter((entry) => Boolean(entry.url));
}

export function StoryMomentsCard({
  videos = [],
  slots,
  name,
  age,
  prompt,
  onNextProfile,
  onPrevProfile,
  onRecord,
  onUpload,
  onRemove,
  onMove,
  busy = false,
  videoLabelPrefix = "Profilové video",
  className = "",
}: {
  videos?: ReadonlyArray<string | StoryMomentItem>;
  slots?: ReadonlyArray<StoryMomentSlot>;
  name?: string | null;
  age?: number | null;
  prompt?: string | null;
  onNextProfile?: () => void;
  onPrevProfile?: () => void;
  onRecord?: (slot: number) => void;
  onUpload?: (slot: number) => void;
  onRemove?: (slot: number) => void;
  onMove?: (slot: number, direction: -1 | 1) => void;
  busy?: boolean;
  videoLabelPrefix?: string;
  className?: string;
}) {
  const haptic = useHaptic();
  const isSlotMode = Boolean(slots && slots.length > 0);
  const items = useMemo(() => normalizeMoments(videos, slots), [slots, videos]);
  const [rawIndex, setRawIndex] = useState(0);
  const activeIndex = items.length ? Math.min(rawIndex, items.length - 1) : 0;
  const activeItem = items[activeIndex];
  const hasVideo = Boolean(activeItem?.url);
  const [muted, setMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const [videoFailed, setVideoFailed] = useState(false);
  const [dragX, setDragX] = useState(0);
  const [slideDirection, setSlideDirection] = useState<-1 | 1 | 0>(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const dragState = useRef<{ x: number; y: number; axis: "x" | "y" | null; moved: boolean } | null>(
    null,
  );
  const thresholdTicked = useRef(false);
  const prevItemsRef = useRef(items);

  const loopSeconds = STORY_MOMENT_SECONDS;

  // When an empty slot gets filled and reordered (e.g., Slot 4 moves into filled slots), follow it.
  useEffect(() => {
    const prevItems = prevItemsRef.current;
    prevItemsRef.current = items;
    if (!isSlotMode || !items.length) return;
    const prevActive = prevItems[Math.min(rawIndex, Math.max(0, prevItems.length - 1))];
    if (!prevActive || prevActive.url) return;
    const nextIdx = items.findIndex(
      (entry) => entry.slot === prevActive.slot && Boolean(entry.url),
    );
    if (nextIdx !== -1 && nextIdx !== rawIndex) {
      setRawIndex(nextIdx);
    }
  }, [isSlotMode, items, rawIndex]);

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
      setSlideDirection(-1);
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
      setSlideDirection(-1);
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
      setSlideDirection(1);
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
      setSlideDirection(1);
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
  const canManage = isSlotMode && Boolean(onRemove || onMove);
  const canMoveLeft = Boolean(onMove) && activeIndex > 0 && Boolean(items[activeIndex - 1]?.url);
  const canMoveRight =
    Boolean(onMove) && activeIndex < items.length - 1 && Boolean(items[activeIndex + 1]?.url);

  return (
    <div
      className={`story-moments-card relative mx-auto aspect-[4/5] w-full max-w-sm select-none overflow-hidden rounded-3xl touch-pan-y ${
        hasVideo
          ? "bg-[#121011] shadow-[0_20px_48px_-16px_rgba(0,0,0,0.48)]"
          : "border border-border bg-[#F7F4EF] shadow-[0_14px_34px_-16px_rgba(30,24,23,0.18)] dark:bg-muted dark:shadow-[0_20px_48px_-16px_rgba(0,0,0,0.48)]"
      } ${className}`}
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
            idx < activeIndex
              ? 100
              : idx > activeIndex
                ? 0
                : hasVideo
                  ? Math.round(progress * 1000) / 10
                  : 100;
          return (
            <div
              key={`${idx}:${item.slot}:${item.url}`}
              className={`h-[3px] flex-1 overflow-hidden rounded-full ${
                hasVideo ? "bg-white/30" : "bg-[#1E1817]/15 dark:bg-white/25"
              }`}
            >
              <div
                className={`h-full rounded-full ${
                  hasVideo ? "bg-white" : "bg-[#1E1817] dark:bg-white"
                }`}
                style={{ width: `${fillPct}%` }}
              />
            </div>
          );
        })}
      </div>

      {/* Active slot slide */}
      <div
        key={`${activeIndex}:${activeItem.slot}:${activeItem.url ? "video" : "empty"}`}
        data-slide-dir={slideDirection}
        className="story-moment-slide relative size-full"
      >
        {hasVideo ? (
          <>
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
                if (
                  Number.isFinite(v.duration) &&
                  v.duration > 3.2 &&
                  v.currentTime >= loopSeconds
                ) {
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

            {/* Top-right compact management buttons for editable profile slots */}
            {canManage && (
              <div className="absolute right-3 top-6 z-20 flex items-center gap-1.5">
                {onMove && (
                  <>
                    <button
                      type="button"
                      disabled={!canMoveLeft || busy}
                      aria-label={`Posunúť video ${activeItem.slot + 1} doľava`}
                      onClick={(e) => {
                        e.stopPropagation();
                        haptic("tap");
                        setSlideDirection(-1);
                        onMove(activeItem.slot, -1);
                        setRawIndex(activeIndex - 1);
                      }}
                      className="flex size-9 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-md transition hover:bg-black/65 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-white"
                    >
                      <ArrowLeft className="size-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={!canMoveRight || busy}
                      aria-label={`Posunúť video ${activeItem.slot + 1} doprava`}
                      onClick={(e) => {
                        e.stopPropagation();
                        haptic("tap");
                        setSlideDirection(1);
                        onMove(activeItem.slot, 1);
                        setRawIndex(activeIndex + 1);
                      }}
                      className="flex size-9 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-md transition hover:bg-black/65 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-white"
                    >
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </button>
                  </>
                )}
                {onRemove && (
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Odstrániť video ${activeItem.slot + 1}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(activeItem.slot);
                    }}
                    className="flex size-9 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-md transition hover:bg-destructive/80 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-white"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                )}
              </div>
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
          </>
        ) : (
          <div className="flex size-full flex-col items-center justify-center px-12 text-center">
            <div className="mb-3 flex size-14 items-center justify-center rounded-full border border-border bg-card/80 text-foreground/75 shadow-xs">
              <Film className="size-6" aria-hidden="true" />
            </div>
            <p className="font-display text-lg font-bold text-foreground">
              {`Slot ${activeIndex + 1} z ${items.length}`}
            </p>
            <p className="mt-1 max-w-[22ch] text-sm text-muted-foreground">
              Pridaj krátke 3-sekundové video do tohto slotu.
            </p>
            <div className="relative z-20 mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {onRecord && (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Nahrať video ${activeItem.slot + 1} kamerou`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRecord(activeItem.slot);
                  }}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground shadow-xs transition hover:opacity-95 active:scale-[0.98] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <Camera className="size-4 shrink-0" aria-hidden="true" />
                  <span>Nahrať</span>
                </button>
              )}
              {onUpload && (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Nahrať video ${activeItem.slot + 1} z galérie`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpload(activeItem.slot);
                  }}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 text-sm font-semibold text-foreground shadow-xs transition hover:bg-muted active:scale-[0.98] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <Upload className="size-4 shrink-0" aria-hidden="true" />
                  <span>Z galérie</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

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
            className={`absolute left-2.5 top-1/2 z-20 flex size-9 -translate-y-1/2 items-center justify-center rounded-full backdrop-blur-sm transition focus-visible:outline-2 ${
              hasVideo
                ? "bg-black/35 text-white/90 hover:bg-black/55 focus-visible:outline-white"
                : "bg-[#1E1817]/15 text-[#1E1817] hover:bg-[#1E1817]/25 focus-visible:outline-foreground dark:bg-white/15 dark:text-white dark:hover:bg-white/25"
            }`}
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
            className={`absolute right-2.5 top-1/2 z-20 flex size-9 -translate-y-1/2 items-center justify-center rounded-full backdrop-blur-sm transition focus-visible:outline-2 ${
              hasVideo
                ? "bg-black/35 text-white/90 hover:bg-black/55 focus-visible:outline-white"
                : "bg-[#1E1817]/15 text-[#1E1817] hover:bg-[#1E1817]/25 focus-visible:outline-foreground dark:bg-white/15 dark:text-white dark:hover:bg-white/25"
            }`}
          >
            <ChevronRight className="size-5" aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  );
}
