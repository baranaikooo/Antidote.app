import { useEvent } from "expo";
import { useFocusEffect } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { ChevronLeft, ChevronRight, Volume2, VolumeX } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useState } from "react";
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
import { swipeDirection } from "@/lib/discover-swipe";
import { useHaptic } from "@/lib/haptics";
import { SNIPPET_SECONDS } from "@/lib/snippet-video-limits";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";

export type StoryMomentItem = {
  url: string;
  prompt?: string | null;
};

function normalizeMoments(videos: ReadonlyArray<string | StoryMomentItem>): StoryMomentItem[] {
  return videos
    .map((entry) => (typeof entry === "string" ? { url: entry } : entry))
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
  videos,
  name,
  age,
  prompt,
  onNextProfile,
  onPrevProfile,
}: {
  videos: ReadonlyArray<string | StoryMomentItem>;
  name?: string | null;
  age?: number | null;
  prompt?: string | null;
  onNextProfile?: () => void;
  onPrevProfile?: () => void;
}) {
  const { palette } = useAppTheme();
  const haptic = useHaptic();
  const reduceMotion = useReducedMotion();

  const items = useMemo(() => normalizeMoments(videos), [videos]);
  const [rawIndex, setRawIndex] = useState(0);
  const activeIndex = items.length ? Math.min(rawIndex, items.length - 1) : 0;
  const activeItem = items[activeIndex];
  const [muted, setMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const [videoFailed, setVideoFailed] = useState(false);

  const dragX = useSharedValue(0);
  const dragStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: dragX.get() },
      { rotate: `${(dragX.get() * 0.04).toFixed(2)}deg` },
    ],
  }));

  useEffect(() => {
    setProgress(0);
    setVideoFailed(false);
  }, [activeIndex, activeItem?.url]);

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
    }
  }, [activeIndex, haptic, items.length, onNextProfile]);

  const swipe = usePanGesture({
    enabled: items.length > 1 || Boolean(onPrevProfile) || Boolean(onNextProfile),
    activeOffsetX: [-16, 16],
    failOffsetY: [-14, 14],
    onUpdate: ({ translationX }) => {
      "worklet";
      if (reduceMotion) return;
      dragX.set(Math.max(-44, Math.min(44, translationX * 0.35)));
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
        dragX.set(withSpring(0, { duration: 360, dampingRatio: 0.82, velocity: velocityX * 0.2 }));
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
            backgroundColor: "#121011",
            boxShadow: "0 18px 40px -14px rgba(0, 0, 0, 0.45)",
          },
          dragStyle,
        ]}
      >
        {/* Active 3s looping video */}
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

        {/* Left & right third tap zones */}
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
              idx < activeIndex ? 100 : idx > activeIndex ? 0 : Math.round(progress * 1000) / 10;
            return (
              <View
                key={`${idx}:${item.url}`}
                style={{
                  flex: 1,
                  height: 3,
                  borderRadius: 999,
                  backgroundColor: "rgba(255, 255, 255, 0.32)",
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    width: `${fillPct}%`,
                    height: "100%",
                    borderRadius: 999,
                    backgroundColor: "#ffffff",
                  }}
                />
              </View>
            );
          })}
        </View>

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
                zIndex: 20,
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: "rgba(0, 0, 0, 0.36)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ChevronLeft size={20} color="#ffffff" />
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
                zIndex: 20,
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: "rgba(0, 0, 0, 0.36)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ChevronRight size={20} color="#ffffff" />
            </Pressable>
          </>
        )}

        {/* Bottom dark gradient overlay */}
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

        {/* Bottom identity, prompt, and mute/unmute icon */}
        <View
          pointerEvents="box-none"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 20,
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
      </Animated.View>
    </GestureDetector>
  );
}
