import { useQuery } from "@tanstack/react-query";
import { useEvent } from "expo";
import { Image } from "expo-image";
import { useNetworkState } from "expo-network";
import { useFocusEffect, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Compass,
  Eye,
  Film,
  Lock,
  Mic,
  Moon,
  Music,
  Pencil,
  Settings,
  Sun,
} from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, Pressable, Text, TextInput, View } from "react-native";
import Animated, {
  FadeInDown,
  FadeOutUp,
  LinearTransition,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle } from "react-native-svg";
import {
  PRIORITY_CATEGORIES,
  PROFILE_PROMPTS,
  REFLECTION_MAX_LENGTH,
  WEEKLY_NOTE_MAX_LENGTH,
  WEEKLY_NOTE_PROMPT_ID,
  featuredProfileAnswer,
  formatWeeklyNote,
  orderProfileVideoSlots,
  readProfileCustomization,
  readWeeklyNote,
  visibleProfileReflection,
  weeklyNoteExpiryLabel,
  type ProfileCustomization,
  type ProfilePrompt,
} from "@antidote/shared";
import { AntidoteLogo } from "@/components/antidote-logo";
import { ProfileLivenessVerification, useLivenessStatus } from "@/components/didit-verification";
import { MotionPressable } from "@/components/motion-pressable";
import { MusicSheet } from "@/components/music-sheet";
import {
  formatMediaTime,
  ProfileDisclosure,
  ProfileName,
} from "@/components/profile-card-details";
import { ProfileAction, ProfileSheet } from "@/components/profile-sheet";
import { ProfileVisibilityPreview } from "@/components/profile-visibility-preview";
import { ResonanceAvatar } from "@/components/resonance-avatar";
import { StoryMomentsCard } from "@/components/story-moments-card";
import { VideoRecorderModal } from "@/components/video-recorder-modal";
import { VoiceIntroDrawer } from "@/components/voice-intro-drawer";
import { useAuth, type AuthUserProfile } from "@/lib/auth-context";
import { useDockScroll } from "@/lib/dock-scroll";
import { saveFavoriteSong } from "@/lib/favorite-song";
import { useHaptic } from "@/lib/haptics";
import { pickSnippetVideo } from "@/lib/snippet-video";
import { SNIPPET_BUFFER, toCachedVideoSource } from "@/lib/snippet-video-limits";
import {
  deleteSnippetVideo,
  getSignedMediaUrl,
  removeProfileVoiceIntro,
  saveProfileCustomization,
  saveProfileVoiceIntroFile,
  saveSnippetVideo,
} from "@/lib/supabase";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";
import { Radius } from "@/theme";

type Sheet = "editor" | "voice" | "music" | "personality";
type ProfileTab = "overview" | "security";
type SaveStatus = "idle" | "pending" | "waiting" | "success" | "error";
const ATTACHMENT_LABELS: Record<string, string> = {
  Secure: "Bezpečný",
  Anxious: "Úzkostný",
  Avoidant: "Vyhýbavý",
  Fearful: "Dezorganizovaný",
};
const cognitiveDepthLabel = (pct: number) =>
  pct >= 70 ? "Hlbšie súvislosti" : pct >= 45 ? "Vyvážený pohľad" : "Priame reakcie";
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

const mediaTile = {
  flex: 1,
  minWidth: 0,
  padding: 12,
  minHeight: 124,
  borderRadius: Radius.lg,
  borderCurve: "continuous" as const,
  gap: 10,
  justifyContent: "space-between",
} as const;

function ProfileContent({ ownerId, profile }: { ownerId: string; profile: AuthUserProfile }) {
  const onDockScroll = useDockScroll("profile");
  const verification = useLivenessStatus(ownerId);
  const { palette, isDark, toggleTheme } = useAppTheme();
  const mediaInk = palette.foreground;
  const mediaLabel = {
    color: palette.mutedForeground,
    fontSize: 12,
    lineHeight: 15,
    fontFamily: typography.emphasis,
  };
  const mediaTitle = {
    color: mediaInk,
    fontSize: 14,
    lineHeight: 18,
    fontFamily: typography.title,
  };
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
  const tabIndicatorStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: withTiming(activeTab === "security" ? "100%" : "0%", {
          duration: 200,
          reduceMotion: ReduceMotion.System,
        }),
      },
    ],
  }));
  const [momentsExpanded, setMomentsExpanded] = useState(false);
  const [failedAvatarVideoUrl, setFailedAvatarVideoUrl] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [sheetVisible, setSheetVisible] = useState(false);
  const [editorMode, setEditorMode] = useState<"edit" | "preview">("edit");
  const [editorSection, setEditorSection] = useState<"questions" | "moments">("questions");
  const [otherAnswersOpen, setOtherAnswersOpen] = useState(false);
  const [recorderSlot, setRecorderSlot] = useState<number | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaError, setMediaError] = useState("");
  const pause = useRef<{ voice?: () => void; song?: () => void }>({});

  const videos = profile.videoUrls ?? [];
  const { filled, all } = orderProfileVideoSlots(draft.videoOrder, videos);
  const leadVideoUrl = filled[0] !== undefined ? videos[filled[0]] : undefined;
  const showAvatarVideo = Boolean(leadVideoUrl && failedAvatarVideoUrl !== leadVideoUrl);
  const answered = PROFILE_PROMPTS.filter(({ id }) => Boolean(visibleProfileReflection(draft.answers[id])));
  const weeklyNote = readWeeklyNote(draft);
  const activeWeeklyNote = weeklyNote && !weeklyNote.expired ? weeklyNote : null;
  const [noteText, setNoteText] = useState(activeWeeklyNote?.text ?? "");
  const [legacyAnswersOpen, setLegacyAnswersOpen] = useState(false);
  const legacyPrompts = PROFILE_PROMPTS.filter(
    ({ id }) => id !== WEEKLY_NOTE_PROMPT_ID && draft.answers[id]?.trim(),
  );
  const lead = answered.find(({ id }) => id === draft.featuredPrompt) ?? answered[0];
  const rest = answered.filter(({ id }) => id !== lead?.id && id !== WEEKLY_NOTE_PROMPT_ID);
  const introExists = Boolean(profile.voiceIntroPath || profile.voiceIntroUrl);
  const voiceFallbackQuery = useQuery({
    queryKey: ["own-voice-intro-url", ownerId, profile.voiceIntroPath],
    enabled: Boolean(profile.voiceIntroPath && !profile.voiceIntroUrl),
    queryFn: () => getSignedMediaUrl("voice-intros", profile.voiceIntroPath!),
    staleTime: 60_000,
  });
  const resolvedVoiceIntroUrl = profile.voiceIntroUrl || voiceFallbackQuery.data || null;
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
  const panel = {
    backgroundColor: palette.surface,
    borderRadius: Radius.lg,
    borderCurve: "continuous" as const,
    borderWidth: 1,
    borderColor: palette.border,
    padding: 18,
    gap: 14,
  };
  const openSection = {
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: palette.border,
    gap: 12,
  };
  const sectionHeading = {
    color: palette.foreground,
    fontSize: 20,
    fontFamily: typography.title,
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

  function updateWeeklyNote(text: string) {
    setNoteText(text);
    const encoded = formatWeeklyNote(text);
    if (encoded) {
      schedule({
        ...draft,
        answers: { ...draft.answers, [WEEKLY_NOTE_PROMPT_ID]: encoded },
        featuredPrompt: WEEKLY_NOTE_PROMPT_ID,
      });
    } else if (!text.trim() && draft.answers[WEEKLY_NOTE_PROMPT_ID]) {
      const nextAnswers = { ...draft.answers };
      delete nextAnswers[WEEKLY_NOTE_PROMPT_ID];
      const nextFeatured =
        draft.featuredPrompt === WEEKLY_NOTE_PROMPT_ID
          ? (PROFILE_PROMPTS.find(({ id }) => Boolean(visibleProfileReflection(nextAnswers[id])))?.id ?? null)
          : draft.featuredPrompt;
      schedule({ ...draft, answers: nextAnswers, featuredPrompt: nextFeatured });
    }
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

  function setLeadMoment(slot: number) {
    if (!videos[slot] || filled[0] === slot) return;
    haptic("tick");
    schedule({
      ...draft,
      videoOrder: [slot, ...draft.videoOrder.filter((current) => current !== slot)],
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
    if (!saveQueue.current.pending && !saveQueue.current.running) {
      setDraft(savedCustomization);
      const savedNote = readWeeklyNote(savedCustomization);
      setNoteText(savedNote && !savedNote.expired ? savedNote.text : "");
    }
    setEditorMode(nextMode);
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
    haptic("tap");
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
    haptic("tap");
    Alert.alert(`Odstrániť video ${slot + 1}?`, "Video sa odstráni z tvojho profilu.", [
      { text: "Zrušiť", style: "cancel" },
      {
        text: "Odstrániť video",
        style: "destructive",
        onPress: () => {
          haptic("warning");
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
              haptic("error");
              setMediaError("Video sa nepodarilo odstrániť z profilu.");
            } finally {
              setMediaBusy(false);
            }
          })();
        },
      },
    ]);
  }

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
            borderRadius: Radius.md,
            backgroundColor: selected === index ? palette.foreground : palette.muted,
          }}
        >
          <Text
            style={{
              color: selected === index ? palette.background : palette.foreground,
              textAlign: "center",
              fontFamily: typography.strong,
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
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={sectionHeading}>
          Týždenná stopa
        </Text>
        <Text style={mutedText}>Zmizne po 7 dňoch.</Text>
      </View>
      <View style={{ gap: 8 }}>
        <TextInput
          value={noteText}
          accessibilityLabel="Týždenná stopa"
          placeholder="Čo tento týždeň riešiš alebo zažívaš?"
          placeholderTextColor={palette.mutedForeground}
          onChangeText={updateWeeklyNote}
          onBlur={() => void flush()}
          multiline
          maxLength={WEEKLY_NOTE_MAX_LENGTH}
          style={{ ...inputStyle, minHeight: 88, textAlignVertical: "top" }}
        />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Text style={{ flex: 1, color: palette.mutedForeground, fontSize: 12 }}>
            {activeWeeklyNote
              ? weeklyNoteExpiryLabel(activeWeeklyNote.daysLeft)
              : weeklyNote?.expired
                ? "Vypršala · pridaj novú"
                : "Ukladá sa automaticky"}
          </Text>
          {(activeWeeklyNote || weeklyNote?.expired || noteText.length > 0) && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Vymazať týždennú stopu"
              hitSlop={8}
              onPress={() => {
                haptic("tap");
                updateWeeklyNote("");
              }}
              style={{ minHeight: 32, justifyContent: "center" }}
            >
              <Text style={{ color: palette.destructive, fontSize: 13, fontFamily: typography.emphasis }}>
                Vymazať
              </Text>
            </Pressable>
          )}
          <Text
            style={{
              color: palette.mutedForeground,
              fontSize: 12,
              fontVariant: ["tabular-nums"],
            }}
          >
            {noteText.length}/{WEEKLY_NOTE_MAX_LENGTH}
          </Text>
        </View>
      </View>
      {legacyPrompts.length > 0 && (
        <>
          <ProfileDisclosure
            title="Staršie odpovede"
            open={legacyAnswersOpen}
            onPress={() => {
              haptic("tick");
              setLegacyAnswersOpen(!legacyAnswersOpen);
            }}
          />
          {legacyAnswersOpen &&
            legacyPrompts.map(({ id, question }) => (
              <View key={id} style={{ gap: 5 }}>
                <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>{question}</Text>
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
        </>
      )}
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
        Videá sa sprístupnia po vzájomnom súhlase. Hviezdičkou nastavíš profilový videomoment.
      </Text>
      {!!mediaError && (
        <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
          {mediaError}
        </Text>
      )}
      {mediaBusy && <ActivityIndicator color={palette.accent} />}
      <StoryMomentsCard
        slots={all.map((slot) => ({ slot, url: videos[slot] || "" }))}
        name={profile.name}
        age={profile.age}
        prompt={visibleProfileReflection(featuredProfileAnswer(draft))}
        busy={mediaBusy}
        onRecord={(slot) => {
          haptic("tap");
          setRecorderSlot(slot);
        }}
        onUpload={(slot) => void pickClip(slot)}
        onRemove={removeClip}
        onSetLead={setLeadMoment}
      />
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
          paddingTop: insets.top + 12,
          paddingBottom: 120 + insets.bottom,
          paddingHorizontal: 18,
          gap: 14,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <AntidoteLogo size={24} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text
            accessibilityRole="header"
            style={{
              color: palette.foreground,
              fontSize: 34,
              fontFamily: typography.title,
              letterSpacing: -1,
              flexShrink: 1,
            }}
          >
            Profil
          </Text>
          <Text
            style={{
              color: profile.status === "FROZEN" ? palette.mutedForeground : palette.sage,
              backgroundColor: palette.muted,
              borderRadius: Radius.pill,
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
                action: () => {
                  haptic("tick");
                  toggleTheme();
                },
              },
              {
                label: "Nastavenia",
                icon: Settings,
                action: () => {
                  haptic("tap");
                  router.push("/settings");
                },
              },
              { label: "Upraviť profil", icon: Pencil, action: () => openEditor("edit") },
            ] as const
          ).map(({ label, icon: Icon, action }) => (
            <MotionPressable
              key={label}
              accessibilityRole="button"
              accessibilityLabel={label}
              onPress={action}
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
                borderRadius: Radius.pill,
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
            <ProfileName
              name={profile.age > 0 ? `${profile.name}, ${profile.age}` : profile.name}
              verified={verification.data?.state === "verified"}
            />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 2,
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
                  borderRadius: Radius.pill,
                  paddingHorizontal: 11,
                  paddingVertical: 6,
                }}
              >
                <Film size={13} color={momentsExpanded ? palette.background : palette.accentInk} />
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

        <ProfileAction
          label="Ako ma vidia ostatní?"
          onPress={() => openEditor("preview")}
          style={{
            backgroundColor: palette.surface,
            borderWidth: 1,
            borderColor: palette.border,
            minHeight: 48,
          }}
        >
          <Eye size={18} color={palette.accentInk} strokeWidth={1.9} />
        </ProfileAction>

        {momentsExpanded && (
          <Animated.View
            entering={
              reduceMotion ? undefined : FadeInDown.duration(180).reduceMotion(ReduceMotion.System)
            }
            exiting={
              reduceMotion ? undefined : FadeOutUp.duration(140).reduceMotion(ReduceMotion.System)
            }
            layout={
              reduceMotion
                ? undefined
                : LinearTransition.springify()
                    .damping(26)
                    .stiffness(300)
                    .reduceMotion(ReduceMotion.System)
            }
          >
            {renderMomentsPanel(() => {
              haptic("tap");
              setMomentsExpanded(false);
            })}
          </Animated.View>
        )}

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
                  haptic("tick");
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
                    color: selected ? palette.accentInk : palette.mutedForeground,
                    fontSize: 15,
                    fontFamily: selected ? typography.strong : typography.emphasis,
                  }}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
          <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: -1, height: 3 }}>
            <Animated.View
              style={[
                {
                  width: "50%",
                  height: 3,
                  borderRadius: Radius.pill,
                  backgroundColor: palette.accentInk,
                },
                tabIndicatorStyle,
              ]}
            />
          </View>
        </View>

        {sheet !== "editor" && (saveStatus === "error" || saveStatus === "waiting") && saveFeedback}

        {activeTab === "overview" ? (
          <View style={{ gap: 14 }}>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <MotionPressable
                accessibilityRole="button"
                accessibilityLabel="Hlasová vizitka"
                onPress={() => openSheet("voice")}
                style={{
                  ...mediaTile,
                  backgroundColor: palette.surface,
                  borderWidth: 1,
                  borderColor: palette.border,
                }}
              >
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 11,
                    backgroundColor: palette.muted,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Mic size={18} color={palette.accentInk} strokeWidth={1.9} />
                </View>
                <View style={{ gap: 2 }}>
                  <Text numberOfLines={2} style={mediaLabel}>
                    Hlasová vizitka
                  </Text>
                  <Text numberOfLines={1} style={{ ...mediaTitle, fontVariant: ["tabular-nums"] }}>
                    {introExists
                      ? profile.voiceIntroDuration
                        ? formatMediaTime(profile.voiceIntroDuration)
                        : "Zmeniť"
                      : "Nahrať"}
                  </Text>
                </View>
              </MotionPressable>
              <MotionPressable
                accessibilityRole="button"
                accessibilityLabel={activeWeeklyNote ? "Upraviť týždennú stopu" : "Pridať týždennú stopu"}
                onPress={() => openEditor("edit", "questions")}
                style={{
                  ...mediaTile,
                  backgroundColor: palette.surface,
                  borderWidth: 1,
                  borderColor: palette.border,
                }}
              >
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 11,
                    backgroundColor: palette.muted,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Clock size={18} color={palette.accentInk} strokeWidth={1.9} />
                </View>
                <View style={{ gap: 2 }}>
                  <Text numberOfLines={2} style={mediaLabel}>
                    Týždenná stopa
                  </Text>
                  <Text numberOfLines={2} style={mediaTitle}>
                    {activeWeeklyNote
                      ? activeWeeklyNote.text
                      : weeklyNote?.expired
                        ? "Vypršala"
                        : "Pridať"}
                  </Text>
                  {activeWeeklyNote && (
                    <Text
                      numberOfLines={1}
                      style={{
                        ...mediaLabel,
                        fontSize: 11,
                        lineHeight: 14,
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {weeklyNoteExpiryLabel(activeWeeklyNote.daysLeft)}
                    </Text>
                  )}
                </View>
              </MotionPressable>
              <MotionPressable
                accessibilityRole="button"
                accessibilityLabel="Spotify obľúbená skladba"
                onPress={() => openSheet("music")}
                style={{
                  ...mediaTile,
                  backgroundColor: palette.surface,
                  borderWidth: 1,
                  borderColor: palette.border,
                }}
              >
                {profile.favoriteSong?.artworkUrl ? (
                  <Image
                    source={{ uri: profile.favoriteSong.artworkUrl }}
                    style={{ width: 36, height: 36, borderRadius: Radius.sm }}
                    contentFit="cover"
                  />
                ) : (
                  <View
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 11,
                      backgroundColor: palette.muted,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Music size={18} color={palette.accentInk} strokeWidth={1.9} />
                  </View>
                )}
                <View style={{ gap: 2 }}>
                  <Text numberOfLines={1} style={mediaLabel}>
                    Spotify
                  </Text>
                  <Text numberOfLines={2} style={mediaTitle}>
                    {profile.favoriteSong?.title ?? "Vybrať"}
                  </Text>
                  {profile.favoriteSong && (
                    <Text
                      numberOfLines={1}
                      style={{ ...mediaLabel, fontSize: 11, lineHeight: 14 }}
                    >
                      {profile.favoriteSong.artist}
                    </Text>
                  )}
                </View>
              </MotionPressable>
            </View>

            <View style={openSection}>
              <Text
                accessibilityRole="header"
                style={sectionHeading}
              >
                Tvoje výsledky
              </Text>
              <View
                style={{
                  gap: 12,
                }}
              >
                {[
                  ["Štýl vzťahovej väzby", attachment],
                  ["Štýl uvažovania", cognitiveDepthLabel(cognitiveDepth)],
                  ["Hlavná priorita", priority ?? "Nenastavená"],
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
                    <Text style={{ color: palette.mutedForeground, fontSize: 14, flexShrink: 1 }}>
                      {label}
                    </Text>
                    <Text
                      style={{
                        color: palette.foreground,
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
                  borderTopWidth: 1,
                  borderTopColor: palette.border,
                  paddingTop: 10,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Text
                  style={{
                    color: palette.foreground,
                    fontSize: 14,
                    fontFamily: typography.emphasis,
                  }}
                >
                  Podrobnosti osobnosti
                </Text>
                <ChevronRight size={17} color={palette.mutedForeground} />
              </MotionPressable>
            </View>

            {((!activeWeeklyNote && lead) || rest.length > 0) && (
              <View style={openSection}>
                {!activeWeeklyNote && lead && (
                  <View
                    style={{
                      padding: 12,
                      borderRadius: Radius.md,
                      backgroundColor: palette.muted,
                      gap: 5,
                    }}
                  >
                    <Text style={mutedText}>{lead.question}</Text>
                    <Text style={{ color: palette.foreground, fontSize: 15, lineHeight: 22 }}>
                      „{draft.answers[lead.id]}“
                    </Text>
                  </View>
                )}
                {!!rest.length && (
                  <ProfileDisclosure
                    title={`Predchádzajúce odpovede (${rest.length})`}
                    open={otherAnswersOpen}
                    onPress={() => {
                      haptic("tap");
                      setOtherAnswersOpen(!otherAnswersOpen);
                    }}
                  />
                )}
                {otherAnswersOpen &&
                  rest.map(({ id, question }) => (
                    <View key={id} style={{ gap: 3 }}>
                      <Text style={mutedText}>{question}</Text>
                      <Text style={{ color: palette.foreground }}>{draft.answers[id]}</Text>
                    </View>
                  ))}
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
                  width: 38,
                  height: 38,
                  borderRadius: 12,
                  backgroundColor: palette.muted,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Lock size={18} color={palette.accentInk} strokeWidth={1.9} />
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
          title={editorMode === "preview" ? "Ako ma vidia ostatní?" : "Tvoj profil"}
          fullHeight
          scrollKey={editorMode}
          stickyHeader={modeButtons(["Upraviť", "Náhľad"], editorMode === "preview" ? 1 : 0, (index) => {
            const next = index === 1 ? "preview" : "edit";
            if (next === editorMode) return;
            haptic("tick");
            if (next === "preview") void flush();
            setEditorMode(next);
          })}
          visible={sheetVisible}
          onClosed={clearSheet}
          onClose={() => {
            void flush();
            dismissSheet();
          }}
          closeDisabled={mediaBusy}
        >
          {saveFeedback}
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
            <ProfileVisibilityPreview
              ownerId={ownerId}
              profile={profile}
              answer={featuredProfileAnswer(draft)}
              prompt={draft.featuredPrompt}
              videos={filled.map((slot) => videos[slot])}
              voiceIntroUrl={resolvedVoiceIntroUrl}
              voiceIntroLoading={voiceFallbackQuery.isLoading}
            />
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
              <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>{value}</Text>
            </View>
          ))}
          <ProfileAction label="Zavrieť" onPress={dismissSheet} />
        </ProfileSheet>
      )}
    </View>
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
  const player = useVideoPlayer(toCachedVideoSource(url), (clip) => {
    clip.bufferOptions = SNIPPET_BUFFER;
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
