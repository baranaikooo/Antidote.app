import { useEvent } from "expo";
import { useFocusEffect } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import { ResonanceAvatar } from "@/components/resonance-avatar";
import {
  SNIPPET_BUFFER,
  SNIPPET_SECONDS,
  stableVideoKey,
  toCachedVideoSource,
} from "@/lib/snippet-video-limits";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";

function LoopingAvatarVideo({ url, paused = false }: { url: string; paused?: boolean }) {
  const [focused, setFocused] = useState(true);
  const [loadedUrl, setLoadedUrl] = useState(url);
  const [firstFrameReady, setFirstFrameReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (stableVideoKey(url) !== stableVideoKey(loadedUrl)) {
      setLoadedUrl(url);
      setFirstFrameReady(false);
      setFailed(false);
    }
  }, [loadedUrl, url]);

  const player = useVideoPlayer(toCachedVideoSource(loadedUrl), (clip) => {
    clip.bufferOptions = SNIPPET_BUFFER;
    clip.loop = true;
    clip.muted = true;
    clip.timeUpdateEventInterval = 0.5;
    if (!paused) clip.play();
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
    if (focused && !paused) {
      player.play();
    } else {
      player.pause();
    }
  }, [focused, paused, player]);

  useEffect(() => {
    if (status?.status === "readyToPlay") {
      setFirstFrameReady(true);
    } else if (status?.status === "error") {
      if (url !== loadedUrl) {
        setLoadedUrl(url);
        setFirstFrameReady(false);
      } else {
        setFailed(true);
      }
    }
  }, [loadedUrl, status?.status, url]);

  useEffect(() => {
    const current = timeUpdate?.currentTime ?? player.currentTime ?? 0;
    if (Number.isFinite(player.duration) && player.duration > 3.2 && current >= SNIPPET_SECONDS) {
      player.currentTime = 0;
    }
  }, [player, timeUpdate?.currentTime]);

  if (failed) return null;

  return (
    <VideoView
      player={player}
      nativeControls={false}
      contentFit="cover"
      surfaceType="textureView"
      onFirstFrameRender={() => setFirstFrameReady(true)}
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { opacity: firstFrameReady ? 1 : 0 }]}
    />
  );
}

export function VideoAvatar({
  videoUrl,
  name,
  seed,
  unread = false,
  paused = false,
  size = 48,
  onPress,
  accessibilityLabel,
}: {
  videoUrl?: string | null;
  name: string;
  seed: string;
  unread?: boolean;
  paused?: boolean;
  size?: number;
  onPress?: (event: GestureResponderEvent) => void;
  accessibilityLabel?: string;
}) {
  const { palette } = useAppTheme();
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase("sk") ?? "?";

  const avatar = videoUrl ? (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: palette.muted,
        borderWidth: unread ? 2 : 1.5,
        borderColor: unread ? palette.accent : palette.inkBorder,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <Text
        style={{
          color: palette.mutedForeground,
          fontSize: Math.round(size * 0.4),
          fontFamily: typography.strong,
        }}
      >
        {initial}
      </Text>
      <LoopingAvatarVideo key={stableVideoKey(videoUrl)} url={videoUrl} paused={paused} />
    </View>
  ) : (
    <ResonanceAvatar name={name} seed={seed} unread={unread} size={size} />
  );

  if (!onPress) return avatar;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? name}
      hitSlop={size < 44 ? Math.ceil((44 - size) / 2) : 0}
      onPress={onPress}
    >
      {avatar}
    </Pressable>
  );
}
