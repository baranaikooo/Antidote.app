import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { useNetworkState } from "expo-network";
import { useRouter } from "expo-router";
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Eye,
  Film,
  Mic,
  Moon,
  Music,
  Pencil,
  Plus,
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
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  FEATURED_SONGS,
  PRIORITY_CATEGORIES,
  PROFILE_PROMPTS,
  REFLECTION_MAX_LENGTH,
  computeMatchCompatibility,
  featuredProfileAnswer,
  orderProfileVideoSlots,
  readProfileCustomization,
  type FavoriteSong,
  type MusicSearchResult,
  type ProfileCustomization,
  type ProfilePrompt,
} from "@antidote/shared";
import { AntidoteLogo } from "@/components/antidote-logo";
import {
  DiditSandboxVerification,
  ProfileLivenessVerification,
} from "@/components/didit-verification";
import {
  MatchCardIdentity,
  ProfileCardDetails,
  ProfileDisclosure,
  ProfileSong,
  VoiceIntroPlayer,
} from "@/components/profile-card-details";
import { ProfileAction, ProfileSheet } from "@/components/profile-sheet";
import {
  ProfileClip,
  ProfileVideoGrid,
  ProfileVisibilityPreview,
} from "@/components/profile-visibility-preview";
import { VideoRecorderModal } from "@/components/video-recorder-modal";
import { VoiceIntroDrawer } from "@/components/voice-intro-drawer";
import { useAuth, type AuthUserProfile } from "@/lib/auth-context";
import { saveFavoriteSong, searchFavoriteSongs } from "@/lib/favorite-song";
import { useHaptic } from "@/lib/haptics";
import {
  removeProfileVoiceIntro,
  saveProfileCustomization,
  saveProfileVoiceIntroFile,
  supabase,
  uploadSnippetVideoFile,
} from "@/lib/supabase";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";

type Sheet = "editor" | "voice" | "music" | "personality";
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
const GALLERY_VIDEO_LIMIT = 30 * 1024 * 1024;
const MAX_MOMENT_MS = 3200;

export function ProfileScreen() {
  const { user, profile } = useAuth();
  if (!user || !profile) return null;
  return <ProfileContent key={user.id} ownerId={user.id} profile={profile} />;
}

function ProfileContent({ ownerId, profile }: { ownerId: string; profile: AuthUserProfile }) {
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

  const [sheet, setSheet] = useState<Sheet | null>(null);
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
  const answered = PROFILE_PROMPTS.filter(({ id }) => draft.answers[id]?.trim());
  const lead = answered.find(({ id }) => id === draft.featuredPrompt) ?? answered[0];
  const rest = answered.filter(({ id }) => id !== lead?.id);
  const introExists = Boolean(profile.voiceIntroPath || profile.voiceIntroUrl);
  const attachment = ATTACHMENT_LABELS[profile.attachmentStyle ?? "Secure"] ?? "Bezpečný";
  const cognitiveDepth = Math.round((profile.cognitiveDepth ?? 0.55) * 100);
  const priority = PRIORITY_CATEGORIES.find(({ id }) => id === profile.topPriority)?.label;
  const panel = {
    backgroundColor: palette.surface,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    borderWidth: 1,
    borderColor: palette.border,
    padding: 14,
    gap: 10,
  };
  const accentPanel = {
    ...panel,
    backgroundColor: palette.glassBgStrong,
    borderColor: palette.glassBorder,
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
  }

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
    const uploaded = await uploadSnippetVideoFile(ownerId, slot + 1, uri);
    const { url } = uploaded;
    if (!url) throw new Error(uploaded.error ?? "Video sa nepodarilo pridať do profilu.");
    const { error } = await supabase
      .from("media_snippets")
      .upsert(
        { user_id: ownerId, slot_index: slot + 1, video_url: url },
        { onConflict: "user_id,slot_index" },
      );
    if (error) throw error;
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
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["videos"],
        videoExportPreset: ImagePicker.VideoExportPreset.H264_640x480,
        shouldDownloadFromNetwork: true,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset?.duration || asset.duration > MAX_MOMENT_MS) {
        throw new Error("Vyber video s dĺžkou najviac 3 sekundy.");
      }
      if (
        (asset.fileSize ??
          (Platform.OS === "web" ? asset.file?.size : new File(asset.uri).size) ??
          0) > GALLERY_VIDEO_LIMIT
      ) {
        throw new Error("Súbor je príliš veľký. Maximálny limit je 30 MB.");
      }
      await saveClip(slot, asset.uri);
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
              const { error } = await supabase
                .from("media_snippets")
                .delete()
                .eq("user_id", ownerId)
                .eq("slot_index", slot + 1);
              if (error) throw error;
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
  const moments = (
    <View style={panel}>
      <Text accessibilityRole="header" style={sectionHeading}>
        Videomomenty
      </Text>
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
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 12,
          paddingBottom: 96 + insets.bottom,
          paddingHorizontal: 18,
          gap: 12,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <AntidoteLogo size={24} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text
            accessibilityRole="header"
            style={{
              color: palette.foreground,
              fontSize: 30,
              fontFamily: typography.title,
              flexShrink: 1,
            }}
          >
            Môj profil
          </Text>
          <Text
            style={{
              color: palette.sage,
              backgroundColor: palette.muted,
              borderRadius: 999,
              overflow: "hidden",
              paddingVertical: 5,
              paddingHorizontal: 8,
              fontWeight: "700",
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
            ] as const
          ).map(({ label, icon: Icon, action }) => (
            <Pressable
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
                borderWidth: 1,
                borderColor: palette.glassBorder,
                backgroundColor: palette.glassBgStrong,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon size={19} color={palette.foreground} />
            </Pressable>
          ))}
        </View>

        <View style={accentPanel}>
          <MatchCardIdentity
            name={profile.name}
            age={profile.age}
            city={profile.city}
            seed={ownerId}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {[
              priority && `Priorita: ${priority}`,
              introExists ? "Hlasovka nahratá" : "Hlasovka chýba",
              `Videá ${filled.length}/4`,
            ]
              .filter(Boolean)
              .map((label) => (
                <Text
                  key={label}
                  style={{
                    color: palette.accentInk,
                    backgroundColor: palette.resonanceGlow,
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 999,
                    overflow: "hidden",
                    fontSize: 12,
                    fontWeight: "700",
                  }}
                >
                  {label}
                </Text>
              ))}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <ProfileAction label="Upraviť profil" primary onPress={() => openEditor("edit")}>
              <Pencil size={16} color={palette.accentForeground} />
            </ProfileAction>
            <ProfileAction label="Náhľad" onPress={() => openEditor("preview")}>
              <Eye size={16} color={palette.foreground} />
            </ProfileAction>
          </View>
        </View>

        <ProfileLivenessVerification key={`live:${ownerId}`} userId={ownerId} />
        <DiditSandboxVerification key={`sandbox:${ownerId}`} userId={ownerId} />

        <View style={panel}>
          {sectionTitle(
            "Hlasová vizitka",
            introExists ? "Zmeniť" : "Nahrať (10 s)",
            () => openSheet("voice"),
            <Mic size={16} color={palette.foreground} />,
          )}
          {profile.voiceIntroUrl ? (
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
          ) : (
            <Text style={mutedText}>
              Nahraj krátky 10-sekundový pozdrav, ktorý si ostatní vypočujú priamo na tvojej karte v
              Spojeniach.
            </Text>
          )}
        </View>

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

        <View style={panel}>
          {sectionTitle(
            "Videomomenty",
            "Upraviť",
            () => openEditor("edit", "moments"),
            <Pencil size={16} color={palette.foreground} />,
          )}
          <View style={{ flexDirection: "row", gap: 6 }}>
            {all.map((slot, index) => (
              <View
                key={slot}
                accessibilityLabel={
                  videos[slot] ? `Video ${slot + 1}, poradie ${index + 1}` : "Voľné miesto"
                }
                style={{
                  flex: 1,
                  minHeight: 46,
                  justifyContent: "center",
                  alignItems: "center",
                  flexDirection: "row",
                  gap: 5,
                  borderRadius: 12,
                  backgroundColor: palette.muted,
                }}
              >
                {videos[slot] ? (
                  <>
                    <Film size={18} color={palette.accentInk} />
                    <Text style={{ color: palette.foreground }}>{index + 1}</Text>
                  </>
                ) : (
                  <Plus size={18} color={palette.mutedForeground} />
                )}
              </View>
            ))}
          </View>
          <Text style={mutedText}>{filled.length} zo 4 videomomentov · Po vzájomnom súhlase</Text>
        </View>
        <ProfileVisibilityPreview user={profile} />
        {sheet !== "editor" && (saveStatus === "error" || saveStatus === "waiting") && saveFeedback}

        <View style={panel}>
          {profile.favoriteSong ? (
            <>
              {sectionTitle("Spotify · Obľúbená skladba", "Zmeniť", () => openSheet("music"))}
              <ProfileSong
                key={profile.favoriteSong.spotifyUrl}
                song={profile.favoriteSong}
                beforePlay={() => pause.current.voice?.()}
                registerPause={(fn) => {
                  pause.current.song = fn;
                }}
              />
            </>
          ) : (
            <>
              <Text accessibilityRole="header" style={sectionHeading}>
                Spotify · Obľúbená skladba
              </Text>
              <Text style={{ color: palette.foreground, fontWeight: "700" }}>
                Pridaj svoju hymnu zo Spotify
              </Text>
              <Text style={mutedText}>Vyhľadaj skladbu alebo vlož odkaz zo Spotify.</Text>
              <ProfileAction label="Vybrať skladbu" onPress={() => openSheet("music")}>
                <Music size={16} color={palette.foreground} />
              </ProfileAction>
            </>
          )}
        </View>

        <View style={panel}>
          {sectionTitle("Osobnosť", "Podrobnosti", () => openSheet("personality"))}
          <Text style={{ color: palette.foreground, fontWeight: "700" }}>{attachment}</Text>
          <Text style={mutedText}>Hĺbka {cognitiveDepth} %</Text>
        </View>
      </ScrollView>

      {sheet === "editor" && recorderSlot === null && (
        <ProfileSheet
          title="Tvoj profil"
          onClose={() => {
            void flush();
            setSheet(null);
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
                {moments}
                {questions}
              </>
            ) : (
              <>
                {questions}
                {moments}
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
          onClose={() => setSheet(null)}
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
          onClose={() => setSheet(null)}
          onSave={async (song) => {
            const favoriteSong = await saveFavoriteSong(ownerId, song);
            updateOwnProfile((current) => ({ ...current, favoriteSong }));
            haptic("success");
          }}
        />
      )}
      {sheet === "personality" && (
        <ProfileSheet title="Osobnosť" onClose={() => setSheet(null)}>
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
          <ProfileAction label="Zavrieť" onPress={() => setSheet(null)} />
        </ProfileSheet>
      )}
    </View>
  );
}

function MusicSheet({
  current,
  onClose,
  onSave,
}: {
  current?: FavoriteSong | null;
  onClose: () => void;
  onSave: (song: FavoriteSong | null) => Promise<void>;
}) {
  const { palette } = useAppTheme();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MusicSearchResult[]>(FEATURED_SONGS);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pause = useRef<(() => void) | null>(null);

  async function search() {
    if (query.trim().length < 2 || searching) return;
    setSearching(true);
    setError("");
    try {
      setResults(await searchFavoriteSongs(query.trim()));
    } catch {
      setError("Skladby sa nepodarilo načítať. Skús to znova.");
    } finally {
      setSearching(false);
    }
  }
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

  return (
    <ProfileSheet title="Obľúbená skladba" onClose={onClose} closeDisabled={busy}>
      <Text style={{ color: palette.mutedForeground }}>
        Vyhľadaj skladbu alebo vlož odkaz zo Spotify.
      </Text>
      <TextInput
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={() => void search()}
        returnKeyType="search"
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
      <ProfileAction
        label={searching ? "Hľadám…" : "Hľadať"}
        disabled={searching || query.trim().length < 2 || busy}
        onPress={() => void search()}
      />
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
          {error}
        </Text>
      )}
      {!searching && results.length === 0 && (
        <Text style={{ color: palette.mutedForeground }}>Nenašli sa žiadne skladby.</Text>
      )}
      {results.map((song) => (
        <View key={song.id} style={{ gap: 5 }}>
          <ProfileSong
            song={song}
            beforePlay={() => pause.current?.()}
            registerPause={(fn) => {
              pause.current = fn;
            }}
          />
          <View style={{ alignItems: "flex-end" }}>
            <ProfileAction label="Vybrať" disabled={busy} onPress={() => void save(song)} />
          </View>
        </View>
      ))}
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
