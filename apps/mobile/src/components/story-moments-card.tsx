import { useEvent } from "expo";
import { useFocusEffect } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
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
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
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
import { SNIPPET_SECONDS } from "@/lib/snippet-video-limits";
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

function StoryVideoSurface({
  url,
  muted,
  onProgress,
  onError,
}: {
  url: string;
  muted: boolean;
  onProgress: (ratio: number) => void;
  onError: () => void;
}) {
  const player = useVideoPlayer(url, (clip) => {
    clip.loop = true;
    clip.muted = muted;
    clip.timeUpdateEventInterval = 0.05;
    clip.play();
  });

  const status = useEvent(player, "statusChange");
  const timeUpdate = useEvent(player, "timeUpdate");

  useFocusEffect(
    useCallback(() => {
      player.play();
      return () => {
        player.pause();
      };
    }, [player]),
  );

  useEffect(() => {
    player.muted = muted;
  }, [muted, player]);

  useEffect(() => {
    if (status?.status === "error") onError();
  }, [onError, status?.status]);

  useEffect(() => {
    const duration =
      Number.isFinite(player.duration) && player.duration > 0
        ? Math.min(SNIPPET_SECONDS, player.duration)
        : SNIPPET_SECONDS;
    const current = timeUpdate?.currentTime ?? player.currentTime ?? 0;
    if (Number.isFinite(player.duration) && player.duration > 3.2 && current >= SNIPPET_SECONDS) {
      player.currentTime = 0;
    }
    onProgress(Math.max(0, Math.min(1, (current % duration) / duration)));
  }, [onProgress, player, timeUpdate?.currentTime]);

  return (
    <VideoView
      player={player}
      nativeControls={false}
      contentFit="cover"
      surfaceType="textureView"
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
    />
  );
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
}) {
  const { palette, isDark } = useAppTheme();
  const haptic = useHaptic();
  const reduceMotion = useReducedMotion();

  const isSlotMode = Boolean(slots && slots.length > 0);
  const items = useMemo(() => normalizeMoments(videos, slots), [slots, videos]);
  const [rawIndex, setRawIndex] = useState(0);
  const activeIndex = items.length ? Math.min(rawIndex, items.length - 1) : 0;
  const activeItem = items[activeIndex];
  const hasVideo = Boolean(activeItem?.url);
  const [muted, setMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const [videoFailed, setVideoFailed] = useState(false);

  const prevItemsRef = useRef(items);
  const dragX = useSharedValue(0);
  const slideX = useSharedValue(0);
  const cardStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: dragX.get() },
      { rotate: `${(dragX.get() * 0.04).toFixed(2)}deg` },
    ],
  }));
  const slideStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: slideX.get() }],
  }));

  const triggerSlide = useCallback(
    (direction: -1 | 1) => {
      if (reduceMotion) return;
      slideX.set(direction * 34);
      slideX.set(withSpring(0, { duration: 240, dampingRatio: 0.88 }));
    },
    [reduceMotion, slideX],
  );

  // Follow newly filled slot if it moved into the filled prefix.
  useEffect(() => {
    const prevItems = prevItemsRef.current;
    prevItemsRef.current = items;
    if (!isSlotMode || !items.length) return;
    const prevActive = prevItems[Math.min(rawIndex, Math.max(0, prevItems.length - 1))];
    if (!prevActive || prevActive.url) return;
    const nextIdx = items.findIndex((entry) => entry.slot === prevActive.slot && Boolean(entry.url));
    if (nextIdx !== -1 && nextIdx !== rawIndex) {
      setRawIndex(nextIdx);
    }
  }, [isSlotMode, items, rawIndex]);

  useEffect(() => {
    setProgress(0);
    setVideoFailed(false);
  }, [activeIndex, activeItem?.url]);

  const goPrev = useCallback(() => {
    if (!items.length) return;
    if (activeIndex > 0) {
      haptic("tap");
      triggerSlide(-1);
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
      triggerSlide(-1);
      setRawIndex(items.length - 1);
    }
  }, [activeIndex, haptic, items.length, onPrevProfile, triggerSlide]);

  const goNext = useCallback(() => {
    if (!items.length) return;
    if (activeIndex < items.length - 1) {
      haptic("tap");
      triggerSlide(1);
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
      triggerSlide(1);
      setRawIndex(0);
    }
  }, [activeIndex, haptic, items.length, onNextProfile, triggerSlide]);

  const swipe = usePanGesture({
    enabled: items.length > 1 || Boolean(onPrevProfile) || Boolean(onNextProfile),
    activeOffsetX: [-16, 16],
    failOffsetY: [-14, 14],
    onUpdate: ({ translationX }) => {
      "worklet";
      if (reduceMotion) return;
      dragX.set(Math.max(-48, Math.min(48, translationX * 0.38)));
    },
    onDeactivate: ({ canceled, translationX, translationY, velocityX }) => {
      "worklet";
      const direction = swipeDirection(translationX, translationY, velocityX, canceled);
      if (direction === 1) {
        dragX.set(0);
        scheduleOnRN(goNext);
        return;
      }
      if (direction === -1) {
        dragX.set(0);
        scheduleOnRN(goPrev);
        return;
      }
      if (!reduceMotion && dragX.get() !== 0) {
        dragX.set(withSpring(0, { duration: 320, dampingRatio: 0.84, velocity: velocityX * 0.2 }));
      }
    },
  });

  if (!items.length) {
    return (
      <Text style={{ color: palette.mutedForeground }}>
        Na profile zatiaľ nemáš žiadne videá.
      </Text>
    );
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
  const emptyBg = isDark ? palette.muted : "#F7F4EF";
  const emptyTrackBg = isDark ? "rgba(255, 255, 255, 0.24)" : "rgba(30, 24, 23, 0.16)";
  const emptyTrackFill = isDark ? "#ffffff" : "#1e1817";

  return (
    <GestureDetector gesture={swipe} touchAction="pan-y">
      <Animated.View
        accessibilityLabel={`Profilové video ${activeIndex + 1}`}
        style={[
          {
            width: "100%",
            maxWidth: 400,
            alignSelf: "center",
            aspectRatio: 4 / 5,
            borderRadius: 24,
            borderCurve: "continuous",
            overflow: "hidden",
            backgroundColor: hasVideo ? "#121011" : emptyBg,
            borderWidth: hasVideo ? 0 : 1,
            borderColor: palette.border,
            boxShadow: hasVideo
              ? "0 18px 40px -14px rgba(0, 0, 0, 0.45)"
              : "0 12px 28px -14px rgba(30, 24, 23, 0.16)",
          },
          cardStyle,
        ]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, slideStyle]}>
          {hasVideo ? (
            <>
              <StoryVideoSurface
                key={activeItem.url}
                url={activeItem.url}
                muted={muted}
                onProgress={setProgress}
                onError={() => setVideoFailed(true)}
              />

              {videoFailed && (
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
                    Moment sa nepodarilo načítať.
                  </Text>
                </View>
              )}
            </>
          ) : null}
        </Animated.View>

        {/* Left & right third tap zones (placed beneath interactive controls) */}
        <View
          pointerEvents="box-none"
          style={[StyleSheet.absoluteFill, { flexDirection: "row", zIndex: 10 }]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Predošlý moment"
            onPress={goPrev}
            style={{ flex: 1 }}
          />
          <View pointerEvents="none" style={{ flex: 1 }} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Nasledujúci moment"
            onPress={goNext}
            style={{ flex: 1 }}
          />
        </View>

        {/* Top segmented progress bars */}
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
                key={`${idx}:${item.slot}:${item.url}`}
                style={{
                  flex: 1,
                  height: 3,
                  borderRadius: 999,
                  backgroundColor: hasVideo ? "rgba(255, 255, 255, 0.32)" : emptyTrackBg,
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    width: `${fillPct}%`,
                    height: "100%",
                    borderRadius: 999,
                    backgroundColor: hasVideo ? "#ffffff" : emptyTrackFill,
                  }}
                />
              </View>
            );
          })}
        </View>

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
                backgroundColor: palette.surface,
                borderWidth: 1,
                borderColor: palette.border,
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 12,
              }}
            >
              <Film size={24} color={palette.foreground} />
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
              {`Slot ${activeIndex + 1} z ${items.length}`}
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
              Pridaj krátke 3-sekundové video do tohto slotu.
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
                  accessibilityLabel={`Nahrať video ${activeItem.slot + 1} kamerou`}
                  accessibilityState={{ disabled: busy }}
                  disabled={busy}
                  onPress={() => onRecord(activeItem.slot)}
                  style={{
                    minHeight: 44,
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                    borderRadius: 999,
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
                    Nahrať
                  </Text>
                </MotionPressable>
              )}
              {onUpload && (
                <MotionPressable
                  accessibilityRole="button"
                  accessibilityLabel={`Nahrať video ${activeItem.slot + 1} z galérie`}
                  accessibilityState={{ disabled: busy }}
                  disabled={busy}
                  onPress={() => onUpload(activeItem.slot)}
                  style={{
                    minHeight: 44,
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                    borderRadius: 999,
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
                    Z galérie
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
            {onMove && (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Posunúť video ${activeItem.slot + 1} doľava`}
                  accessibilityState={{ disabled: !canMoveLeft || busy }}
                  disabled={!canMoveLeft || busy}
                  hitSlop={6}
                  onPress={() => {
                    haptic("tap");
                    triggerSlide(-1);
                    onMove(activeItem.slot, -1);
                    setRawIndex(activeIndex - 1);
                  }}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 18,
                    backgroundColor: "rgba(0, 0, 0, 0.48)",
                    borderWidth: 1,
                    borderColor: "rgba(255, 255, 255, 0.18)",
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: !canMoveLeft || busy ? 0.38 : 1,
                  }}
                >
                  <ArrowLeft size={16} color="#ffffff" />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Posunúť video ${activeItem.slot + 1} doprava`}
                  accessibilityState={{ disabled: !canMoveRight || busy }}
                  disabled={!canMoveRight || busy}
                  hitSlop={6}
                  onPress={() => {
                    haptic("tap");
                    triggerSlide(1);
                    onMove(activeItem.slot, 1);
                    setRawIndex(activeIndex + 1);
                  }}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 18,
                    backgroundColor: "rgba(0, 0, 0, 0.48)",
                    borderWidth: 1,
                    borderColor: "rgba(255, 255, 255, 0.18)",
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: !canMoveRight || busy ? 0.38 : 1,
                  }}
                >
                  <ArrowRight size={16} color="#ffffff" />
                </Pressable>
              </>
            )}
            {onRemove && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Odstrániť video ${activeItem.slot + 1}`}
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
              accessibilityLabel="Predošlý moment"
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
              accessibilityLabel="Nasledujúci moment"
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
                accessibilityLabel={muted ? "Zapnúť zvuk" : "Vypnúť zvuk"}
                accessibilityState={{ selected: !muted }}
                hitSlop={8}
                onPress={() => {
                  haptic("tap");
                  setMuted((prev) => !prev);
                }}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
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
      </Animated.View>
    </GestureDetector>
  );
}
