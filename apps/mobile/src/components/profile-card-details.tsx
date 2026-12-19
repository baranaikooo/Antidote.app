import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Image } from "expo-image";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Disc3,
  ExternalLink,
  Mic,
  Pause,
  Play,
  ShieldCheck,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Linking, PanResponder, Pressable, Text, View } from "react-native";
import Animated, { FadeInUp, ReduceMotion } from "react-native-reanimated";
import { useFocusEffect } from "expo-router";
import {
  parseProfileDilemma,
  profilePromptQuestion,
  type FavoriteSong,
  type MatchCompatibility,
  type ProfileDilemma,
} from "@antidote/shared";
import { CompatibilitySummary } from "@/components/compatibility-summary";
import { MotionPressable } from "@/components/motion-pressable";
import { ResonanceAvatar } from "@/components/resonance-avatar";
import { useHaptic } from "@/lib/haptics";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";
import { illustration, Radius } from "@/theme";

export function ProfileName({
  name,
  verified,
  fontSize = 30,
}: {
  name: string;
  verified: boolean;
  fontSize?: number;
}) {
  const { palette } = useAppTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
      <Text
        accessibilityRole="header"
        style={{
          color: palette.foreground,
          fontSize,
          flexShrink: 1,
          fontFamily: typography.title,
        }}
      >
        {name}
      </Text>
      {verified && (
        <View
          accessible
          accessibilityLabel="Overený profil"
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            backgroundColor: palette.muted,
            borderRadius: Radius.pill,
            paddingHorizontal: 8,
            paddingVertical: 3,
          }}
        >
          <ShieldCheck size={12} color={palette.accentInk} strokeWidth={2.2} />
          <Text style={{ color: palette.accentInk, fontSize: 12, lineHeight: 15, fontFamily: typography.strong }}>
            Overený
          </Text>
        </View>
      )}
    </View>
  );
}

export function MatchCardIdentity({
  name,
  age,
  city,
  distanceKm,
  seed,
  verified = false,
  prominent = false,
}: {
  name: string;
  age: number;
  city?: string | null;
  distanceKm?: number;
  seed?: string;
  verified?: boolean;
  prominent?: boolean;
}) {
  const { palette } = useAppTheme();
  const details = [
    age > 0 ? `${age} rokov` : null,
    city,
    distanceKm === undefined ? null : `${Math.round(distanceKm)} km`,
  ].filter(Boolean);
  return (
    <View style={{ flexDirection: "row", alignItems: prominent ? "center" : "flex-end", gap: 12 }}>
      <ResonanceAvatar name={name} seed={seed || name} size={prominent ? 56 : 48} />
      <View style={{ flex: 1, gap: 3 }}>
        <ProfileName name={name} verified={verified} fontSize={prominent ? 26 : 24} />
        {!!details.length && (
          <Text style={{ color: palette.mutedForeground }}>{details.join(" · ")}</Text>
        )}
      </View>
    </View>
  );
}

export function ProfileDisclosure({
  title,
  open,
  onPress,
}: {
  title: string;
  open: boolean;
  onPress: () => void;
}) {
  const { palette } = useAppTheme();
  const Icon = open ? ChevronUp : ChevronDown;
  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      onPress={onPress}
      style={{
        minHeight: 44,
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        gap: 8,
      }}
    >
      <Text style={{ flex: 1, color: palette.foreground, fontSize: 15, fontFamily: typography.strong }}>
        {title}
      </Text>
      <Icon size={18} color={palette.mutedForeground} />
    </MotionPressable>
  );
}

const INTRO_WAVE_COUNT = 24;

function introWaveform(seed: string, count = INTRO_WAVE_COUNT) {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Array.from({ length: count }, (_, index) => {
    hash ^= index + 1;
    hash = Math.imul(hash, 16777619);
    const normalized = ((hash >>> 0) % 1000) / 1000;
    const contour = 0.28 + 0.52 * Math.sin(((index + 0.5) / count) * Math.PI);
    return Math.min(1, Math.max(0.2, contour * 0.55 + normalized * 0.5));
  });
}

function truncateWords(text: string, limit: number): string {
  const chars = Array.from(text);
  if (chars.length <= limit) return text;
  const slice = chars.slice(0, limit).join("");
  const lastSpace = slice.lastIndexOf(" ");
  return (lastSpace > limit * 0.55 ? slice.slice(0, lastSpace) : slice).trimEnd();
}

export function formatMediaTime(seconds: number) {
  const rounded = Math.max(0, Math.round(seconds));
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, "0")}`;
}

export function useProfileAudio(url?: string | null, { lazy = false }: { lazy?: boolean } = {}) {
  const player = useAudioPlayer(lazy ? null : (url ?? null), { updateInterval: 150 });
  const status = useAudioPlayerStatus(player);
  const loadedUrl = useRef<string | null>(lazy ? null : (url ?? null));
  const playToken = useRef(0);
  const awaitingLoad = useRef(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    playToken.current += 1;
    awaitingLoad.current = false;
    setLoading(false);
    if (lazy) {
      if (loadedUrl.current !== null) {
        loadedUrl.current = null;
        player.pause();
      }
    } else {
      loadedUrl.current = url ?? null;
    }
  }, [lazy, player, url]);

  useEffect(() => {
    if (status.playing || status.error) {
      awaitingLoad.current = false;
      setLoading(false);
    }
  }, [status.error, status.playing]);

  useEffect(() => {
    if (loading && awaitingLoad.current && status.isLoaded && !status.playing && !status.error) {
      awaitingLoad.current = false;
      player.play();
    }
  }, [loading, player, status.error, status.isLoaded, status.playing]);

  const pause = useCallback(() => {
    playToken.current += 1;
    awaitingLoad.current = false;
    setLoading(false);
    player.pause();
  }, [player]);

  useFocusEffect(useCallback(() => () => pause(), [pause]));

  const play = async () => {
    if (!url) return;
    const token = ++playToken.current;
    awaitingLoad.current = false;
    setLoading(true);
    try {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      if (playToken.current !== token) return;
      if (loadedUrl.current !== url || status.error) {
        player.replace(url);
        loadedUrl.current = url;
        awaitingLoad.current = true;
      } else if (
        status.didJustFinish ||
        (status.duration > 0 && status.currentTime >= status.duration - 0.05)
      ) {
        await player.seekTo(0);
        if (playToken.current !== token) return;
      }
      player.play();
    } catch (error) {
      awaitingLoad.current = false;
      setLoading(false);
      throw error;
    }
  };

  const seek = useCallback(
    async (seconds: number) => {
      if (!url) return;
      const clamped = Math.max(0, status.duration > 0 ? Math.min(seconds, status.duration) : seconds);
      if (loadedUrl.current !== url || status.error) return;
      await player.seekTo(clamped);
    },
    [player, status.duration, status.error, url],
  );

  return { status, loading: loading && !status.playing && !status.error, pause, play, seek };
}

export function VoiceIntroPlayer({
  url,
  duration,
  loading = false,
  title = "Hlasová vizitka",
  beforePlay,
  registerPause,
}: {
  url?: string | null;
  duration?: number | null;
  loading?: boolean;
  title?: string;
  beforePlay?: () => void;
  registerPause?: (pause: () => void) => void;
}) {
  const { palette } = useAppTheme();
  const haptic = useHaptic();
  const audio = useProfileAudio(url);
  const [failed, setFailed] = useState(false);
  const [listened, setListened] = useState(false);
  const [waveWidth, setWaveWidth] = useState(0);
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const bars = useMemo(() => introWaveform(url ?? title), [title, url]);
  const { playing, currentTime, duration: measured, didJustFinish } = audio.status;
  const buffering = loading || audio.loading;
  const total = measured > 0 ? measured : duration;
  const progress = dragRatio ?? (total ? currentTime / total : 0);
  const canSeek = Boolean(url && total && waveWidth > 0 && !loading && !audio.status.error);
  const latestSeek = useRef({ canSeek, total, waveWidth, seek: audio.seek, haptic });
  latestSeek.current = { canSeek, total, waveWidth, seek: audio.seek, haptic };

  useEffect(() => {
    if (didJustFinish || (total && currentTime >= total * 0.92)) setListened(true);
  }, [currentTime, didJustFinish, total]);

  const scrub = useCallback((locationX?: number, commit = true) => {
    const state = latestSeek.current;
    if (!state.canSeek || !state.total || typeof locationX !== "number") return;
    const ratio = Math.max(0, Math.min(1, locationX / state.waveWidth));
    if (commit) {
      setDragRatio(null);
      state.haptic("tick");
      void state.seek(ratio * state.total).catch(() => {});
    } else {
      setDragRatio(ratio);
    }
  }, []);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => latestSeek.current.canSeek,
        onMoveShouldSetPanResponder: () => latestSeek.current.canSeek,
        onPanResponderGrant: (event) => scrub(event.nativeEvent?.locationX, false),
        onPanResponderMove: (event) => scrub(event.nativeEvent?.locationX, false),
        onPanResponderRelease: (event) => scrub(event.nativeEvent?.locationX, true),
        onPanResponderTerminate: () => setDragRatio(null),
      }),
    [scrub],
  );

  const toggle = async () => {
    haptic("tap");
    if (playing || audio.loading) {
      audio.pause();
      return;
    }
    beforePlay?.();
    registerPause?.(audio.pause);
    setFailed(false);
    try {
      await audio.play();
    } catch {
      haptic("error");
      setFailed(true);
    }
  };
  return (
    <View
      style={{
        backgroundColor: palette.muted,
        borderWidth: playing ? 1 : 0,
        borderColor: palette.accent,
        borderRadius: Radius.lg,
        borderCurve: "continuous",
        padding: 12,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${playing ? "Pozastaviť" : "Prehrať"}: ${title}`}
        accessibilityState={{ selected: playing, busy: buffering, disabled: loading || !url }}
        disabled={loading || !url}
        onPress={() => void toggle()}
        style={{
          width: 44,
          height: 44,
          borderRadius: Radius.pill,
          backgroundColor: palette.accent,
          justifyContent: "center",
          alignItems: "center",
          opacity: loading || !url ? 0.55 : 1,
        }}
      >
        {buffering ? (
          <ActivityIndicator color={palette.accentForeground} />
        ) : playing ? (
          <Pause size={17} color={palette.accentForeground} />
        ) : (
          <Play size={17} color={palette.accentForeground} />
        )}
      </Pressable>
      <View style={{ flex: 1, gap: 6 }}>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 6,
          }}
        >
          <Mic size={14} color={palette.accentInk} strokeWidth={2} />
          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              color: palette.foreground,
              fontSize: 13,
              fontFamily: typography.emphasis,
            }}
          >
            {title}
          </Text>
          {listened && !playing && (
            <View
              accessibilityLabel="Vypočuté"
              style={{
                width: 6,
                height: 6,
                borderRadius: Radius.pill,
                backgroundColor: palette.sage,
              }}
            />
          )}
          <Text
            style={{ color: palette.mutedForeground, fontSize: 12, fontVariant: ["tabular-nums"] }}
          >
            {loading
              ? "Načítavam…"
              : total
                ? playing || dragRatio !== null
                  ? `${formatMediaTime(progress * total)} / ${formatMediaTime(total)}`
                  : formatMediaTime(total)
                : "do 10 s"}
          </Text>
        </View>
        <View {...panResponder.panHandlers}>
          <Pressable
            accessibilityRole="adjustable"
            accessibilityLabel={`Posunúť prehrávanie: ${title}`}
            accessibilityState={{ disabled: !canSeek }}
            disabled={!canSeek}
            hitSlop={{ top: 10, bottom: 10 }}
            onLayout={(event) => setWaveWidth(event.nativeEvent.layout.width)}
            onPress={(event) => scrub(event.nativeEvent?.locationX, true)}
            style={{ height: 24, flexDirection: "row", alignItems: "center", gap: 3 }}
          >
            {bars.map((height, index) => (
              <View
                key={index}
                importantForAccessibility="no-hide-descendants"
                style={{
                  flex: 1,
                  height: Math.max(4, Math.round(height * 18)),
                  borderRadius: Radius.pill,
                  backgroundColor:
                    progress > 0 && progress >= (index + 1) / bars.length - 0.06
                      ? palette.accentInk
                      : palette.border,
                }}
              />
            ))}
          </Pressable>
        </View>
        {failed && (
          <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
            Hlasovú vizitku sa nepodarilo prehrať.
          </Text>
        )}
      </View>
    </View>
  );
}

export function ProfileSong({
  song,
  beforePlay,
  registerPause,
  selectionAction,
  selected = false,
}: {
  song: FavoriteSong;
  beforePlay?: () => void;
  registerPause?: (pause: () => void) => void;
  selectionAction?: ReactNode;
  selected?: boolean;
}) {
  const { palette } = useAppTheme();
  const haptic = useHaptic();
  const audio = useProfileAudio(song.previewUrl, { lazy: true });
  const [failed, setFailed] = useState(false);
  const playing = audio.status.playing;
  const buffering = audio.loading;
  const playbackError = failed || Boolean(audio.status.error);
  const pickerMode = Boolean(selectionAction);
  const artSize = pickerMode ? 48 : 42;
  const toggle = async () => {
    haptic("tap");
    if (playing || buffering) {
      audio.pause();
      return;
    }
    beforePlay?.();
    registerPause?.(audio.pause);
    setFailed(false);
    try {
      await audio.play();
    } catch {
      haptic("error");
      setFailed(true);
    }
  };
  return (
    <View
      style={
        pickerMode
          ? {
              padding: 12,
              borderRadius: Radius.lg,
              borderCurve: "continuous",
              backgroundColor: selected ? palette.resonanceGlow : palette.muted,
              borderWidth: 1,
              borderColor: selected ? palette.accent : palette.border,
              gap: 8,
            }
          : { gap: 5 }
      }
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: pickerMode ? 12 : 8,
          padding: pickerMode ? 0 : 10,
          borderRadius: Radius.md,
          backgroundColor: pickerMode ? "transparent" : palette.muted,
        }}
      >
        <View
          style={{
            width: artSize,
            height: artSize,
            borderRadius: pickerMode ? 12 : 8,
            overflow: "hidden",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: palette.secondary,
            borderWidth: pickerMode ? 1 : 0,
            borderColor: palette.border,
          }}
        >
          {song.artworkUrl ? (
            <Image source={{ uri: song.artworkUrl }} style={{ width: artSize, height: artSize }} />
          ) : (
            <Disc3 size={pickerMode ? 22 : 20} color={palette.mutedForeground} />
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: pickerMode ? 3 : 1 }}>
          <Text
            numberOfLines={1}
            style={{
              color: palette.foreground,
              fontSize: pickerMode ? 15 : 14,
              fontFamily: typography.strong,
            }}
          >
            {song.title}
          </Text>
          <Text
            numberOfLines={1}
            style={{
              color: palette.mutedForeground,
              fontSize: pickerMode ? 13 : 12,
              fontFamily: typography.body,
            }}
          >
            {song.artist}
          </Text>
        </View>
        {song.previewUrl && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${playing || buffering ? "Pozastaviť" : "Prehrať"} ukážku ${song.title}`}
            accessibilityState={{ selected: playing, busy: buffering }}
            onPress={() => void toggle()}
            style={
              pickerMode
                ? {
                    width: 42,
                    height: 42,
                    borderRadius: Radius.pill,
                    backgroundColor: playing ? palette.accent : palette.surface,
                    borderWidth: 1,
                    borderColor: playing ? palette.accent : palette.border,
                    alignItems: "center",
                    justifyContent: "center",
                  }
                : { width: 44, height: 44, alignItems: "center", justifyContent: "center" }
            }
          >
            {buffering ? (
              <ActivityIndicator
                size="small"
                color={pickerMode && playing ? palette.accentForeground : palette.foreground}
              />
            ) : playing ? (
              <Pause size={16} color={pickerMode ? palette.accentForeground : palette.accentInk} />
            ) : (
              <Play
                size={16}
                color={palette.foreground}
                style={pickerMode ? { marginLeft: 1 } : undefined}
              />
            )}
          </Pressable>
        )}
        {!pickerMode && (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`Otvoriť ${song.title} v Spotify`}
            onPress={() => {
              audio.pause();
              void Linking.openURL(song.spotifyUrl).catch(() => setFailed(true));
            }}
            style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
          >
            <ExternalLink size={17} color={palette.foreground} />
          </Pressable>
        )}
        {selectionAction}
      </View>
      {playbackError && (
        <Text accessibilityRole="alert" style={{ color: palette.destructive, fontSize: 12 }}>
          Skladbu sa nepodarilo prehrať alebo otvoriť.
        </Text>
      )}
    </View>
  );
}

const detailsEntrance = FadeInUp.duration(170)
  .withInitialValues({ opacity: 0.4, transform: [{ translateY: -8 }] })
  .reduceMotion(ReduceMotion.System);

function ProfileDetailsReveal({ children, expanded }: { children: ReactNode; expanded: boolean }) {
  if (!expanded) return <>{children}</>;
  return (
    <Animated.View entering={detailsEntrance} style={{ gap: 14 }}>
      {children}
    </Animated.View>
  );
}

export function DilemmaCard({
  dilemma,
  interactive = false,
}: {
  dilemma: ProfileDilemma;
  interactive?: boolean;
}) {
  const { palette } = useAppTheme();
  const haptic = useHaptic();
  const [guess, setGuess] = useState<"A" | "B" | null>(null);
  const revealed = !interactive || guess !== null;
  const hit = guess !== null && guess === dilemma.pick;
  const choices = [
    { key: "A" as const, text: dilemma.optionA, bg: illustration.mint },
    { key: "B" as const, text: dilemma.optionB, bg: illustration.peach },
  ];

  return (
    <View style={{ gap: 10 }}>
      <Text
        style={{
          color: palette.mutedForeground,
          fontSize: 13,
          fontFamily: typography.emphasis,
        }}
      >
        {!interactive
          ? "Tvoja dilema"
          : guess === null
            ? "Tipni si, čo si vybral/a"
            : hit
              ? `Trafil/a si · obaja ${dilemma.pick === "A" ? "prvá" : "druhá"} voľba`
              : `Prekvapenie · vybral/a si ${dilemma.pick === "A" ? "prvú" : "druhú"} voľbu`}
      </Text>
      <View style={{ flexDirection: "row", gap: 10 }}>
        {choices.map(({ key, text, bg }) => {
          const isPick = revealed && dilemma.pick === key;
          const isWrongGuess = interactive && guess === key && !isPick;
          const dimmed = interactive && revealed && !isPick && !isWrongGuess;
          return (
            <MotionPressable
              key={key}
              accessibilityRole={interactive ? "button" : "text"}
              accessibilityLabel={`${text}${isPick ? ", vybraná voľba" : ""}`}
              accessibilityState={{ selected: isPick, disabled: !interactive }}
              disabled={!interactive}
              onPress={() => {
                if (!interactive || guess !== null) return;
                haptic(key === dilemma.pick ? "success" : "tick");
                setGuess(key);
              }}
              style={{
                flex: 1,
                minHeight: 84,
                padding: 12,
                borderRadius: Radius.lg,
                borderCurve: "continuous",
                backgroundColor: bg,
                borderWidth: isPick ? 2.5 : 1.5,
                borderColor: isPick ? illustration.ink : "transparent",
                justifyContent: "space-between",
                gap: 8,
                opacity: dimmed ? 0.65 : 1,
              }}
            >
              <Text
                style={{
                  color: illustration.ink,
                  fontSize: 15,
                  lineHeight: 20,
                  fontFamily: typography.title,
                }}
              >
                {text}
              </Text>
              {isPick && (
                <View
                  style={{
                    alignSelf: "flex-start",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                    backgroundColor: illustration.ink,
                    borderRadius: Radius.pill,
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                  }}
                >
                  <Check size={12} color="#fff" />
                  <Text style={{ color: "#fff", fontSize: 11, fontFamily: typography.strong }}>
                    {interactive ? "Jeho/jej voľba" : "Moja voľba"}
                  </Text>
                </View>
              )}
              {isWrongGuess && (
                <Text
                  style={{
                    color: illustration.ink,
                    fontSize: 11,
                    fontFamily: typography.strong,
                  }}
                >
                  Tvoj tip
                </Text>
              )}
            </MotionPressable>
          );
        })}
      </View>
      {interactive && guess !== null && (
        <Text
          accessibilityLiveRegion="polite"
          style={{
            color: hit ? palette.sage : palette.accentInk,
            fontSize: 13,
            fontFamily: typography.emphasis,
          }}
        >
          {hit ? "Máte podobný reflex." : "Dobrý štart do spoločnej otázky."}
        </Text>
      )}
    </View>
  );
}

export function ProfileCardDetails({
  answer,
  prompt,
  compatibility,
  favoriteSong,
  voiceIntroUrl,
  voiceIntroDuration,
  voiceIntroLoading,
  partnerName,
  opener,
}: {
  answer?: string | null;
  prompt?: string | null;
  compatibility?: MatchCompatibility | null;
  favoriteSong?: FavoriteSong | null;
  voiceIntroUrl?: string | null;
  voiceIntroDuration?: number | null;
  voiceIntroLoading?: boolean;
  partnerName?: string;
  opener?: ReactNode;
}) {
  const { palette } = useAppTheme();
  const haptic = useHaptic();
  const [expanded, setExpanded] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const pause = useRef<{ voice?: () => void; song?: () => void }>({});
  const reflection = answer?.trim();
  const dilemma = parseProfileDilemma(reflection);
  const excerpt = !dilemma && reflection && truncateWords(reflection, 112);
  const canExpand = Boolean(!dilemma && reflection && excerpt !== reflection);
  const question = dilemma ? null : profilePromptQuestion(prompt);
  const map = opener ? compatibility?.priorities : undefined;
  const maxOverlap = map
    ? Math.max(0, ...map.map(({ viewer, candidate }) => Math.min(viewer, candidate)))
    : 0;
  const partnerHeading = partnerName?.trim() || "Druhý profil";
  const partnerA11y = partnerName?.trim() || "druhý profil";
  const hasVoice = Boolean(voiceIntroUrl || voiceIntroLoading);
  const hasCommonGround = compatibility && (
    compatibility.sharedPriorities.length > 0 || compatibility.sameArtist || compatibility.sameTrack
  );
  return (
    <>
      {(hasVoice || reflection) && (
        <View
          style={{
            flexGrow: opener ? 1 : 0,
            justifyContent: "center",
            gap: hasVoice && reflection ? 16 : 8,
          }}
        >
          {hasVoice && (
            <VoiceIntroPlayer
              url={voiceIntroUrl}
              duration={voiceIntroDuration}
              loading={voiceIntroLoading}
              beforePlay={() => pause.current.song?.()}
              registerPause={(fn) => {
                pause.current.voice = fn;
              }}
            />
          )}
          {dilemma ? (
            <DilemmaCard
              key={reflection}
              dilemma={dilemma}
              interactive={Boolean(opener)}
            />
          ) : reflection ? (
            <View style={{ paddingVertical: 4, gap: 8 }}>
              {question && (
                <Text
                  style={{ color: palette.mutedForeground, fontSize: 14, fontFamily: typography.emphasis }}
                >
                  {question}
                </Text>
              )}
              <Text
                style={{
                  color: palette.foreground,
                  fontSize: opener ? 26 : 22,
                  lineHeight: opener ? 33 : 28,
                  fontFamily: typography.display,
                }}
              >
                „{expanded || !canExpand ? reflection : `${excerpt}…`}“
              </Text>
              {canExpand && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  onPress={() => {
                    haptic("tap");
                    setExpanded(!expanded);
                  }}
                  style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}
                >
                  <Text style={{ color: palette.accentInk, fontFamily: typography.strong }}>
                    {expanded ? "Zobraziť menej" : "Čítať ďalej"}
                  </Text>
                </Pressable>
              )}
            </View>
          ) : null}
        </View>
      )}
      {Boolean(opener && (compatibility || favoriteSong)) && (
        <ProfileDisclosure
          title={hasCommonGround ? "Čo máme spoločné?" : map ? "Naše priority" : "Viac o profile"}
          open={detailOpen}
          onPress={() => {
            haptic("tick");
            if (detailOpen) {
              pause.current.song?.();
              delete pause.current.song;
            }
            setDetailOpen(!detailOpen);
          }}
        />
      )}
      {(!opener || detailOpen) && (
        <ProfileDetailsReveal expanded={detailOpen}>
          {compatibility && <CompatibilitySummary compatibility={compatibility} />}
          {map && compatibility && (
            <View style={{ gap: 14 }}>
              <Text
                style={{ color: palette.foreground, fontFamily: typography.title, fontSize: 21 }}
              >
                Zhoda priorít · {compatibility.overlapPct} %
              </Text>
              <Text style={{ color: palette.mutedForeground, lineHeight: 20 }}>
                Každý z vás rozdelil 10 bodov. Zelenou je zvýraznená vaša najsilnejšia spoločná
                hodnota.
              </Text>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ color: palette.accentInk, fontFamily: typography.strong }}>Ty</Text>
                <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>
                  {partnerHeading}
                </Text>
              </View>
              {map.map(({ label, viewer, candidate }) => {
                const isStrongestShared =
                  maxOverlap > 0 && Math.min(viewer, candidate) === maxOverlap;
                return (
                  <View
                    key={label}
                    accessible
                    accessibilityLabel={`${label}. Ty ${viewer} z 5, ${partnerA11y} ${candidate} z 5`}
                    style={{ gap: 6 }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <Text
                        style={{
                          color: isStrongestShared ? palette.sage : palette.foreground,
                          fontFamily: typography.emphasis,
                          fontSize: 14,
                        }}
                      >
                        {label}
                      </Text>
                      {isStrongestShared && (
                        <Text
                          style={{
                            color: palette.sage,
                            fontFamily: typography.strong,
                            fontSize: 12,
                          }}
                        >
                          Najsilnejšia zhoda
                        </Text>
                      )}
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Text
                        style={{
                          color: isStrongestShared ? palette.sage : palette.accentInk,
                          fontFamily: typography.strong,
                          minWidth: 14,
                          fontVariant: ["tabular-nums"],
                        }}
                      >
                        {viewer}
                      </Text>
                      <View
                        style={{
                          flex: 1,
                          height: 10,
                          backgroundColor: palette.muted,
                          borderRadius: Radius.pill,
                          alignItems: "flex-end",
                        }}
                      >
                        <View
                          style={{
                            width: `${viewer * 20}%`,
                            height: 10,
                            borderRadius: Radius.pill,
                            backgroundColor: isStrongestShared ? palette.sage : palette.accentInk,
                          }}
                        />
                      </View>
                      <View style={{ width: 2, height: 14, backgroundColor: palette.border }} />
                      <View
                        style={{
                          flex: 1,
                          height: 10,
                          backgroundColor: palette.muted,
                          borderRadius: Radius.pill,
                        }}
                      >
                        <View
                          style={{
                            width: `${candidate * 20}%`,
                            height: 10,
                            borderRadius: Radius.pill,
                            backgroundColor: isStrongestShared ? palette.sage : palette.foreground,
                          }}
                        />
                      </View>
                      <Text
                        style={{
                          color: isStrongestShared ? palette.sage : palette.foreground,
                          fontFamily: typography.strong,
                          minWidth: 14,
                          textAlign: "right",
                          fontVariant: ["tabular-nums"],
                        }}
                      >
                        {candidate}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
          {favoriteSong && (
            <ProfileSong
              song={favoriteSong}
              beforePlay={() => pause.current.voice?.()}
              registerPause={(fn) => {
                pause.current.song = fn;
              }}
            />
          )}
        </ProfileDetailsReveal>
      )}
      {opener && <View style={{ marginTop: "auto" }}>{opener}</View>}
    </>
  );
}
