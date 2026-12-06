import { useEvent } from "expo";
import { useNetworkState } from "expo-network";
import { useFocusEffect, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import {
  ArrowDown,
  ArrowUp,
  Camera,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Compass,
  Eye,
  Film,
  Lock,
  MessageSquareQuote,
  Mic,
  Moon,
  Music,
  Pencil,
  Settings,
  Sun,
  Trash2,
  Upload,
} from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, { FadeInDown, ReduceMotion, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle } from "react-native-svg";
import {
  PRIORITY_CATEGORIES,
  PROFILE_PROMPTS,
  REFLECTION_MAX_LENGTH,
  computeMatchCompatibility,
  featuredProfileAnswer,
  orderProfileVideoSlots,
  readProfileCustomization,
  type FavoriteSong,
  type ProfileCustomization,
  type ProfilePrompt,
} from "@antidote/shared";
import { ProfileLivenessVerification } from "@/components/didit-verification";
import { MotionPressable } from "@/components/motion-pressable";
import {
  formatMediaTime,
  MatchCardIdentity,
  ProfileCardDetails,
  ProfileDisclosure,
  ProfileSong,
  VoiceIntroPlayer,
} from "@/components/profile-card-details";
import { ProfileAction, ProfileSheet } from "@/components/profile-sheet";
import { ProfileClip, ProfileVideoGrid } from "@/components/profile-visibility-preview";
import { ResonanceAvatar } from "@/components/resonance-avatar";
import { VideoRecorderModal } from "@/components/video-recorder-modal";
import { VoiceIntroDrawer } from "@/components/voice-intro-drawer";
import { useAuth, type AuthUserProfile } from "@/lib/auth-context";
import { useDockScroll } from "@/lib/dock-scroll";
import { saveFavoriteSong } from "@/lib/favorite-song";
import { useHaptic } from "@/lib/haptics";
import { useFavoriteSongSearch } from "@/lib/use-favorite-song-search";
import { pickSnippetVideo } from "@/lib/snippet-video";
import {
  deleteSnippetVideo,
  removeProfileVoiceIntro,
  saveProfileCustomization,
  saveProfileVoiceIntroFile,
  saveSnippetVideo,
} from "@/lib/supabase";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";

type Sheet = "editor" | "voice" | "music" | "personality";
type ProfileTab = "overview" | "security";
type SaveStatus = "idle" | "pending" | "waiting" | "success" | "error";
const ATTACHMENT_LABELS: Record<string, string> = {
  Secure: "Bezpečný",
  Anxious: "Úzkostný",
  Avoidant: "Vyhýbavý",
  Fearful: "Dezorganizovaný",
};
const SAVE_MESSAGES: Record<SaveStatus, string> = {
  idle: "",
  pending: "Ukladám zmeny…",
  waiting: "Čakám na pripojenie.",
  success: "Zmeny sú uložené.",
  error: "Zmeny sa nepodarilo uložiť.",
};

export function ProfileScreen() {
  const { user, profile } = useAuth();
  if (!user || !profile) return null;
  return <ProfileContent key={user.id} ownerId={user.id} profile={profile} />;
}

function ProfileContent({ ownerId, profile }: { ownerId: string; profile: AuthUserProfile }) {
  const onDockScroll = useDockScroll("profile");
  const { palette, isDark, toggleTheme } = useAppTheme();
  const { setProfile } = useAuth();
  const updateOwnProfile = useCallback(
    (update: (current: AuthUserProfile) => AuthUserProfile) => {
      setProfile((current) => (current?.id === ownerId ? update(current) : current));
    },
    [ownerId, setProfile],
  );
  const router = useRouter();
  const haptic = useHaptic();
  const insets = useSafeAreaInsets();
  const network = useNetworkState();
  const offline = network.isConnected === false || network.isInternetReachable === false;
  const savedCustomization =
    profile.customization ?? readProfileCustomization(null, null, null, profile.sharedReflection);
  const [draft, setDraft] = useState(savedCustomization);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const saveQueue = useRef<{
    pending?: ProfileCustomization;
    running: boolean;
    timer?: ReturnType<typeof setTimeout>;
  }>({ running: false });
  useEffect(() => {
    const queue = saveQueue.current;
    return () => clearTimeout(queue.timer);
  }, []);

  const reduceMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<ProfileTab>("overview");
  const [momentsExpanded, setMomentsExpanded] = useState(false);
  const [failedAvatarVideoUrl, setFailedAvatarVideoUrl] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [sheetVisible, setSheetVisible] = useState(false);
  const [editorMode, setEditorMode] = useState<"edit" | "preview">("edit");
  const [editorSection, setEditorSection] = useState<"questions" | "moments">("questions");
  const [consented, setConsented] = useState(false);
  const [otherAnswersOpen, setOtherAnswersOpen] = useState(false);
  const [recorderSlot, setRecorderSlot] = useState<number | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaError, setMediaError] = useState("");
  const pause = useRef<{ voice?: () => void; song?: () => void }>({});

  const videos = profile.videoUrls ?? [];
  const { filled, all } = orderProfileVideoSlots(draft.videoOrder, videos);
  const leadVideoUrl = filled[0] !== undefined ? videos[filled[0]] : undefined;
  const showAvatarVideo = Boolean(leadVideoUrl && failedAvatarVideoUrl !== leadVideoUrl);
  const answered = PROFILE_PROMPTS.filter(({ id }) => draft.answers[id]?.trim());
  const nextUnanswered = PROFILE_PROMPTS.find(({ id }) => !draft.answers[id]?.trim());
  const lead = answered.find(({ id }) => id === draft.featuredPrompt) ?? answered[0];
  const rest = answered.filter(({ id }) => id !== lead?.id);
  const introExists = Boolean(profile.voiceIntroPath || profile.voiceIntroUrl);
  const attachment = ATTACHMENT_LABELS[profile.attachmentStyle ?? "Secure"] ?? "Bezpečný";
  const cognitiveDepth = Math.round((profile.cognitiveDepth ?? 0.55) * 100);
  const priority = PRIORITY_CATEGORIES.find(({ id }) => id === profile.topPriority)?.label;
  const completedPillars = [
    Boolean(profile.topPriority),
    answered.length > 0,
    introExists,
    filled.length > 0,
    Boolean(profile.favoriteSong),
  ].filter(Boolean).length;
  const completeness = completedPillars * 20;
  const avatarRingSize = 98;
  const avatarStroke = 3.5;
  const avatarRadius = (avatarRingSize - avatarStroke) / 2;
  const avatarCircumference = 2 * Math.PI * avatarRadius;
  const showcaseBg = isDark ? "#2c1218" : "#4b151d";
  const showcaseText = "#faf3ee";
  const showcaseMuted = "rgba(250, 243, 238, 0.78)";
  const panel = {
    backgroundColor: palette.surface,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    borderWidth: 1,
    borderColor: palette.border,
    padding: 14,
    gap: 10,
  };
  const sectionHeading = {
    color: palette.foreground,
    fontSize: 16,
    fontFamily: typography.display,
  };
  const mutedText = { color: palette.mutedForeground, fontSize: 14, lineHeight: 20 };
  const inputStyle = {
    color: palette.foreground,
    backgroundColor: palette.background,
    borderRadius: 13,
    padding: 12,
    fontSize: 15,
  };

  const flush = useCallback(async () => {
    const queue = saveQueue.current;
    clearTimeout(queue.timer);
    if (queue.running || !queue.pending) return;
    if (offline) {
      setSaveStatus("waiting");
      return;
    }
    queue.running = true;
    setSaveStatus("pending");
    try {
      while (queue.pending) {
        const next = queue.pending;
        queue.pending = undefined;
        try {
          await saveProfileCustomization(ownerId, next);
          updateOwnProfile((current) => ({
            ...current,
            customization: next,
            sharedReflection: featuredProfileAnswer(next),
          }));
        } catch {
          queue.pending ??= next;
          setSaveStatus("error");
          return;
        }
      }
      setSaveStatus("success");
    } finally {
      queue.running = false;
    }
  }, [offline, ownerId, updateOwnProfile]);

  useEffect(() => {
    if (saveStatus === "waiting" && !offline) void flush();
  }, [flush, offline, saveStatus]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") void flush();
    });
    return () => subscription.remove();
  }, [flush]);

  function schedule(next: ProfileCustomization) {
    setDraft(next);
    const queue = saveQueue.current;
    queue.pending = readProfileCustomization(next.answers, next.featuredPrompt, next.videoOrder);
    clearTimeout(queue.timer);
    queue.timer = setTimeout(() => void flush(), 400);
    setSaveStatus("pending");
  }

  function editAnswer(id: ProfilePrompt, text: string) {
    if (text.trim() === (draft.answers[id]?.trim() ?? "")) {
      setDraft({ ...draft, answers: { ...draft.answers, [id]: text } });
      return;
    }
    const featuredPrompt = text.trim()
      ? id
      : draft.featuredPrompt === id
        ? null
        : draft.featuredPrompt;
    schedule({ ...draft, answers: { ...draft.answers, [id]: text }, featuredPrompt });
  }

  function move(slot: number, direction: -1 | 1) {
    const target = filled[filled.indexOf(slot) + direction];
    if (target === undefined) return;
    schedule({
      ...draft,
      videoOrder: draft.videoOrder.map((current) =>
        current === slot ? target : current === target ? slot : current,
      ),
    });
  }

  function openSheet(next: Sheet) {
    pause.current.voice?.();
    pause.current.song?.();
    pause.current = {};
    haptic("tap");
    setSheet(next);
    setSheetVisible(true);
  }

  const dismissSheet = () => setSheetVisible(false);
  const clearSheet = () => setSheet(null);

  function openEditor(
    nextMode: "edit" | "preview",
    section: "questions" | "moments" = "questions",
  ) {
    if (!saveQueue.current.pending && !saveQueue.current.running) setDraft(savedCustomization);
    setEditorMode(nextMode);
    setConsented(false);
    setEditorSection(section);
    setMediaError("");
    openSheet("editor");
  }

  async function saveClip(slot: number, uri: string) {
    const url = await saveSnippetVideo(ownerId, slot + 1, uri);
    updateOwnProfile((current) => {
      const nextVideos = [...(current.videoUrls ?? ["", "", "", ""])];
      nextVideos[slot] = url;
      return { ...current, videoUrls: nextVideos };
    });
  }

  async function pickClip(slot: number) {
    if (mediaBusy) return;
    setMediaError("");
    setMediaBusy(true);
    try {
      const uri = await pickSnippetVideo();
      if (!uri) return;
      await saveClip(slot, uri);
      haptic("success");
    } catch (error) {
      setMediaError(error instanceof Error ? error.message : "Nahrávanie zlyhalo.");
      haptic("error");
    } finally {
      setMediaBusy(false);
    }
  }

  function removeClip(slot: number) {
    Alert.alert(`Odstrániť video ${slot + 1}?`, "Video sa odstráni z tvojho profilu.", [
      { text: "Zrušiť", style: "cancel" },
      {
        text: "Odstrániť video",
        style: "destructive",
        onPress: () => {
          setMediaError("");
          setMediaBusy(true);
          void (async () => {
            try {
              await deleteSnippetVideo(ownerId, slot + 1);
              updateOwnProfile((current) => {
                const nextVideos = [...(current.videoUrls ?? ["", "", "", ""])];
                nextVideos[slot] = "";
                return { ...current, videoUrls: nextVideos };
              });
            } catch {
              setMediaError("Video sa nepodarilo odstrániť z profilu.");
            } finally {
              setMediaBusy(false);
            }
          })();
        },
      },
    ]);
  }

  const sectionTitle = (
    title: string,
    label: string,
    onPress: () => void,
    icon?: React.ReactNode,
  ) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Text accessibilityRole="header" style={{ ...sectionHeading, flex: 1 }}>
        {title}
      </Text>
      <ProfileAction label={label} onPress={onPress}>
        {icon}
      </ProfileAction>
    </View>
  );

  const modeButtons = (labels: string[], selected: number, onSelect: (index: number) => void) => (
    <View style={{ flexDirection: "row", gap: 6 }}>
      {labels.map((label, index) => (
        <Pressable
          key={label}
          accessibilityRole="button"
          accessibilityState={{ selected: selected === index }}
          onPress={() => onSelect(index)}
          style={{
            flex: 1,
            padding: 8,
            minHeight: 44,
            justifyContent: "center",
            borderRadius: 14,
            backgroundColor: selected === index ? palette.foreground : palette.muted,
          }}
        >
          <Text
            style={{
              color: selected === index ? palette.background : palette.foreground,
              textAlign: "center",
              fontWeight: "700",
            }}
          >
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  const questions = (
    <View style={panel}>
      <Text accessibilityRole="header" style={sectionHeading}>
        Profilové otázky
      </Text>
      <Text style={mutedText}>
        Odpovede sa ukladajú automaticky. Keď upravíš neprázdnu odpoveď, zobrazí sa na tvojej karte
        v Spojeniach.
      </Text>
      {PROFILE_PROMPTS.map(({ id, question }) => (
        <View key={id} style={{ gap: 5 }}>
          <Text style={{ color: palette.foreground, fontWeight: "700" }}>{question}</Text>
          <TextInput
            value={draft.answers[id] ?? ""}
            accessibilityLabel={question}
            onChangeText={(text) => editAnswer(id, text)}
            onBlur={() => void flush()}
            multiline
            maxLength={REFLECTION_MAX_LENGTH}
            style={{ ...inputStyle, minHeight: 80, textAlignVertical: "top" }}
          />
        </View>
      ))}
    </View>
  );
  const renderMomentsPanel = (onCollapse?: () => void) => (
    <View style={panel}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text accessibilityRole="header" style={{ ...sectionHeading, flex: 1 }}>
          Videomomenty ({filled.length}/4)
        </Text>
        {onCollapse && (
          <ProfileAction label="Skryť" onPress={onCollapse}>
            <ChevronUp size={16} color={palette.foreground} />
          </ProfileAction>
        )}
      </View>
      <Text style={mutedText}>
        Videá sa sprístupnia po vzájomnom súhlase. Poradie zmeníš šípkami.
      </Text>
      {!!mediaError && (
        <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
          {mediaError}
        </Text>
      )}
      {mediaBusy && <ActivityIndicator color={palette.accent} />}
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          justifyContent: "space-between",
          rowGap: 10,
        }}
      >
        {all.map((slot, position) => (
          <View
            key={slot}
            style={{
              width: "48%",
              gap: 5,
              borderColor: palette.border,
              borderWidth: 1,
              borderRadius: 14,
              padding: 8,
            }}
          >
            {videos[slot] ? (
              <ProfileClip url={videos[slot]} label={`Video ${slot + 1}`} />
            ) : (
              <View
                style={{
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: palette.muted,
                  aspectRatio: 3 / 4,
                  borderRadius: 12,
                }}
              >
                <Film size={24} color={palette.mutedForeground} />
              </View>
            )}
            <Text style={{ color: palette.foreground, fontWeight: "700" }}>
              {videos[slot] ? "Video" : "Moment"} {slot + 1}
            </Text>
            {videos[slot] ? (
              <>
                <View style={{ flexDirection: "row", gap: 4 }}>
                  {([-1, 1] as const).map((direction) => {
                    const MoveIcon = direction === -1 ? ArrowUp : ArrowDown;
                    const disabled = !videos[all[position + direction]];
                    return (
                      <Pressable
                        key={direction}
                        accessibilityRole="button"
                        accessibilityLabel={`Posunúť video ${slot + 1} ${direction === -1 ? "vyššie" : "nižšie"}`}
                        accessibilityState={{ disabled }}
                        disabled={disabled}
                        onPress={() => move(slot, direction)}
                        style={{
                          flex: 1,
                          alignItems: "center",
                          justifyContent: "center",
                          minHeight: 44,
                          backgroundColor: palette.muted,
                          borderRadius: 12,
                          opacity: disabled ? 0.45 : 1,
                        }}
                      >
                        <MoveIcon size={17} color={palette.foreground} />
                      </Pressable>
                    );
                  })}
                </View>
                <ProfileAction
                  label="Odstrániť"
                  danger
                  disabled={mediaBusy}
                  onPress={() => removeClip(slot)}
                >
                  <Trash2 size={15} color={palette.destructive} />
                </ProfileAction>
              </>
            ) : (
              <>
                <ProfileAction
                  label="Nahrať"
                  disabled={mediaBusy}
                  onPress={() => setRecorderSlot(slot)}
                >
                  <Camera size={16} color={palette.foreground} />
                </ProfileAction>
                <ProfileAction
                  label="Z galérie"
                  disabled={mediaBusy}
                  onPress={() => void pickClip(slot)}
                >
                  <Upload size={15} color={palette.foreground} />
                </ProfileAction>
              </>
            )}
          </View>
        ))}
      </View>
    </View>
  );
  const saveFeedback = saveStatus !== "idle" && (
    <View style={{ gap: 4 }}>
      <Text
        accessibilityLiveRegion="polite"
        style={{ color: saveStatus === "error" ? palette.destructive : palette.mutedForeground }}
      >
        {SAVE_MESSAGES[saveStatus]}
      </Text>
      {saveStatus === "error" && (
        <ProfileAction label="Skúsiť znova" onPress={() => void flush()} />
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <Animated.ScrollView
        onScroll={onDockScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingTop: insets.top + 10,
          paddingBottom: 96 + insets.bottom,
          paddingHorizontal: 18,
          gap: 16,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text
            accessibilityRole="header"
            style={{
              color: palette.foreground,
              fontSize: 30,
              fontFamily: typography.title,
              letterSpacing: -0.6,
              flexShrink: 1,
            }}
          >
            Profil
          </Text>
          <Text
            style={{
              color: profile.status === "FROZEN" ? palette.mutedForeground : palette.sage,
              backgroundColor: palette.muted,
              borderRadius: 999,
              overflow: "hidden",
              paddingVertical: 4,
              paddingHorizontal: 9,
              fontSize: 12,
              fontFamily: typography.strong,
            }}
          >
            {profile.status === "FROZEN" ? "Zmrazený" : "Aktívny"}
          </Text>
          <View style={{ flex: 1 }} />
          {(
            [
              {
                label: isDark ? "Svetlý režim" : "Tmavý režim",
                icon: isDark ? Sun : Moon,
                action: toggleTheme,
              },
              { label: "Nastavenia", icon: Settings, action: () => router.push("/settings") },
              { label: "Upraviť profil", icon: Pencil, action: () => openEditor("edit") },
            ] as const
          ).map(({ label, icon: Icon, action }) => (
            <MotionPressable
              key={label}
              accessibilityRole="button"
              accessibilityLabel={label}
              onPress={() => {
                haptic("tap");
                action();
              }}
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon size={21} color={palette.foreground} />
            </MotionPressable>
          ))}
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 4 }}>
          <MotionPressable
            accessibilityRole="button"
            accessibilityLabel={
              momentsExpanded ? "Skryť videomomenty" : "Rozbaliť sekciu s videomomentami"
            }
            accessibilityState={{ expanded: momentsExpanded }}
            onPress={() => {
              haptic("tap");
              setMomentsExpanded((open) => !open);
            }}
            style={{
              width: avatarRingSize,
              height: avatarRingSize,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Svg
              width={avatarRingSize}
              height={avatarRingSize}
              style={{ position: "absolute", top: 0, left: 0 }}
            >
              <Circle
                cx={avatarRingSize / 2}
                cy={avatarRingSize / 2}
                r={avatarRadius}
                stroke={palette.border}
                strokeWidth={avatarStroke}
                fill="none"
              />
              <Circle
                cx={avatarRingSize / 2}
                cy={avatarRingSize / 2}
                r={avatarRadius}
                stroke={completeness === 100 ? palette.sage : palette.foreground}
                strokeWidth={avatarStroke}
                strokeDasharray={`${avatarCircumference} ${avatarCircumference}`}
                strokeDashoffset={avatarCircumference * (1 - completeness / 100)}
                strokeLinecap="round"
                fill="none"
                rotation={-90}
                origin={`${avatarRingSize / 2}, ${avatarRingSize / 2}`}
              />
            </Svg>
            <View
              style={{
                width: 84,
                height: 84,
                borderRadius: 42,
                overflow: "hidden",
                backgroundColor: palette.muted,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {showAvatarVideo && leadVideoUrl ? (
                <ProfileAvatarVideo
                  key={leadVideoUrl}
                  url={leadVideoUrl}
                  paused={momentsExpanded || sheet !== null || recorderSlot !== null}
                  onError={() => setFailedAvatarVideoUrl(leadVideoUrl)}
                />
              ) : (
                <ResonanceAvatar name={profile.name} seed={ownerId} size={84} />
              )}
            </View>
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                top: 2,
                right: 2,
                width: 26,
                height: 26,
                borderRadius: 13,
                backgroundColor: momentsExpanded ? palette.foreground : palette.surface,
                borderWidth: 1,
                borderColor: momentsExpanded ? palette.foreground : palette.border,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {momentsExpanded ? (
                <ChevronUp size={14} color={palette.background} />
              ) : (
                <Film size={13} color={palette.foreground} />
              )}
            </View>
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                bottom: -6,
                backgroundColor: palette.foreground,
                borderRadius: 999,
                paddingHorizontal: 9,
                paddingVertical: 2,
                borderWidth: 2,
                borderColor: palette.background,
              }}
            >
              <Text
                style={{
                  color: palette.background,
                  fontSize: 11,
                  fontFamily: typography.strong,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {completeness} %
              </Text>
            </View>
          </MotionPressable>

          <View style={{ flex: 1, gap: 8 }}>
            <Text
              accessibilityRole="header"
              style={{
                color: palette.foreground,
                fontSize: 24,
                fontFamily: typography.title,
                letterSpacing: -0.4,
              }}
            >
              {profile.name}
              {profile.age > 0 ? `, ${profile.age}` : ""}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  backgroundColor: palette.surface,
                  borderWidth: 1,
                  borderColor: palette.border,
                  borderRadius: 999,
                  paddingHorizontal: 11,
                  paddingVertical: 6,
                }}
              >
                <Compass size={13} color={palette.accentInk} />
                <Text
                  style={{
                    color: palette.foreground,
                    fontSize: 13,
                    fontFamily: typography.emphasis,
                  }}
                >
                  {priority ? `${priority} · ${profile.city}` : profile.city}
                </Text>
              </View>
              <MotionPressable
                accessibilityRole="button"
                accessibilityLabel={
                  momentsExpanded ? "Skryť videomomenty" : "Rozbaliť videomomenty"
                }
                accessibilityState={{ expanded: momentsExpanded }}
                onPress={() => {
                  haptic("tap");
                  setMomentsExpanded((open) => !open);
                }}
                hitSlop={6}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  backgroundColor: momentsExpanded ? palette.foreground : palette.muted,
                  borderRadius: 999,
                  paddingHorizontal: 11,
                  paddingVertical: 6,
                }}
              >
                <Film
                  size={13}
                  color={momentsExpanded ? palette.background : palette.accentInk}
                />
                <Text
                  style={{
                    color: momentsExpanded ? palette.background : palette.foreground,
                    fontSize: 13,
                    fontFamily: typography.strong,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  Videá {filled.length}/4
                </Text>
                {momentsExpanded ? (
                  <ChevronUp size={13} color={palette.background} />
                ) : (
                  <ChevronDown size={13} color={palette.mutedForeground} />
                )}
              </MotionPressable>
            </View>
          </View>
        </View>

        {momentsExpanded && (
          <Animated.View
            entering={
              reduceMotion
                ? undefined
                : FadeInDown.duration(180).reduceMotion(ReduceMotion.System)
            }
          >
            {renderMomentsPanel(() => {
              haptic("tap");
              setMomentsExpanded(false);
            })}
          </Animated.View>
        )}

        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel={
            nextUnanswered
              ? `Odpovedať na otázku: ${nextUnanswered.question}`
              : "Upraviť profilové otázky"
          }
          onPress={() => {
            haptic("tap");
            openEditor("edit", "questions");
          }}
          style={{
            backgroundColor: palette.surface,
            borderRadius: 20,
            borderCurve: "continuous",
            borderWidth: 1,
            borderColor: palette.border,
            paddingHorizontal: 14,
            paddingVertical: 12,
            minHeight: 60,
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
          }}
        >
          <View
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: palette.resonanceGlow,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <MessageSquareQuote size={18} color={palette.accentInk} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text
              numberOfLines={2}
              style={{
                color: palette.foreground,
                fontSize: 14,
                fontFamily: typography.emphasis,
              }}
            >
              {nextUnanswered
                ? nextUnanswered.question
                : lead
                  ? lead.question
                  : "Doplň profilovú otázku"}
            </Text>
            <Text style={{ color: palette.mutedForeground, fontSize: 12 }}>
              {nextUnanswered
                ? "Odpovedz pre lepšie spojenia"
                : `${answered.length} z ${PROFILE_PROMPTS.length} otázok · Upraviť`}
            </Text>
          </View>
          <ChevronRight size={18} color={palette.mutedForeground} />
        </MotionPressable>

        <View
          accessibilityRole="tablist"
          style={{
            flexDirection: "row",
            borderBottomWidth: 1,
            borderBottomColor: palette.border,
          }}
        >
          {(
            [
              ["overview", "Prehľad"],
              ["security", "Bezpečnosť"],
            ] as const
          ).map(([tabKey, label]) => {
            const selected = activeTab === tabKey;
            return (
              <Pressable
                key={tabKey}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => {
                  if (activeTab === tabKey) return;
                  haptic("tap");
                  setActiveTab(tabKey);
                }}
                style={{
                  flex: 1,
                  minHeight: 46,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{
                    color: selected ? palette.foreground : palette.mutedForeground,
                    fontSize: 15,
                    fontFamily: selected ? typography.strong : typography.emphasis,
                  }}
                >
                  {label}
                </Text>
                {selected && (
                  <View
                    style={{
                      position: "absolute",
                      bottom: -1,
                      left: 18,
                      right: 18,
                      height: 2.5,
                      borderRadius: 2,
                      backgroundColor: palette.foreground,
                    }}
                  />
                )}
              </Pressable>
            );
          })}
        </View>

        {sheet !== "editor" && (saveStatus === "error" || saveStatus === "waiting") && saveFeedback}

        {activeTab === "overview" ? (
          <View style={{ gap: 14 }}>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <MotionPressable
                accessibilityRole="button"
                accessibilityLabel="Hlasová vizitka"
                onPress={() => openSheet("voice")}
                style={{
                  flex: 1,
                  backgroundColor: palette.surface,
                  borderRadius: 20,
                  borderCurve: "continuous",
                  borderWidth: 1,
                  borderColor: palette.border,
                  padding: 14,
                  gap: 10,
                  minHeight: 96,
                  justifyContent: "space-between",
                }}
              >
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 18,
                    backgroundColor: introExists ? palette.resonanceGlow : palette.muted,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Mic
                    size={17}
                    color={introExists ? palette.accentInk : palette.mutedForeground}
                  />
                </View>
                <View style={{ gap: 2 }}>
                  <Text style={{ color: palette.mutedForeground, fontSize: 12 }}>
                    Hlasová vizitka
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: palette.foreground,
                      fontSize: 15,
                      fontFamily: typography.strong,
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {introExists
                      ? profile.voiceIntroDuration
                        ? formatMediaTime(profile.voiceIntroDuration)
                        : "Nahratá"
                      : "Nahrať (10 s)"}
                  </Text>
                </View>
              </MotionPressable>

              <MotionPressable
                accessibilityRole="button"
                accessibilityLabel="Spotify obľúbená skladba"
                onPress={() => openSheet("music")}
                style={{
                  flex: 1,
                  backgroundColor: palette.surface,
                  borderRadius: 20,
                  borderCurve: "continuous",
                  borderWidth: 1,
                  borderColor: palette.border,
                  padding: 14,
                  gap: 10,
                  minHeight: 96,
                  justifyContent: "space-between",
                }}
              >
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 18,
                    backgroundColor: profile.favoriteSong
                      ? palette.resonanceGlow
                      : palette.muted,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Music
                    size={17}
                    color={profile.favoriteSong ? palette.accentInk : palette.mutedForeground}
                  />
                </View>
                <View style={{ gap: 2 }}>
                  <Text style={{ color: palette.mutedForeground, fontSize: 12 }}>
                    Spotify hymna
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: palette.foreground,
                      fontSize: 15,
                      fontFamily: typography.strong,
                    }}
                  >
                    {profile.favoriteSong ? profile.favoriteSong.title : "Vybrať skladbu"}
                  </Text>
                </View>
              </MotionPressable>
            </View>

            <View
              style={{
                backgroundColor: showcaseBg,
                borderRadius: 26,
                borderCurve: "continuous",
                padding: 18,
                gap: 14,
              }}
            >
              <Text
                accessibilityRole="header"
                style={{
                  color: showcaseText,
                  fontSize: 20,
                  fontFamily: typography.title,
                  textAlign: "center",
                }}
              >
                Tvoja karta v Antidote
              </Text>
              <MotionPressable
                accessibilityRole="button"
                accessibilityLabel="Zobraziť náhľad karty"
                onPress={() => openEditor("preview")}
                style={{
                  backgroundColor: showcaseText,
                  borderRadius: 999,
                  minHeight: 46,
                  paddingHorizontal: 16,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                <Eye size={17} color="#1e1817" />
                <Text
                  style={{
                    color: "#1e1817",
                    fontSize: 15,
                    fontFamily: typography.strong,
                  }}
                >
                  Zobraziť náhľad
                </Text>
              </MotionPressable>
              <View
                style={{
                  backgroundColor: "rgba(255, 255, 255, 0.09)",
                  borderRadius: 18,
                  padding: 14,
                  gap: 10,
                }}
              >
                {[
                  ["Štýl vzťahovej väzby", attachment],
                  ["Hĺbka uvažovania", `${cognitiveDepth} %`],
                  ["Hlavná priorita", priority ?? "Nenastavená"],
                  ["Videomomenty", `${filled.length} / 4`],
                ].map(([label, value]) => (
                  <View
                    key={label}
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                      alignItems: "baseline",
                      gap: 10,
                    }}
                  >
                    <Text style={{ color: showcaseMuted, fontSize: 14, flexShrink: 1 }}>
                      {label}
                    </Text>
                    <Text
                      style={{
                        color: showcaseText,
                        fontSize: 14,
                        fontFamily: typography.strong,
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {value}
                    </Text>
                  </View>
                ))}
              </View>
              <MotionPressable
                accessibilityRole="button"
                accessibilityLabel="Podrobnosti osobnosti"
                onPress={() => openSheet("personality")}
                style={{
                  minHeight: 44,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingHorizontal: 4,
                }}
              >
                <Text
                  style={{
                    color: showcaseText,
                    fontSize: 14,
                    fontFamily: typography.emphasis,
                  }}
                >
                  Podrobnosti osobnosti
                </Text>
                <ChevronRight size={17} color={showcaseMuted} />
              </MotionPressable>
            </View>

            {profile.voiceIntroUrl && (
              <View style={panel}>
                {sectionTitle(
                  "Hlasová vizitka",
                  "Zmeniť",
                  () => openSheet("voice"),
                  <Mic size={16} color={palette.foreground} />,
                )}
                <VoiceIntroPlayer
                  key={profile.voiceIntroPath ?? profile.voiceIntroUrl}
                  url={profile.voiceIntroUrl}
                  duration={profile.voiceIntroDuration}
                  title="Tvoj hlas na karte"
                  beforePlay={() => pause.current.song?.()}
                  registerPause={(fn) => {
                    pause.current.voice = fn;
                  }}
                />
              </View>
            )}

            <View style={panel}>
              {sectionTitle(
                "Profilové otázky",
                "Upraviť",
                () => openEditor("edit", "questions"),
                <Pencil size={16} color={palette.foreground} />,
              )}
              {lead ? (
                <>
                  <View
                    style={{ padding: 12, borderRadius: 14, backgroundColor: palette.muted, gap: 5 }}
                  >
                    <Text style={mutedText}>{lead.question}</Text>
                    <Text style={{ color: palette.foreground, fontSize: 15, lineHeight: 22 }}>
                      „{draft.answers[lead.id]}“
                    </Text>
                    <Text style={{ color: palette.accentInk, fontWeight: "700" }}>
                      {lead.id === draft.featuredPrompt ? "V Spojeniach" : "Len pre teba"}
                    </Text>
                  </View>
                  {!!rest.length && (
                    <ProfileDisclosure
                      title={`Ďalšie odpovede (${rest.length})`}
                      open={otherAnswersOpen}
                      onPress={() => setOtherAnswersOpen(!otherAnswersOpen)}
                    />
                  )}
                  {otherAnswersOpen &&
                    rest.map(({ id, question }) => (
                      <View key={id} style={{ gap: 3 }}>
                        <Text style={mutedText}>{question}</Text>
                        <Text style={{ color: palette.foreground }}>{draft.answers[id]}</Text>
                      </View>
                    ))}
                </>
              ) : (
                <Text style={mutedText}>Zatiaľ nemáš vyplnené profilové otázky.</Text>
              )}
            </View>

            {profile.favoriteSong && (
              <View style={panel}>
                {sectionTitle("Spotify · Obľúbená skladba", "Zmeniť", () => openSheet("music"))}
                <ProfileSong
                  key={profile.favoriteSong.spotifyUrl}
                  song={profile.favoriteSong}
                  beforePlay={() => pause.current.voice?.()}
                  registerPause={(fn) => {
                    pause.current.song = fn;
                  }}
                />
              </View>
            )}
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            <ProfileLivenessVerification key={ownerId} userId={ownerId} />
            <View style={panel}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 14,
                    backgroundColor: palette.muted,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Lock size={19} color={palette.accentInk} />
                </View>
                <Text accessibilityRole="header" style={{ ...sectionHeading, flex: 1 }}>
                  Súkromie a viditeľnosť
                </Text>
              </View>
              <Text style={mutedText}>
                Tvoje videomomenty sa v rozhovore odomknú až vtedy, keď so zdieľaním súhlasíte
                obaja.
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <ProfileAction
                  label="Nastavenia účtu"
                  onPress={() => {
                    haptic("tap");
                    router.push("/settings");
                  }}
                >
                  <Settings size={16} color={palette.foreground} />
                </ProfileAction>
                <ProfileAction
                  label="Ochrana súkromia"
                  onPress={() => {
                    haptic("tap");
                    router.push("/legal/privacy");
                  }}
                />
              </View>
            </View>
          </View>
        )}
      </Animated.ScrollView>

      {sheet === "editor" && recorderSlot === null && (
        <ProfileSheet
          title="Tvoj profil"
          visible={sheetVisible}
          onClosed={clearSheet}
          onClose={() => {
            void flush();
            dismissSheet();
          }}
          closeDisabled={mediaBusy}
        >
          {saveFeedback}
          {modeButtons(["Upraviť", "Náhľad"], editorMode === "preview" ? 1 : 0, (index) => {
            if (index === 1) void flush();
            setEditorMode(index === 1 ? "preview" : "edit");
          })}
          {editorMode === "edit" ? (
            editorSection === "moments" ? (
              <>
                {renderMomentsPanel()}
                {questions}
              </>
            ) : (
              <>
                {questions}
                {renderMomentsPanel()}
              </>
            )
          ) : (
            <>
              {modeButtons(["V Spojeniach", "Po súhlase"], consented ? 1 : 0, (index) =>
                setConsented(index === 1),
              )}
              {consented ? (
                <View style={panel}>
                  <Text style={mutedText}>
                    Tvoje videá sa v rozhovore zobrazia, keď so zdieľaním súhlasíte obaja.
                  </Text>
                  <ProfileVideoGrid videos={filled.map((slot) => videos[slot])} />
                </View>
              ) : (
                <View style={panel}>
                  <MatchCardIdentity
                    name={profile.name}
                    age={profile.age}
                    city={profile.city}
                    seed={ownerId}
                  />
                  <ProfileCardDetails
                    answer={featuredProfileAnswer(draft)}
                    prompt={draft.featuredPrompt}
                    favoriteSong={profile.favoriteSong}
                    voiceIntroUrl={profile.voiceIntroUrl}
                    voiceIntroDuration={profile.voiceIntroDuration}
                    compatibility={computeMatchCompatibility({
                      viewerPriorities: profile.priorityDistribution,
                      viewerTopPriority: profile.topPriority,
                      candidatePriorities: profile.priorityDistribution,
                      candidateTopPriority: profile.topPriority,
                      viewerSong: profile.favoriteSong,
                      candidateSong: profile.favoriteSong,
                    })}
                  />
                </View>
              )}
            </>
          )}
        </ProfileSheet>
      )}
      <VideoRecorderModal
        slotIndex={recorderSlot}
        title="Nahrať moment"
        onCapture={saveClip}
        onClose={() => setRecorderSlot(null)}
      />
      {sheet === "voice" && (
        <VoiceIntroDrawer
          hasExisting={introExists}
          visible={sheetVisible}
          onClose={dismissSheet}
          onClosed={clearSheet}
          onSave={async (uri, duration) => {
            const saved = await saveProfileVoiceIntroFile(
              ownerId,
              uri,
              duration,
              profile.voiceIntroPath,
            );
            updateOwnProfile((current) => ({
              ...current,
              voiceIntroPath: saved.path,
              voiceIntroUrl: saved.url,
              voiceIntroDuration: saved.duration,
            }));
            haptic("success");
          }}
          onRemove={async () => {
            await removeProfileVoiceIntro(ownerId, profile.voiceIntroPath);
            updateOwnProfile((current) => ({
              ...current,
              voiceIntroPath: null,
              voiceIntroUrl: null,
              voiceIntroDuration: null,
            }));
            haptic("tap");
          }}
        />
      )}
      {sheet === "music" && (
        <MusicSheet
          current={profile.favoriteSong}
          visible={sheetVisible}
          onClose={dismissSheet}
          onClosed={clearSheet}
          onSave={async (song) => {
            const favoriteSong = await saveFavoriteSong(ownerId, song);
            updateOwnProfile((current) => ({ ...current, favoriteSong }));
            haptic("success");
          }}
        />
      )}
      {sheet === "personality" && (
        <ProfileSheet
          title="Osobnosť"
          visible={sheetVisible}
          onClose={dismissSheet}
          onClosed={clearSheet}
        >
          {[
            ["Štýl vzťahovej väzby", attachment],
            ["Hĺbka uvažovania", `${cognitiveDepth} %`],
            ["Svedomitosť", `${Math.round((profile.conscientiousness ?? 0.5) * 100)} %`],
            ["Extraverzia", `${Math.round((profile.extraversion ?? 0.5) * 100)} %`],
            [
              "Tempo rozhodovania",
              `${(profile.avgResponseTime || 2.45).toFixed(2)} s (${(profile.avgResponseTime || 2.45) < 2.5 ? "rýchle" : "rozvážne"})`,
            ],
            [
              "Vekové rozpätie zhôd",
              `${Math.max(18, Math.floor(profile.age / 2 + 7))} – ${Math.max(18, Math.floor(profile.age / 2 + 7), Math.floor((profile.age - 7) * 2))} rokov`,
            ],
          ].map(([label, value]) => (
            <View
              key={label}
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "baseline",
                gap: 8,
                paddingVertical: 6,
              }}
            >
              <Text style={{ ...mutedText, flexShrink: 1 }}>{label}</Text>
              <Text style={{ color: palette.foreground, fontWeight: "700" }}>{value}</Text>
            </View>
          ))}
          <ProfileAction label="Zavrieť" onPress={dismissSheet} />
        </ProfileSheet>
      )}
    </View>
  );
}

function MusicSheet({
  current,
  visible,
  onClose,
  onClosed,
  onSave,
}: {
  current?: FavoriteSong | null;
  visible: boolean;
  onClose: () => void;
  onClosed: () => void;
  onSave: (song: FavoriteSong | null) => Promise<void>;
}) {
  const { palette } = useAppTheme();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pause = useRef<(() => void) | null>(null);
  const { results, searching, failed, submit } = useFavoriteSongSearch(query);
  async function save(song: FavoriteSong | null) {
    if (busy) return;
    pause.current?.();
    setBusy(true);
    setError("");
    try {
      await onSave(song);
      onClose();
    } catch {
      setError("Skladbu sa nepodarilo uložiť.");
    } finally {
      setBusy(false);
    }
  }

  function close() {
    pause.current?.();
    onClose();
  }

  return (
    <ProfileSheet
      title="Obľúbená skladba"
      visible={visible}
      onClose={close}
      onClosed={onClosed}
      closeDisabled={busy}
      fullHeight
    >
      <Text style={{ color: palette.mutedForeground }}>
        Vyhľadaj skladbu alebo vlož odkaz zo Spotify.
      </Text>
      <TextInput
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={submit}
        returnKeyType="search"
        maxLength={200}
        placeholder="Hľadať skladbu alebo interpreta…"
        placeholderTextColor={palette.mutedForeground}
        accessibilityLabel="Hľadať skladbu alebo interpreta"
        style={{
          color: palette.foreground,
          backgroundColor: palette.muted,
          borderRadius: 14,
          padding: 12,
          fontSize: 15,
        }}
      />
      <View style={{ alignItems: "flex-end" }}>
        <ProfileAction
          label={searching ? "Hľadám…" : "Hľadať"}
          disabled={searching || query.trim().length < 2 || busy}
          onPress={submit}
        />
      </View>
      {failed && (
        <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
          Skladby sa nepodarilo načítať. Skús to znova.
        </Text>
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
          {error}
        </Text>
      )}
      {!searching && !failed && results.length === 0 && (
        <Text style={{ color: palette.mutedForeground }}>Nenašli sa žiadne skladby.</Text>
      )}
      {!searching && results.length > 0 && (
        <Text
          accessibilityRole="header"
          style={{ color: palette.foreground, fontWeight: "700" }}
        >
          {query.trim().length < 2 ? "Návrhy skladieb" : "Výsledky vyhľadávania"}
        </Text>
      )}
      <View style={{ gap: 8 }}>
        {results.map((song) => (
          <ProfileSong
            key={song.id}
            song={song}
            beforePlay={() => pause.current?.()}
            registerPause={(fn) => {
              pause.current = fn;
            }}
            selectionAction={
              <ProfileAction
                label="Vybrať"
                primary
                disabled={busy}
                onPress={() => void save(song)}
              />
            }
          />
        ))}
      </View>
      {current && (
        <ProfileAction
          label="Odstrániť skladbu z profilu"
          danger
          disabled={busy}
          onPress={() => void save(null)}
        />
      )}
    </ProfileSheet>
  );
}

function ProfileAvatarVideo({
  url,
  paused,
  onError,
}: {
  url: string;
  paused: boolean;
  onError: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const [focused, setFocused] = useState(true);
  const player = useVideoPlayer(url, (clip) => {
    clip.muted = true;
    clip.loop = true;
  });
  const status = useEvent(player, "statusChange");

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
    if (status?.status === "error") onError();
  }, [onError, status?.status]);

  useEffect(() => {
    if (!focused || paused || reduceMotion) {
      player.pause();
    } else {
      player.play();
    }
  }, [focused, paused, player, reduceMotion]);

  return (
    <VideoView
      player={player}
      nativeControls={false}
      contentFit="cover"
      surfaceType="textureView"
      pointerEvents="none"
      style={{ width: "100%", height: "100%" }}
    />
  );
}
