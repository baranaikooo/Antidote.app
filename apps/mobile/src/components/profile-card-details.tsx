import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Image } from "expo-image";
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Disc3,
  ExternalLink,
  EyeOff,
  Pause,
  Play,
  ShieldCheck,
} from "lucide-react-native";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Linking, Pressable, Text, View } from "react-native";
import Animated, { FadeInUp, ReduceMotion } from "react-native-reanimated";
import { useFocusEffect } from "expo-router";
import {
  hiddenProfileFieldLabel,
  parseWeeklyNote,
  profilePromptQuestion,
  visibleProfileReflection,
  weeklyNoteExpiryLabel,
  type FavoriteSong,
  type HiddenProfileBlock,
  type MatchCompatibility,
  type WeeklyNote,
} from "@antidote/shared";
import { CompatibilitySummary } from "@/components/compatibility-summary";
import { MotionPressable } from "@/components/motion-pressable";
import { ResonanceAvatar } from "@/components/resonance-avatar";
import { useHaptic } from "@/lib/haptics";
import { useAppLocale } from "@/lib/locale-context";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";
import { Radius } from "@/theme";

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
  const { t } = useAppLocale();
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
          accessibilityLabel={t("Overený profil", "Ověřený profil", "Verified profile")}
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
            {t("Overený", "Ověřený", "Verified")}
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
  priority,
  verified = false,
  prominent = false,
}: {
  name: string;
  age: number;
  city?: string | null;
  distanceKm?: number;
  seed?: string;
  priority?: string | null;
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
      <ResonanceAvatar
        name={name}
        seed={seed || name}
        priority={priority}
        size={prominent ? 56 : 48}
      />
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

function truncateWords(text: string, limit: number): string {
  const chars = Array.from(text);
  if (chars.length <= limit) return text;
  const slice = chars.slice(0, limit).join("");
  const lastSpace = slice.lastIndexOf(" ");
  return (lastSpace > limit * 0.55 ? slice.slice(0, lastSpace) : slice).trimEnd();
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
  const { t } = useAppLocale();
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
            accessibilityLabel={
              playing || buffering
                ? t(
                    `Pozastaviť ukážku ${song.title}`,
                    `Pozastavit ukázku ${song.title}`,
                    `Pause preview of ${song.title}`,
                  )
                : t(
                    `Prehrať ukážku ${song.title}`,
                    `Přehrát ukázku ${song.title}`,
                    `Play preview of ${song.title}`,
                  )
            }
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
            accessibilityLabel={t(
              `Otvoriť ${song.title} v Spotify`,
              `Otevřít ${song.title} ve Spotify`,
              `Open ${song.title} in Spotify`,
            )}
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
          {t(
            "Skladbu sa nepodarilo prehrať alebo otvoriť.",
            "Skladbu se nepodařilo přehrát nebo otevřít.",
            "Could not play or open song.",
          )}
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

export function WeeklyNoteCard({ note }: { note: WeeklyNote }) {
  const { palette } = useAppTheme();
  const { locale, t } = useAppLocale();
  const expiry = weeklyNoteExpiryLabel(note.daysLeft, locale);
  const label = t("Týždenná stopa", "Týdenní stopa", "Weekly note");
  return (
    <View
      accessible
      accessibilityLabel={`${label}. ${note.text}. ${expiry}`}
      style={{
        backgroundColor: palette.muted,
        borderWidth: 1,
        borderColor: palette.border,
        borderRadius: Radius.lg,
        borderCurve: "continuous",
        padding: 16,
        gap: 10,
      }}
    >
      <Text
        style={{
          color: palette.foreground,
          fontSize: 19,
          lineHeight: 26,
          fontFamily: typography.display,
        }}
      >
        „{note.text}“
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Clock size={13} color={palette.mutedForeground} strokeWidth={2} />
        <Text
          style={{
            color: palette.mutedForeground,
            fontSize: 12,
            fontFamily: typography.emphasis,
            fontVariant: ["tabular-nums"],
          }}
        >
          {label} · {expiry}
        </Text>
      </View>
    </View>
  );
}

export function HiddenFieldNote({ block }: { block: HiddenProfileBlock }) {
  const { palette } = useAppTheme();
  const { locale, t } = useAppLocale();
  const fieldLabel = hiddenProfileFieldLabel(block.field, locale);
  const heading = t(
    `${fieldLabel} · vynechané zámerne`,
    `${fieldLabel} · vynecháno záměrně`,
    `${fieldLabel} · left blank`,
  );
  const reason = block.reason.trim();
  return (
    <View
      accessible
      accessibilityLabel={reason ? `${heading}. ${reason}` : heading}
      style={{
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: palette.cerebralBorder ?? palette.border,
        backgroundColor: palette.cerebralMuted ?? palette.muted,
        borderRadius: Radius.md,
        borderCurve: "continuous",
        paddingHorizontal: 14,
        paddingVertical: 12,
        gap: reason ? 5 : 0,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
        <EyeOff size={14} color={palette.mutedForeground} strokeWidth={1.9} />
        <Text
          style={{
            color: palette.mutedForeground,
            fontSize: 12,
            fontFamily: typography.strong,
            letterSpacing: 0.2,
          }}
        >
          {heading}
        </Text>
      </View>
      {reason.length > 0 && (
        <Text
          style={{
            color: palette.foreground,
            fontSize: 14,
            lineHeight: 20,
            fontFamily: typography.body,
          }}
        >
          „{reason}“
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
  hiddenField,
  partnerName,
  opener,
}: {
  answer?: string | null;
  prompt?: string | null;
  compatibility?: MatchCompatibility | null;
  favoriteSong?: FavoriteSong | null;
  hiddenField?: HiddenProfileBlock | null;
  partnerName?: string;
  opener?: ReactNode;
}) {
  const { palette } = useAppTheme();
  const { locale, t } = useAppLocale();
  const haptic = useHaptic();
  const [expanded, setExpanded] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const pause = useRef<{ voice?: () => void; song?: () => void }>({});
  const weeklyNote = parseWeeklyNote(answer);
  const activeNote = weeklyNote && !weeklyNote.expired ? weeklyNote : null;
  const reflection = activeNote ? null : visibleProfileReflection(answer);
  const excerpt = reflection && truncateWords(reflection, 112);
  const canExpand = Boolean(reflection && excerpt !== reflection);
  const question = activeNote ? null : profilePromptQuestion(prompt, locale);
  const map = opener ? compatibility?.priorities : undefined;
  const maxOverlap = map
    ? Math.max(0, ...map.map(({ viewer, candidate }) => Math.min(viewer, candidate)))
    : 0;
  const partnerHeading = partnerName?.trim() || t("Druhý profil", "Druhý profil", "Other profile");
  const partnerA11y = partnerName?.trim() || t("druhý profil", "druhý profil", "other profile");
  const hasText = Boolean(activeNote || reflection);
  const hasCommonGround = compatibility && (
    compatibility.sharedPriorities.length > 0 ||
    (compatibility.complementPriorities?.length ?? 0) > 0 ||
    compatibility.sameArtist ||
    compatibility.sameTrack
  );
  return (
    <>
      {hasText && (
        <View
          style={{
            flexGrow: opener ? 1 : 0,
            justifyContent: "center",
            gap: 8,
          }}
        >
          {activeNote ? (
            <WeeklyNoteCard note={activeNote} />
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
                    {expanded
                      ? t("Zobraziť menej", "Zobrazit méně", "Show less")
                      : t("Čítať ďalej", "Číst dál", "Read more")}
                  </Text>
                </Pressable>
              )}
            </View>
          ) : null}
        </View>
      )}
      {Boolean(opener && (compatibility || favoriteSong)) && (
        <ProfileDisclosure
          title={
            hasCommonGround
              ? t("Čo máme spoločné?", "Co máme společného?", "What do we share?")
              : map
                ? t("Naše priority", "Naše priority", "Our priorities")
                : t("Viac o profile", "Více o profilu", "More about profile")
          }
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
                {t(
                  `Zhoda priorít · ${compatibility.overlapPct} %`,
                  `Shoda priorit · ${compatibility.overlapPct} %`,
                  `Priority overlap · ${compatibility.overlapPct}%`,
                )}
              </Text>
              <Text style={{ color: palette.mutedForeground, lineHeight: 20 }}>
                {t(
                  "Každý z vás rozdelil 10 bodov. Zelenou je zvýraznená vaša najsilnejšia spoločná hodnota.",
                  "Každý z vás rozdělil 10 bodů. Zeleně je zvýrazněna vaše nejsilnější společná hodnota.",
                  "Each of you split 10 points. Green highlights your strongest shared value.",
                )}
              </Text>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ color: palette.accentInk, fontFamily: typography.strong }}>
                  {t("Ty", "Ty", "You")}
                </Text>
                <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>
                  {partnerHeading}
                </Text>
              </View>
              {map.map(({ label, viewer, candidate, mode, complementAligned }) => {
                const isComplement = mode === "complement";
                const isStrongestShared =
                  !isComplement && maxOverlap > 0 && Math.min(viewer, candidate) === maxOverlap;
                const highlightSage = isStrongestShared || complementAligned;
                return (
                  <View
                    key={label}
                    accessible
                    accessibilityLabel={t(
                      `${label}. Ty ${viewer} z 5, ${partnerA11y} ${candidate} z 5`,
                      `${label}. Ty ${viewer} z 5, ${partnerA11y} ${candidate} z 5`,
                      `${label}. You ${viewer} of 5, ${partnerA11y} ${candidate} of 5`,
                    )}
                    style={{ gap: 6 }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <Text
                        style={{
                          color: highlightSage ? palette.sage : palette.foreground,
                          fontFamily: typography.emphasis,
                          fontSize: 14,
                        }}
                      >
                        {label}
                      </Text>
                      {isComplement ? (
                        <Text
                          style={{
                            color: complementAligned ? palette.sage : palette.accentInk,
                            fontFamily: typography.strong,
                            fontSize: 12,
                          }}
                        >
                          {complementAligned
                            ? t("Opak · dopĺňa ťa", "Opak · doplňuje tě", "Opposite · fits")
                            : t("Hľadáš opak", "Hledáš opak", "Seeking opposite")}
                        </Text>
                      ) : isStrongestShared ? (
                        <Text
                          style={{
                            color: palette.sage,
                            fontFamily: typography.strong,
                            fontSize: 12,
                          }}
                        >
                          {t("Najsilnejšia zhoda", "Nejsilnější shoda", "Strongest match")}
                        </Text>
                      ) : null}
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Text
                        style={{
                          color: highlightSage ? palette.sage : palette.accentInk,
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
                            backgroundColor: highlightSage ? palette.sage : palette.accentInk,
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
                            backgroundColor: highlightSage ? palette.sage : palette.foreground,
                          }}
                        />
                      </View>
                      <Text
                        style={{
                          color: highlightSage ? palette.sage : palette.foreground,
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
          {hiddenField?.field === "song" ? (
            <HiddenFieldNote block={hiddenField} />
          ) : favoriteSong ? (
            <ProfileSong
              song={favoriteSong}
              beforePlay={() => pause.current.voice?.()}
              registerPause={(fn) => {
                pause.current.song = fn;
              }}
            />
          ) : null}
          {hiddenField?.field === "moments" && <HiddenFieldNote block={hiddenField} />}
        </ProfileDetailsReveal>
      )}
      {opener && <View style={{ marginTop: "auto" }}>{opener}</View>}
    </>
  );
}
