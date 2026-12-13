import { useEvent } from "expo";
import { useFocusEffect } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import type { UserProfile } from "@antidote/shared";
import {
  formatMediaTime,
  MatchCardIdentity,
  ProfileDisclosure,
} from "@/components/profile-card-details";
import { StoryMomentsCard } from "@/components/story-moments-card";
import { fetchSharedProfileVideos } from "@/lib/conversations";
import { useHaptic } from "@/lib/haptics";
import { SNIPPET_BUFFER, toCachedVideoSource } from "@/lib/snippet-video-limits";
import { useAppTheme } from "@/lib/theme-context";

export function ProfileClip({ url, label }: { url: string; label: string }) {
  const { palette } = useAppTheme();
  const player = useVideoPlayer(toCachedVideoSource(url), (clip) => {
    clip.bufferOptions = SNIPPET_BUFFER;
  });
  useFocusEffect(
    useCallback(() => {
      return () => player.pause();
    }, [player]),
  );
  const metadata = useEvent(player, "sourceLoad");
  const status = useEvent(player, "statusChange");
  const duration = metadata?.duration ?? player.duration;
  return (
    <View style={{ gap: 4 }}>
      <View
        accessibilityLabel={label}
        style={{
          borderRadius: 18,
          borderCurve: "continuous",
          overflow: "hidden",
          backgroundColor: "#151214",
          aspectRatio: 4 / 5,
        }}
      >
        <VideoView
          player={player}
          nativeControls
          surfaceType="textureView"
          style={{ width: "100%", height: "100%" }}
        />
      </View>
      {status?.status === "error" ? (
        <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
          Video sa nepodarilo načítať.
        </Text>
      ) : Number.isFinite(duration) && duration > 0 ? (
        <Text
          style={{ color: palette.mutedForeground, fontSize: 12, fontVariant: ["tabular-nums"] }}
        >
          {formatMediaTime(duration)}
        </Text>
      ) : null}
    </View>
  );
}

export function ProfileVideoGrid({
  videos,
  name,
  age,
  prompt,
}: {
  videos: string[];
  name?: string | null;
  age?: number | null;
  prompt?: string | null;
}) {
  return <StoryMomentsCard videos={videos} name={name} age={age} prompt={prompt} />;
}

export function ProfileVisibilityPreview({
  user,
  initiallyOpen = false,
}: {
  user: Pick<
    UserProfile,
    "id" | "name" | "age" | "city" | "videoUrls" | "customization" | "sharedReflection"
  >;
  initiallyOpen?: boolean;
}) {
  const { palette } = useAppTheme();
  const haptic = useHaptic();
  const [open, setOpen] = useState(initiallyOpen);
  const [showConsented, setShowConsented] = useState(false);
  const videos = useQuery({
    queryKey: [
      "profile-visibility-videos",
      user.id,
      user.videoUrls,
      user.customization?.videoOrder,
    ],
    queryFn: () => fetchSharedProfileVideos(user.id!, user.id!),
    enabled: Boolean(open && showConsented && user.id),
    staleTime: 60_000,
    gcTime: 4 * 60_000,
  });
  return (
    <View
      style={{
        borderRadius: 24,
        borderCurve: "continuous",
        backgroundColor: palette.surface,
        paddingHorizontal: 14,
        paddingVertical: 6,
      }}
    >
      <ProfileDisclosure
        title="Takto ťa uvidia ostatní"
        open={open}
        onPress={() => {
          haptic("tap");
          setOpen(!open);
        }}
      />
      {open && (
        <View style={{ gap: 12, paddingBottom: 8 }}>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {["Karta v Spojeniach", "Po vzájomnom súhlase"].map((label, index) => {
              const selected = showConsented === Boolean(index);
              return (
                <Pressable
                  key={label}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    haptic("tap");
                    setShowConsented(Boolean(index));
                  }}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    padding: 8,
                    justifyContent: "center",
                    borderRadius: 14,
                    backgroundColor: selected ? palette.foreground : palette.muted,
                  }}
                >
                  <Text
                    style={{
                      textAlign: "center",
                      color: selected ? palette.background : palette.foreground,
                      fontWeight: "700",
                    }}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {showConsented ? (
            <View style={{ gap: 10 }}>
              <Text style={{ color: palette.mutedForeground }}>
                Tvoje videá sa v rozhovore zobrazia, keď so zdieľaním súhlasíte obaja.
              </Text>
              {videos.isLoading ? (
                <ActivityIndicator accessibilityLabel="Načítavam videá" color={palette.accent} />
              ) : videos.isError ? (
                <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                  Náhľad videí sa nepodarilo načítať.
                </Text>
              ) : (
                <ProfileVideoGrid
                  videos={videos.data ?? []}
                  name={user.name}
                  age={user.age}
                  prompt={user.sharedReflection}
                />
              )}
            </View>
          ) : (
            <View style={{ borderRadius: 20, backgroundColor: palette.muted, padding: 14, gap: 10 }}>
              <MatchCardIdentity name={user.name} age={user.age} city={user.city} />
            </View>
          )}
        </View>
      )}
    </View>
  );
}
