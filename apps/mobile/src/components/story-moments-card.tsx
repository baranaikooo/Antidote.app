import { illustration, Radius } from "@/theme";
import { useEvent } from "expo";
import { useFocusEffect } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Film,
  Star,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from "lucide-react-native";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { MotionPressable } from "@/components/motion-pressable";
import { swipeDirection } from "@/lib/discover-swipe";
import { useHaptic } from "@/lib/haptics";
import {
  SNIPPET_BUFFER,
  SNIPPET_SECONDS,
  stableVideoKey,
  toCachedVideoSource,
} from "@/lib/snippet-video-limits";
import { useAppLocale } from "@/lib/locale-context";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";

export type StoryMomentItem = {
  url: string;
  prompt?: string | null;
};

export type StoryMomentSlot = {
  slot: number;
  url?: string | null;
  prompt?: string | null;
  revision?: number;
};

type NormalizedSlot = {
  slot: number;
  url: string;
  prompt?: string | null;
  revision?: number;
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
      revision: entry.revision,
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

const StoryProgressBars = memo(function StoryProgressBars({
  items,
  activeIndex,
  hasVideo,
  trackColor,
  fillColor,
  listenerRef,
}: {
  items: ReadonlyArray<NormalizedSlot>;
  activeIndex: number;
  hasVideo: boolean;
  trackColor: string;
  fillColor: string;
  listenerRef: React.RefObject<((ratio: number) => void) | null>;
}) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    setProgress(0);
    listenerRef.current = setProgress;
    return () => {
      if (listenerRef.current === setProgress) listenerRef.current = null;
    };
  }, [activeIndex, hasVideo, listenerRef]);

  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 12,
        left: 12,
        right: 12,
        zIndex: 20,
        flexDirection: "row",
        gap: 5,
      }}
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
          <View
            key={`${idx}:${item.slot}:${stableVideoKey(item.url)}`}
            style={{
              flex: 1,
              height: 3,
              borderRadius: Radius.pill,
              backgroundColor: trackColor,
              overflow: "hidden",
            }}
          >
            <View
              style={{
                width: `${fillPct}%`,
                height: "100%",
                borderRadius: Radius.pill,
                backgroundColor: fillColor,
              }}
            />
          </View>
        );
      })}
    </View>
  );
});

function StoryVideoSurface({
  url,
  muted,
  active,
  paused,
  failed,
  onProgress,
  onError,
}: {
  url: string;
  muted: boolean;
  active: boolean;
  paused: boolean;
  failed: boolean;
  onProgress: (ratio: number) => void;
  onError: () => void;
}) {
  const [focused, setFocused] = useState(true);
  const [loadedUrl, setLoadedUrl] = useState(url);
  const [firstFrameReady, setFirstFrameReady] = useState(false);

  useEffect(() => {
    if (stableVideoKey(url) !== stableVideoKey(loadedUrl)) {
      setLoadedUrl(url);
      setFirstFrameReady(false);
    }
  }, [loadedUrl, url]);

  const player = useVideoPlayer(toCachedVideoSource(loadedUrl), (clip) => {
    clip.bufferOptions = SNIPPET_BUFFER;
    clip.loop = true;
    clip.muted = muted;
    clip.timeUpdateEventInterval = 0.05;
    if (active && !paused) clip.play();
  });

  const status = useEvent(player, "statusChange");
  const timeUpdate = useEvent(player, "timeUpdate");

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => {
        setFocused(false);
        player.pause();
      };
    }, [player]),
  );

  useEffect(() => {
    if (active && focused && !paused) {
      player.play();
    } else {
      player.pause();
      if (!active) player.currentTime = 0;
    }
  }, [active, focused, paused, player]);

  useEffect(() => {
    player.muted = muted;
  }, [muted, player]);

  useEffect(() => {
    if (status?.status === "readyToPlay") {
      setFirstFrameReady(true);
    } else if (status?.status === "error") {
      if (url !== loadedUrl) {
        setLoadedUrl(url);
        setFirstFrameReady(false);
      } else {
        onError();
      }
    }
  }, [loadedUrl, onError, status?.status, url]);

  useEffect(() => {
    if (!active) return;
    const duration =
      Number.isFinite(player.duration) && player.duration > 0
        ? Math.min(SNIPPET_SECONDS, player.duration)
        : SNIPPET_SECONDS;
    const current = timeUpdate?.currentTime ?? player.currentTime ?? 0;
    if (Number.isFinite(player.duration) && player.duration > 3.2 && current >= SNIPPET_SECONDS) {
      player.currentTime = 0;
    }
    onProgress(Math.max(0, Math.min(1, (current % duration) / duration)));
  }, [active, onProgress, player, timeUpdate?.currentTime]);

  return (
    <View style={StyleSheet.absoluteFill}>
      <VideoView
        player={player}
        nativeControls={false}
        contentFit="cover"
        surfaceType="textureView"
        onFirstFrameRender={() => setFirstFrameReady(true)}
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { opacity: firstFrameReady ? 1 : 0 }]}
      />
      {active && !firstFrameReady && !failed && (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}
        >
          <ActivityIndicator size="small" color="rgba(255, 255, 255, 0.72)" />
        </View>
      )}
    </View>
  );
}

export function StoryMomentsCard({
  videos = [],
  slots,
  name,
  age,
  prompt,
  variant = "card",
  hideIdentity = false,
  paused = false,
  onPressCard,
  onNextProfile,
  onPrevProfile,
  onRecord,
  onUpload,
  onRemove,
  onSetLead,
  busy = false,
}: {
  videos?: ReadonlyArray<string | StoryMomentItem>;
  slots?: ReadonlyArray<StoryMomentSlot>;
  name?: string | null;
  age?: number | null;
  prompt?: string | null;
  variant?: "card" | "hero";
  hideIdentity?: boolean;
  paused?: boolean;
  onPressCard?: () => void;
  onNextProfile?: () => void;
  onPrevProfile?: () => void;
  onRecord?: (slot: number) => void;
  onUpload?: (slot: number) => void;
  onRemove?: (slot: number) => void;
  onSetLead?: (slot: number) => void;
  busy?: boolean;
}) {
  const { palette, isDark } = useAppTheme();
  const { t } = useAppLocale();
  const haptic = useHaptic();
  const reduceMotion = useReducedMotion();

  const isSlotMode = Boolean(slots && slots.length > 0);
  const items = useMemo(() => normalizeMoments(videos, slots), [slots, videos]);
  const [rawIndex, setRawIndex] = useState(0);
  const activeIndex = items.length ? Math.min(rawIndex, items.length - 1) : 0;
  const activeItem = items[activeIndex];
  const hasVideo = Boolean(activeItem?.url);
  const [muted, setMuted] = useState(true);
  const progressListenerRef = useRef<((ratio: number) => void) | null>(null);
  const [failedSlots, setFailedSlots] = useState<Record<string, boolean>>({});
  const [cardWidth, setCardWidth] = useState(0);

  const handleProgress = useCallback((ratio: number) => {
    progressListenerRef.current?.(ratio);
  }, []);

  const prevItemsRef = useRef(items);
  const cardWidthSV = useSharedValue(0);
  const activeIndexSV = useSharedValue(activeIndex);
  const trackX = useSharedValue(0);
  const releaseVelocitySV = useSharedValue(0);
  const countSV = useSharedValue(items.length);
  const hasPrevProfileSV = useSharedValue(Boolean(onPrevProfile));
  const hasNextProfileSV = useSharedValue(Boolean(onNextProfile));

  const trackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: trackX.get() }],
  }));

  useEffect(() => {
    activeIndexSV.set(activeIndex);
    countSV.set(items.length);
    hasPrevProfileSV.set(Boolean(onPrevProfile));
    hasNextProfileSV.set(Boolean(onNextProfile));
  }, [
    activeIndex,
    activeIndexSV,
    countSV,
    hasNextProfileSV,
    hasPrevProfileSV,
    items.length,
    onNextProfile,
    onPrevProfile,
  ]);

  useEffect(() => {
    if (cardWidth <= 0) return;
    const targetX = -activeIndex * cardWidth;
    if (reduceMotion) {
      trackX.set(targetX);
      releaseVelocitySV.set(0);
      return;
    }
    const velocity = releaseVelocitySV.get();
    releaseVelocitySV.set(0);
    trackX.set(
      withSpring(targetX, {
        damping: 28,
        stiffness: 320,
        mass: 0.85,
        overshootClamping: true,
        velocity,
        reduceMotion: ReduceMotion.System,
      }),
    );
  }, [activeIndex, cardWidth, reduceMotion, releaseVelocitySV, trackX]);

  const handleCardLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextWidth = Math.round(event.nativeEvent.layout.width);
      if (nextWidth > 0 && nextWidth !== cardWidth) {
        setCardWidth(nextWidth);
        cardWidthSV.set(nextWidth);
        trackX.set(-activeIndexSV.get() * nextWidth);
      }
    },
    [activeIndexSV, cardWidth, cardWidthSV, trackX],
  );

  // Follow newly filled slot if it moved into the filled prefix.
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
    progressListenerRef.current?.(0);
  }, [activeIndex, activeItem?.url]);

  const goPrev = useCallback(() => {
    if (!items.length) return;
    if (activeIndex > 0) {
      haptic("tick");
      setRawIndex(activeIndex - 1);
      return;
    }
    if (onPrevProfile) {
      haptic("tap");
      onPrevProfile();
      return;
    }
    if (items.length > 1) {
      haptic("tick");
      setRawIndex(items.length - 1);
    }
  }, [activeIndex, haptic, items.length, onPrevProfile]);

  const goNext = useCallback(() => {
    if (!items.length) return;
    if (activeIndex < items.length - 1) {
      haptic("tick");
      setRawIndex(activeIndex + 1);
      return;
    }
    if (onNextProfile) {
      haptic("tap");
      onNextProfile();
      return;
    }
    if (items.length > 1) {
      haptic("tick");
      setRawIndex(0);
    }
  }, [activeIndex, haptic, items.length, onNextProfile]);

  const swipe = usePanGesture({
    enabled: items.length > 1 || Boolean(onPrevProfile) || Boolean(onNextProfile),
    activeOffsetX: [-12, 12],
    failOffsetY: [-14, 14],
    onUpdate: ({ translationX }) => {
      "worklet";
      if (reduceMotion) return;
      const width = cardWidthSV.get();
      if (width <= 0) return;
      const idx = activeIndexSV.get();
      const count = countSV.get();
      const base = -idx * width;
      const atStart = idx === 0 && translationX > 0;
      const atEnd = idx === count - 1 && translationX < 0;
      if (atStart) {
        const resistance = hasPrevProfileSV.get() ? 0.45 : 0.22;
        trackX.set(base + translationX * resistance);
        return;
      }
      if (atEnd) {
        const resistance = hasNextProfileSV.get() ? 0.45 : 0.22;
        trackX.set(base + translationX * resistance);
        return;
      }
      trackX.set(base + Math.max(-width, Math.min(width, translationX)));
    },
    onDeactivate: ({ canceled, translationX, translationY, velocityX }) => {
      "worklet";
      const width = cardWidthSV.get();
      const idx = activeIndexSV.get();
      const count = countSV.get();
      const draggedEnough =
        !canceled &&
        width > 0 &&
        Math.abs(translationX) > Math.abs(translationY) * 1.1 &&
        Math.abs(translationX) >= width * 0.24;
      const direction =
        swipeDirection(translationX, translationY, velocityX, canceled) ||
        (draggedEnough ? (translationX < 0 ? 1 : -1) : 0);

      if (direction === 1 && idx < count - 1) {
        releaseVelocitySV.set(velocityX);
        scheduleOnRN(goNext);
        return;
      }
      if (direction === -1 && idx > 0) {
        releaseVelocitySV.set(velocityX);
        scheduleOnRN(goPrev);
        return;
      }
      if (direction === 1 && idx === count - 1 && (hasNextProfileSV.get() || count > 1)) {
        releaseVelocitySV.set(0);
        scheduleOnRN(goNext);
        if (!hasNextProfileSV.get() || reduceMotion) return;
      }
      if (direction === -1 && idx === 0 && (hasPrevProfileSV.get() || count > 1)) {
        releaseVelocitySV.set(0);
        scheduleOnRN(goPrev);
        if (!hasPrevProfileSV.get() || reduceMotion) return;
      }
      if (!reduceMotion && width > 0) {
        trackX.set(
          withSpring(-idx * width, {
            damping: 28,
            stiffness: 320,
            mass: 0.85,
            overshootClamping: true,
            velocity: velocityX,
            reduceMotion: ReduceMotion.System,
          }),
        );
      }
    },
  });

  if (!items.length) {
    return (
      <Text style={{ color: palette.mutedForeground }}>
        {t("Na profile zatiaľ nemáš žiadne videá.", "Na profilu zatím nemáš žádná videa.", "No videos on this profile yet.")}
      </Text>
    );
  }

  const caption = activeItem.prompt?.trim() || prompt?.trim() || "";
  const identityLabel =
    !hideIdentity && name ? `${name}${typeof age === "number" && age > 0 ? `, ${age}` : ""}` : "";
  const showSideArrows = items.length > 1 || Boolean(onPrevProfile) || Boolean(onNextProfile);
  const canManage = isSlotMode && Boolean(onRemove || onSetLead || onRecord || onUpload);
  const isLead = activeIndex === 0 && hasVideo;
  const emptyBg = isDark ? palette.muted : "#F7F4EF";
  const emptyTrackBg = isDark ? "rgba(255, 255, 255, 0.24)" : "rgba(30, 24, 23, 0.16)";
  const emptyTrackFill = isDark ? "#ffffff" : "#1e1817";
  const isHero = variant === "hero";

  const renderSlide = (item: NormalizedSlot, idx: number, slideWidth?: number) => {
    const slideHasVideo = Boolean(item.url);
    const shouldMountVideo = slideHasVideo && Math.abs(idx - activeIndex) <= 1;
    const stableUrl = stableVideoKey(item.url);
    const failedKey = `${item.slot}:${stableUrl}:${item.revision ?? 0}`;
    const slideFailed = Boolean(failedSlots[failedKey]);
    return (
      <View
        key={`${item.slot}:${idx}`}
        style={
          slideWidth
            ? { width: slideWidth, height: "100%", overflow: "hidden" }
            : StyleSheet.absoluteFill
        }
      >
        {shouldMountVideo ? (
          <>
            <StoryVideoSurface
              key={`${stableUrl}:${item.revision ?? 0}`}
              url={item.url}
              muted={muted}
              active={idx === activeIndex}
              paused={paused}
              failed={slideFailed}
              onProgress={handleProgress}
              onError={() => setFailedSlots((prev) => ({ ...prev, [failedKey]: true }))}
            />

            {slideFailed && (
              <View
                style={[
                  StyleSheet.absoluteFill,
                  {
                    backgroundColor: "rgba(0,0,0,0.72)",
                    alignItems: "center",
                    justifyContent: "center",
                    paddingHorizontal: 24,
                  },
                ]}
              >
                <Text accessibilityRole="alert" style={{ color: "#ffffff", textAlign: "center" }}>
                  {t("Moment sa nepodarilo načítať.", "Moment se nepodařilo načíst.", "Could not load moment.")}
                </Text>
              </View>
            )}
          </>
        ) : null}
      </View>
    );
  };

  return (
    <GestureDetector gesture={swipe} touchAction="pan-y">
      <View
        onLayout={handleCardLayout}
        accessibilityLabel={t(
          `Profilové video ${activeIndex + 1}`,
          `Profilové video ${activeIndex + 1}`,
          `Profile video ${activeIndex + 1}`,
        )}
        style={{
          width: "100%",
          maxWidth: isHero ? undefined : 400,
          alignSelf: "center",
          aspectRatio: 4 / 5,
          borderRadius: isHero ? 0 : 24,
          borderCurve: "continuous",
          overflow: "hidden",
          backgroundColor: hasVideo ? "#121011" : emptyBg,
          borderWidth: isHero || hasVideo ? 0 : 1,
          borderColor: palette.border,
          boxShadow: isHero
            ? undefined
            : hasVideo
              ? "0 18px 40px -14px rgba(0, 0, 0, 0.45)"
              : "0 12px 28px -14px rgba(30, 24, 23, 0.16)",
        }}
      >
        <Animated.View
          style={[
            cardWidth > 0
              ? {
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: 0,
                  width: cardWidth * items.length,
                  flexDirection: "row",
                }
              : StyleSheet.absoluteFill,
            trackStyle,
          ]}
        >
          {items.map((item, idx) =>
            cardWidth > 0 || idx === activeIndex
              ? renderSlide(item, idx, cardWidth > 0 ? cardWidth : undefined)
              : null,
          )}
        </Animated.View>

        {/* Left & right third tap zones (placed beneath interactive controls) */}
        <View
          pointerEvents="box-none"
          style={[StyleSheet.absoluteFill, { flexDirection: "row", zIndex: 10 }]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Predošlý moment", "Předchozí moment", "Previous moment")}
            onPress={goPrev}
            style={{ flex: 1 }}
          />
          {onPressCard ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Zobraziť profil", "Zobrazit profil", "View profile")}
              onPress={onPressCard}
              style={{ flex: 1 }}
            />
          ) : (
            <View pointerEvents="none" style={{ flex: 1 }} />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Nasledujúci moment", "Následující moment", "Next moment")}
            onPress={goNext}
            style={{ flex: 1 }}
          />
        </View>

        {/* Top segmented progress bars */}
        <StoryProgressBars
          items={items}
          activeIndex={activeIndex}
          hasVideo={hasVideo}
          trackColor={hasVideo ? "rgba(255, 255, 255, 0.32)" : emptyTrackBg}
          fillColor={hasVideo ? "#ffffff" : emptyTrackFill}
          listenerRef={progressListenerRef}
        />

        {/* Empty slot card content (rendered above tap zones so buttons always receive taps) */}
        {!hasVideo && (
          <View
            pointerEvents="box-none"
            style={[
              StyleSheet.absoluteFill,
              {
                zIndex: 20,
                alignItems: "center",
                justifyContent: "center",
                paddingHorizontal: 42,
              },
            ]}
          >
            <View
              pointerEvents="none"
              style={{
                width: 56,
                height: 56,
                borderRadius: 28,
                backgroundColor: activeIndex % 2 === 0 ? illustration.peach : illustration.mint,
                transform: [{ rotate: "-9deg" }],
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 12,
              }}
            >
              <Film size={28} color={illustration.ink} />
            </View>
            <Text
              pointerEvents="none"
              style={{
                color: palette.foreground,
                fontSize: 19,
                fontFamily: typography.title,
                textAlign: "center",
              }}
            >
              {t(
                `Video ${activeIndex + 1} z ${items.length}`,
                `Video ${activeIndex + 1} z ${items.length}`,
                `Video ${activeIndex + 1} of ${items.length}`,
              )}
            </Text>
            <Text
              pointerEvents="none"
              style={{
                color: palette.mutedForeground,
                fontSize: 13.5,
                lineHeight: 19,
                textAlign: "center",
                marginTop: 4,
              }}
            >
              {t(
                "Ukáž tri sekundy zo svojho dňa.",
                "Ukaž tři sekundy ze svého dne.",
                "Show three seconds from your day.",
              )}
            </Text>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: 10,
                marginTop: 18,
              }}
            >
              {onRecord && (
                <MotionPressable
                  accessibilityRole="button"
                  accessibilityLabel={t(
                    `Nahrať video ${activeItem.slot + 1} kamerou`,
                    `Nahrát video ${activeItem.slot + 1} kamerou`,
                    `Record video ${activeItem.slot + 1} with camera`,
                  )}
                  accessibilityState={{ disabled: busy }}
                  disabled={busy}
                  onPress={() => onRecord(activeItem.slot)}
                  style={{
                    minHeight: 44,
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                    borderRadius: Radius.pill,
                    backgroundColor: palette.accent,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 7,
                    opacity: busy ? 0.5 : 1,
                  }}
                >
                  <Camera size={16} color={palette.accentForeground} />
                  <Text
                    style={{
                      color: palette.accentForeground,
                      fontSize: 14,
                      fontFamily: typography.strong,
                    }}
                  >
                    {t("Nahrať", "Nahrát", "Record")}
                  </Text>
                </MotionPressable>
              )}
              {onUpload && (
                <MotionPressable
                  accessibilityRole="button"
                  accessibilityLabel={t(
                    `Nahrať video ${activeItem.slot + 1} z galérie`,
                    `Nahrát video ${activeItem.slot + 1} z galerie`,
                    `Upload video ${activeItem.slot + 1} from gallery`,
                  )}
                  accessibilityState={{ disabled: busy }}
                  disabled={busy}
                  onPress={() => onUpload(activeItem.slot)}
                  style={{
                    minHeight: 44,
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                    borderRadius: Radius.pill,
                    backgroundColor: palette.surface,
                    borderWidth: 1,
                    borderColor: palette.border,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 7,
                    opacity: busy ? 0.5 : 1,
                  }}
                >
                  <Upload size={16} color={palette.foreground} />
                  <Text
                    style={{
                      color: palette.foreground,
                      fontSize: 14,
                      fontFamily: typography.strong,
                    }}
                  >
                    {t("Z galérie", "Z galerie", "Gallery")}
                  </Text>
                </MotionPressable>
              )}
            </View>
          </View>
        )}

        {/* Top-right compact management buttons for editable filled slots */}
        {hasVideo && canManage && (
          <View
            pointerEvents="box-none"
            style={{
              position: "absolute",
              top: 24,
              right: 12,
              zIndex: 25,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
            }}
          >
            {onSetLead && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  isLead
                    ? t("Profilový videomoment", "Profilový videomoment", "Featured profile video")
                    : t(
                        `Nastaviť video ${activeItem.slot + 1} ako profilové`,
                        `Nastavit video ${activeItem.slot + 1} jako profilové`,
                        `Set video ${activeItem.slot + 1} as featured`,
                      )
                }
                accessibilityState={{ selected: isLead, disabled: busy }}
                disabled={busy}
                hitSlop={6}
                onPress={() => {
                  if (isLead || busy) return;
                  onSetLead(activeItem.slot);
                  setRawIndex(0);
                }}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: isLead ? "rgba(0, 0, 0, 0.58)" : "rgba(0, 0, 0, 0.48)",
                  borderWidth: 1,
                  borderColor: isLead ? "rgba(255, 209, 102, 0.65)" : "rgba(255, 255, 255, 0.18)",
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: busy ? 0.38 : 1,
                }}
              >
                <Star
                  size={16}
                  color={isLead ? "#FFD166" : "#ffffff"}
                  fill={isLead ? "#FFD166" : "none"}
                />
              </Pressable>
            )}
            {onRecord && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t(
                  `Nahrať video ${activeItem.slot + 1} znova`,
                  `Nahrát video ${activeItem.slot + 1} znovu`,
                  `Re-record video ${activeItem.slot + 1}`,
                )}
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                hitSlop={6}
                onPress={() => onRecord(activeItem.slot)}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: "rgba(0, 0, 0, 0.48)",
                  borderWidth: 1,
                  borderColor: "rgba(255, 255, 255, 0.18)",
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: busy ? 0.38 : 1,
                }}
              >
                <Camera size={16} color="#ffffff" />
              </Pressable>
            )}
            {onRemove && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t(
                  `Odstrániť video ${activeItem.slot + 1}`,
                  `Odstranit video ${activeItem.slot + 1}`,
                  `Remove video ${activeItem.slot + 1}`,
                )}
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                hitSlop={6}
                onPress={() => onRemove(activeItem.slot)}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: "rgba(0, 0, 0, 0.48)",
                  borderWidth: 1,
                  borderColor: "rgba(255, 255, 255, 0.18)",
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: busy ? 0.38 : 1,
                }}
              >
                <Trash2 size={16} color="#ffffff" />
              </Pressable>
            )}
          </View>
        )}

        {/* Subtle semi-transparent side arrows */}
        {showSideArrows && (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Predošlý moment", "Předchozí moment", "Previous moment")}
              hitSlop={10}
              onPress={goPrev}
              style={{
                position: "absolute",
                left: 10,
                top: "50%",
                marginTop: -18,
                zIndex: 25,
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: hasVideo
                  ? "rgba(0, 0, 0, 0.36)"
                  : isDark
                    ? "rgba(255, 255, 255, 0.16)"
                    : "rgba(30, 24, 23, 0.14)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ChevronLeft size={20} color={hasVideo ? "#ffffff" : palette.foreground} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Nasledujúci moment", "Následující moment", "Next moment")}
              hitSlop={10}
              onPress={goNext}
              style={{
                position: "absolute",
                right: 10,
                top: "50%",
                marginTop: -18,
                zIndex: 25,
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: hasVideo
                  ? "rgba(0, 0, 0, 0.36)"
                  : isDark
                    ? "rgba(255, 255, 255, 0.16)"
                    : "rgba(30, 24, 23, 0.14)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ChevronRight size={20} color={hasVideo ? "#ffffff" : palette.foreground} />
            </Pressable>
          </>
        )}

        {/* Bottom dark gradient overlay & identity/mute controls (only on filled video slots) */}
        {hasVideo && (
          <>
            <Svg
              pointerEvents="none"
              width="100%"
              height="46%"
              style={{ position: "absolute", left: 0, right: 0, bottom: 0, zIndex: 15 }}
            >
              <Defs>
                <LinearGradient id="storyMomentBottomFade" x1="0%" y1="0%" x2="0%" y2="100%">
                  <Stop offset="0%" stopColor="#000000" stopOpacity={0} />
                  <Stop offset="48%" stopColor="#000000" stopOpacity={0.46} />
                  <Stop offset="100%" stopColor="#000000" stopOpacity={0.86} />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill="url(#storyMomentBottomFade)" />
            </Svg>

            <View
              pointerEvents="box-none"
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                zIndex: 25,
                padding: 16,
                paddingTop: 32,
                flexDirection: "row",
                alignItems: "flex-end",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <View pointerEvents="none" style={{ flex: 1, gap: 4 }}>
                {!!identityLabel && (
                  <Text
                    numberOfLines={1}
                    style={{
                      color: "#ffffff",
                      fontSize: 21,
                      fontFamily: typography.title,
                      textShadowColor: "rgba(0, 0, 0, 0.45)",
                      textShadowOffset: { width: 0, height: 1 },
                      textShadowRadius: 4,
                    }}
                  >
                    {identityLabel}
                  </Text>
                )}
                {!!caption && (
                  <Text
                    numberOfLines={2}
                    style={{
                      color: "rgba(255, 255, 255, 0.92)",
                      fontSize: 13.5,
                      lineHeight: 18,
                      textShadowColor: "rgba(0, 0, 0, 0.45)",
                      textShadowOffset: { width: 0, height: 1 },
                      textShadowRadius: 4,
                    }}
                  >
                    {caption}
                  </Text>
                )}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  muted
                    ? t("Zapnúť zvuk", "Zapnout zvuk", "Unmute")
                    : t("Vypnúť zvuk", "Vypnout zvuk", "Mute")
                }
                accessibilityState={{ selected: !muted }}
                hitSlop={8}
                onPress={() => {
                  haptic("tick");
                  setMuted((prev) => !prev);
                }}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: Radius.lg,
                  backgroundColor: "rgba(0, 0, 0, 0.48)",
                  borderWidth: 1,
                  borderColor: "rgba(255, 255, 255, 0.18)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {muted ? (
                  <VolumeX size={18} color="#ffffff" />
                ) : (
                  <Volume2 size={18} color="#ffffff" />
                )}
              </Pressable>
            </View>
          </>
        )}
      </View>
    </GestureDetector>
  );
}
