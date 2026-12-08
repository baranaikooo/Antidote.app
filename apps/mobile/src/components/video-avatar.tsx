import { useEvent } from "expo";
import { useFocusEffect } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ResonanceAvatar } from "@/components/resonance-avatar";
import { SNIPPET_SECONDS } from "@/lib/snippet-video-limits";
import { useAppTheme } from "@/lib/theme-context";

function LoopingAvatarVideo({ url }: { url: string }) {
  const player = useVideoPlayer(url, (clip) => {
    clip.loop = true;
    clip.muted = true;
    clip.timeUpdateEventInterval = 0.25;
    clip.play();
  });
  const status = useEvent(player, "statusChange");
  const timeUpdate = useEvent(player, "timeUpdate");
  const [failed, setFailed] = useState(false);

  useFocusEffect(
    useCallback(() => {
      player.play();
      return () => {
        player.pause();
      };
    }, [player]),
  );

  useEffect(() => {
    if (status?.status === "error") setFailed(true);
  }, [status?.status]);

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
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
    />
  );
}

export function VideoAvatar({
  videoUrl,
  name,
  seed,
  unread = false,
  size = 48,
  onPress,
  accessibilityLabel,
}: {
  videoUrl?: string | null;
  name: string;
  seed: string;
  unread?: boolean;
  size?: number;
  onPress?: () => void;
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
          fontWeight: "700",
        }}
      >
        {initial}
      </Text>
      <LoopingAvatarVideo key={videoUrl} url={videoUrl} />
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
