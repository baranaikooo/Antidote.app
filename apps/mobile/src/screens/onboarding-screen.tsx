import { useEvent } from "expo";
import { useRouter } from "expo-router";
import { Check, ChevronDown, Mic, Music, Pause, Play } from "lucide-react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useVideoPlayer, VideoView } from "expo-video";
import Animated, { FadeInUp, ReduceMotion, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  PRIORITY_CATEGORIES,
  REFLECTION_MAX_LENGTH,
  REFLECTION_QUESTION,
  ARCHETYPES,
  orbSeedFor,
  priorityDistributionFromPercentages,
  readSituationScores,
  scaleSituationWeight,
  type FavoriteSong,
  type OrbSeed,
  type Gender,
  type Orientation,
  type UserProfile,
} from "@antidote/shared";
import { MotionPressable } from "@/components/motion-pressable";
import { MusicSheet } from "@/components/music-sheet";
import { NebulaOrb } from "@/components/nebula-orb";
import { PressureTest } from "@/components/pressure-test";
import { PriorityBankroll, priorityDraftKey } from "@/components/priority-bankroll";
import { ProfileSong, VoiceIntroPlayer } from "@/components/profile-card-details";
import { VideoRecorderModal } from "@/components/video-recorder-modal";
import { VoiceIntroDrawer } from "@/components/voice-intro-drawer";
import { useAuth } from "@/lib/auth-context";
import { saveFavoriteSong } from "@/lib/favorite-song";
import { useHaptic } from "@/lib/haptics";
import {
  kv,
  saveSnippetDraftFile,
  removeSnippetDraftFile,
  clearSnippetDraftFiles,
  getSnippetDraftUri,
} from "@/lib/storage";
import { useDetectedLocation } from "@/lib/startup-permissions";
import { pickSnippetVideo } from "@/lib/snippet-video";
import {
  deleteSnippetVideo,
  removeProfileVoiceIntro,
  saveProfileVoiceIntroFile,
  saveSnippetVideo,
  saveUserProfile,
} from "@/lib/supabase";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";

type OnboardingStage =
  | "profile"
  | "snippets"
  | "media"
  | "briefing"
  | "situations"
  | "priorities"
  | "pressure"
  | "reflection";
type Target = "male" | "female" | "all";
type Draft = {
  stage: OnboardingStage;
  profileStep: number;
  name: string;
  birthDate: string;
  gender: Gender | "";
  target: Target | "";
  weights: number[];
  priorities?: Record<string, number>;
  attachmentStyle?: string;
  avgResponseTime?: number;
  hesitated?: boolean;
  pressureScenarioId?: string;
  reflection: string;
};
const SLOTS = [0, 1, 2, 3];
const STAGES: OnboardingStage[] = [
  "profile",
  "snippets",
  "media",
  "briefing",
  "situations",
  "priorities",
  "pressure",
  "reflection",
];

const MIRROR_PROMPTS = [
  {
    text: "Dobré ticho medzi dvoma ľuďmi znamená, že...",
    options: [
      { text: "nikto z nás práve nemusí nič dokazovať ani zachraňovať konverzáciu.", weight: 1.0 },
      { text: "obaja sme unavení, ale je nám spolu príjemne v jednej miestnosti.", weight: 0.7 },
      {
        text: "radšej sa hneď opýtam, nad čím druhý premýšľa, nech nevznikne neistota.",
        weight: 0.4,
      },
    ],
  },
  {
    text: "Keď sa s niekým blízkym nezhodnem v dôležitej veci...",
    options: [
      { text: "najprv chcem pochopiť, ako k tomu dospel, aj keď s ním nesúhlasím.", weight: 1.0 },
      { text: "potrebujem chvíľu odstup, aby som nepovedal niečo z prvej emócie.", weight: 0.75 },
      {
        text: "radšej to rýchlo uzavriem kompromisom, nech medzi nami nezostane dusno.",
        weight: 0.4,
      },
    ],
  },
  {
    text: "Sloboda vo vzťahu pre mňa vyzerá tak, že...",
    options: [
      { text: "môžem sa meniť bez strachu, že ma druhý prestane spoznávať.", weight: 1.0 },
      {
        text: "máme každý aj vlastný svet, ku ktorému sa netreba neustále pýtať na povolenie.",
        weight: 0.75,
      },
      {
        text: "nič si zbytočne neplánujeme dopredu a nechávame veciam voľný priebeh.",
        weight: 0.4,
      },
    ],
  },
];

function computeAge(
  yearStr: string,
  monthStr: string,
  dayStr: string,
): {
  birthDate: string;
  age: number | null;
} {
  const y = Number(yearStr);
  const m = Number(monthStr);
  const d = Number(dayStr);
  if (!y || !m || !d || yearStr.length !== 4 || m < 1 || m > 12 || d < 1 || d > 31) {
    return { birthDate: "", age: null };
  }
  const birth = new Date(y, m - 1, d);
  if (birth.getFullYear() !== y || birth.getMonth() !== m - 1 || birth.getDate() !== d) {
    return { birthDate: "", age: null };
  }
  const today = new Date();
  let age = today.getFullYear() - y;
  const monthDiff = today.getMonth() - (m - 1);
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < d)) age--;
  const iso = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return { birthDate: iso, age };
}

function readDraft(key: string, initial: Draft): Draft {
  try {
    const raw = kv.get(key);
    const parsed: Draft | null = raw ? JSON.parse(raw) : null;
    return parsed && STAGES.includes(parsed.stage) ? { ...initial, ...parsed } : initial;
  } catch {
    return initial;
  }
}

export function OnboardingScreen({ userId }: { userId: string }) {
  const { palette } = useAppTheme();
  const { user, profile, setProfile, refreshProfile } = useAuth();
  const position = useDetectedLocation();
  const router = useRouter();
  const haptic = useHaptic();
  const insets = useSafeAreaInsets();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const draftKey = `antidote:onboarding:${userId}`;
  const [draft, setDraft] = useState(() =>
    readDraft(draftKey, {
      stage: profile ? (profile.videoUrls?.some(Boolean) ? "briefing" : "snippets") : "profile",
      profileStep: 1,
      name:
        profile?.name ??
        String(user?.user_metadata?.full_name ?? user?.user_metadata?.name ?? "")
          .trim()
          .split(/\s+/)[0],
      birthDate: profile?.birthDate ?? "",
      gender: profile?.gender ?? "",
      target: "",
      weights: [],
      reflection: profile?.sharedReflection ?? "",
    }),
  );
  const [remoteClips, setRemoteClips] = useState<(string | null)[]>(() =>
    SLOTS.map((slot) => profile?.videoUrls?.[slot] || null),
  );
  const [localClips, setLocalClips] = useState(() =>
    SLOTS.map((slot) => getSnippetDraftUri(userId, slot)),
  );
  const [pendingDeletes, setPendingDeletes] = useState<number[]>([]);
  const [clipRevisions, setClipRevisions] = useState<number[]>([0, 0, 0, 0]);
  const [recorderSlot, setRecorderSlot] = useState<number | null>(null);
  const [mediaSheet, setMediaSheet] = useState<"voice" | "music" | null>(null);
  const [mediaSheetVisible, setMediaSheetVisible] = useState(false);
  const [voiceIntro, setVoiceIntro] = useState<{
    path: string | null;
    url: string | null;
    duration: number | null;
  }>(() => ({
    path: profile?.voiceIntroPath ?? null,
    url: profile?.voiceIntroUrl ?? null,
    duration: profile?.voiceIntroDuration ?? null,
  }));
  const [favoriteSong, setFavoriteSong] = useState<FavoriteSong | null>(
    () => profile?.favoriteSong ?? null,
  );
  const mediaPause = useRef<{ voice?: () => void; song?: () => void }>({});
  const [optionalOpen, setOptionalOpen] = useState(false);
  const [mirrorChoice, setMirrorChoice] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [completed, setCompleted] = useState<{
    seed: OrbSeed;
    profile: UserProfile & { birthDate?: string };
  } | null>(null);
  const submitting = useRef(false);
  const leaving = useRef(false);
  const savedClips = useRef(new Map<number, string | null>());

  const { stage, profileStep, name, gender, target, weights, priorities, reflection } = draft;
  const [year = "", month = "", day = ""] = draft.birthDate.split("-");
  const { birthDate, age } = computeAge(year, month, day);
  const mirrorIdx = Math.min(weights.length, MIRROR_PROMPTS.length - 1);
  const prompt = MIRROR_PROMPTS[mirrorIdx];
  const clips = SLOTS.map(
    (slot) => localClips[slot] ?? (pendingDeletes.includes(slot) ? null : remoteClips[slot]),
  );
  const firstSlot = Math.max(0, clips.findIndex(Boolean));
  const hasClip = clips.some(Boolean);

  useEffect(() => {
    if (!completed) kv.set(draftKey, JSON.stringify(draft));
  }, [completed, draft, draftKey]);

  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [stage, profileStep, mirrorIdx, completed]);

  const update = useCallback((partial: Partial<Draft>) => {
    setErrorMsg("");
    setDraft((previous) => ({ ...previous, ...partial }));
  }, []);

  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      if (saving || completed) return true;
      if (stage === "profile" && profileStep > 1) update({ profileStep: profileStep - 1 });
      else if (stage === "snippets") update({ stage: "profile", profileStep: 4 });
      else if (stage === "media") {
        mediaPause.current.voice?.();
        mediaPause.current.song?.();
        update({ stage: "snippets" });
      } else if (stage === "briefing") update({ stage: "media" });
      else if (
        stage === "situations" ||
        stage === "priorities" ||
        stage === "pressure" ||
        stage === "reflection"
      ) {
        update({
          stage: "briefing",
          weights: [],
          attachmentStyle: undefined,
          avgResponseTime: undefined,
          hesitated: undefined,
          pressureScenarioId: undefined,
        });
      } else return false;
      return true;
    });
    return () => listener.remove();
  }, [completed, profileStep, saving, stage, update]);

  function warn(message: string) {
    haptic("warning");
    setErrorMsg(message);
  }

  const orientation: Orientation = target
    ? target === "all" || gender === "other"
      ? "bi"
      : gender === target
        ? "homo"
        : "hetero"
    : (profile?.orientation ?? "bi");
  const baseProfile: UserProfile & { birthDate?: string } = {
    ...profile,
    id: userId,
    name: name.trim(),
    birthDate: birthDate || profile?.birthDate,
    age: age ?? profile?.age ?? 18,
    gender: gender || profile?.gender || "other",
    orientation,
    city: position?.city ?? profile?.city ?? "Bratislava",
    coords: position?.coords ?? profile?.coords,
    radiusKm: profile?.radiusKm ?? 250,
    favoriteSong,
    voiceIntroPath: voiceIntro.path,
    voiceIntroUrl: voiceIntro.url,
    voiceIntroDuration: voiceIntro.duration,
  };

  function openMediaSheet(next: "voice" | "music") {
    mediaPause.current.voice?.();
    mediaPause.current.song?.();
    mediaPause.current = {};
    haptic("tap");
    setMediaSheet(next);
    setMediaSheetVisible(true);
  }
  const dismissMediaSheet = () => setMediaSheetVisible(false);
  const clearMediaSheet = () => setMediaSheet(null);

  async function submit(action: () => Promise<void>, fallback: string) {
    if (submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setErrorMsg("");
    try {
      await action();
    } catch (issue) {
      console.warn("Onboarding save failed", issue);
      warn(fallback);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  function handleProfileNext() {
    if (profileStep === 1 && name.trim().length < 2)
      return warn("Meno alebo prezývka musí mať aspoň 2 znaky.");
    if (profileStep === 2 && age === null) return warn("Zadaj dátum narodenia.");
    if (profileStep === 3 && (age === null || age < 18 || age > 99))
      return warn("Skontroluj dátum narodenia. Zadaný vek musí byť od 18 do 99 rokov.");
    haptic("tap");
    if (profileStep < 4) {
      update({ profileStep: profileStep + 1 });
      return;
    }
    if (!gender || !target) return warn("Vyber, ako sa chceš uvádzať a koho hľadáš.");
    void submit(async () => {
      await saveUserProfile(userId, { ...baseProfile, topPriority: "", status: "ACTIVE" });
      setProfile((previous) => ({
        ...baseProfile,
        coords: baseProfile.coords ?? previous?.coords,
        city: position?.city ?? previous?.city ?? baseProfile.city,
        topPriority: "",
      }));
      update({ stage: "snippets" });
      haptic("success");
    }, "Profil sa nepodarilo uložiť. Skús to znova.");
  }

  function saveClip(slot: number, uri: string) {
    const saved = saveSnippetDraftFile(userId, slot, uri);
    savedClips.current.delete(slot);
    setLocalClips((previous) => previous.map((clip, index) => (index === slot ? saved : clip)));
    setClipRevisions((previous) => previous.map((rev, index) => (index === slot ? rev + 1 : rev)));
    setPendingDeletes((previous) => previous.filter((index) => index !== slot));
    setErrorMsg("");
  }

  async function chooseGallery(slot: number) {
    try {
      const uri = await pickSnippetVideo();
      if (!uri || submitting.current) return;
      saveClip(slot, uri);
      haptic("success");
    } catch (error) {
      warn(error instanceof Error ? error.message : "Video sa nepodarilo načítať. Skús to znova.");
    }
  }

  function removeClip(slot: number) {
    try {
      removeSnippetDraftFile(userId, slot);
      savedClips.current.delete(slot);
      setLocalClips((previous) => previous.map((clip, index) => (index === slot ? null : clip)));
      setClipRevisions((previous) => previous.map((rev, index) => (index === slot ? rev + 1 : rev)));
      setPendingDeletes((previous) => [...new Set([...previous, slot])]);
      haptic("warning");
    } catch {
      warn("Video sa nepodarilo odstrániť. Skús to znova.");
    }
  }

  function saveSnippets() {
    if (!hasClip) return;
    void submit(async () => {
      // Upload one clip at a time because Storage needs the file bytes in memory.
      for (const slot of SLOTS) {
        if (savedClips.current.has(slot)) continue;
        const local = localClips[slot];
        if (local) {
          savedClips.current.set(slot, await saveSnippetVideo(userId, slot + 1, local));
        } else if (pendingDeletes.includes(slot)) {
          await deleteSnippetVideo(userId, slot + 1);
          savedClips.current.set(slot, null);
        }
      }
      setRemoteClips(
        SLOTS.map((slot) =>
          savedClips.current.has(slot) ? (savedClips.current.get(slot) ?? null) : remoteClips[slot],
        ),
      );
      savedClips.current.clear();
      setPendingDeletes([]);
      try {
        clearSnippetDraftFiles(userId);
      } catch {
        /* Saved copies remain available. */
      }
      setLocalClips(SLOTS.map(() => null));
      update({ stage: "media" });
      haptic("success");
    }, "Video sa nepodarilo uložiť. Skús to znova.");
  }

  function handleMirrorNext() {
    if (mirrorChoice === null) return;
    haptic("medium");
    const next = [...weights, prompt.options[mirrorChoice].weight];
    setMirrorChoice(null);
    update({
      weights: next,
      stage: next.length === MIRROR_PROMPTS.length ? "priorities" : "situations",
    });
  }

  function finishOnboarding(sharedReflection: string | null) {
    if (!priorities) return;
    void submit(async () => {
      const cognitiveDepth =
        weights.reduce((sum, weight) => sum + weight, 0) / MIRROR_PROMPTS.length || 0.5;
      const situationScores = readSituationScores(
        weights.map((weight, index) =>
          scaleSituationWeight(
            weight,
            MIRROR_PROMPTS[index].options.map((item) => item.weight),
          ),
        ),
      );
      const { rodina = 0, kariera = 0, stabilita = 0, kreativita = 0, sloboda = 0 } = priorities;
      const conscientiousness = Math.max(
        0.1,
        Math.min(0.99, (kariera + stabilita + (20 - sloboda / 5)) / 220),
      );
      const extraversion = Math.max(
        0.1,
        Math.min(
          0.9,
          (sloboda * 0.8 + rodina * 0.6 + kariera * 0.5 + kreativita * 0.4 + stabilita * 0.2) /
            100 || 0.5,
        ),
      );
      const topPriority = PRIORITY_CATEGORIES.reduce<string>(
        (best, { id }) => (priorities[id] > priorities[best] ? id : best),
        "rodina",
      );
      const payload = {
        ...baseProfile,
        cognitiveDepth,
        conscientiousness,
        extraversion,
        attachmentStyle: draft.attachmentStyle ?? profile?.attachmentStyle ?? "Secure",
        avgResponseTime: draft.avgResponseTime ?? profile?.avgResponseTime,
        hesitated: draft.hesitated ?? false,
        completedPressureScenarios: draft.pressureScenarioId
          ? [draft.pressureScenarioId]
          : profile?.completedPressureScenarios,
        topPriority,
        priorityDistribution: priorityDistributionFromPercentages(priorities),
        situationScores,
        sharedReflection,
        status: "ACTIVE" as const,
      };
      await saveUserProfile(userId, payload);
      kv.remove(priorityDraftKey(userId));
      kv.remove(draftKey);
      setCompleted({
        profile: { ...payload, videoUrls: remoteClips.map((clip) => clip ?? "") },
        seed: orbSeedFor({
          q1: topPriority === "sloboda" ? "A" : "B",
          q2: cognitiveDepth > 0.6 ? "A" : "B",
          q3: topPriority === "stabilita" ? "A" : "B",
          q4: topPriority === "rodina" ? "A" : "B",
          q5: cognitiveDepth > 0.8 ? "A" : "B",
          q6: conscientiousness > 0.6 ? "A" : "B",
        }),
      });
      haptic("success");
    }, "Zmenu sa nepodarilo uložiť. Skús to znova.");
  }

  const goToConnections = useCallback(() => {
    if (!completed || leaving.current) return;
    leaving.current = true;
    setProfile((previous) => ({
      ...completed.profile,
      coords: completed.profile.coords ?? previous?.coords,
      city: completed.profile.city || previous?.city || "Bratislava",
    }));
    router.replace("/(tabs)");
    void refreshProfile();
  }, [completed, refreshProfile, router, setProfile]);

  useEffect(() => {
    if (!completed) return;
    const timeout = setTimeout(goToConnections, 4200);
    return () => clearTimeout(timeout);
  }, [completed, goToConnections]);
  const reducedMotion = useReducedMotion();
  const fieldLabel = { color: palette.foreground, fontSize: 15, fontFamily: typography.emphasis };
  const inputStyle = {
    backgroundColor: palette.muted,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 54,
    color: palette.foreground,
    fontSize: 17,
  };
  const panelStyle = {
    borderRadius: 26,
    padding: 22,
    gap: 18,
    backgroundColor: palette.card,
    borderWidth: 1,
    borderColor: palette.inkBorder,
    boxShadow: "0 2px 0 #0001",
  };
  const profileTitle = [
    "Predstav sa",
    "Kedy máš narodeniny?",
    "Skontroluj si vek",
    "Koho chceš spoznať?",
  ];
  const profileCopy = [
    "Napíš svoje meno alebo prezývku, pod ktorou ťa v aplikácii uvidia ostatní.",
    "Potrebujeme vedieť tvoj dátum narodenia, aby sme ti mohli zobraziť ľudí v správnom veku.",
    "Podľa dátumu narodenia sme vypočítali tvoj vek. Sedí to?",
    "Zvoľ svoje pohlavie a vyber si, koho v aplikácii hľadáš.",
  ];

  const heading = (title: string, copy?: string) => (
    <View style={{ gap: 8 }}>
      <Text
        accessibilityRole="header"
        style={{
          color: palette.foreground,
          fontSize: 32,
          fontFamily: typography.title,
          letterSpacing: -0.8,
          lineHeight: 35,
        }}
      >
        {title}
      </Text>
      {copy && (
        <Text
          style={{
            color: palette.mutedForeground,
            fontFamily: typography.body,
            fontSize: 15,
            lineHeight: 22,
          }}
        >
          {copy}
        </Text>
      )}
    </View>
  );

  const action = (
    label: string,
    onPress: () => void,
    options: { secondary?: boolean; disabled?: boolean; busy?: boolean } = {},
  ) => {
    const { secondary, disabled, busy } = options;
    const muted = secondary || (disabled && !busy);
    const color = muted ? palette.foreground : palette.accentForeground;
    return (
      <MotionPressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled, busy }}
        disabled={disabled}
        onPress={onPress}
        style={{
          minHeight: 54,
          paddingVertical: 12,
          paddingHorizontal: 16,
          borderRadius: 16,
          backgroundColor: muted ? palette.muted : palette.accent,
          justifyContent: "center",
          alignItems: "center",
          opacity: disabled && !busy ? 0.75 : 1,
        }}
      >
        {busy ? (
          <ActivityIndicator color={color} />
        ) : (
          <Text style={{ color, fontSize: 16, fontFamily: typography.strong, textAlign: "center" }}>
            {label}
          </Text>
        )}
      </MotionPressable>
    );
  };

  function segments<T extends string>(
    title: string,
    choices: [T, string][],
    selected: T | "",
    onSelect: (value: T) => void,
  ) {
    return (
      <View accessibilityRole="radiogroup" accessibilityLabel={title} style={{ gap: 8 }}>
        <Text style={fieldLabel}>{title}</Text>
        <View
          style={{
            flexDirection: "row",
            alignItems: "stretch",
            gap: 4,
            padding: 4,
            backgroundColor: palette.muted,
            borderRadius: 24,
          }}
        >
          {choices.map(([value, label]) => (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected === value }}
              onPress={() => {
                haptic("tap");
                onSelect(value);
              }}
              style={{
                minHeight: 50,
                flex: 1,
                paddingHorizontal: 8,
                paddingVertical: 8,
                borderRadius: 20,
                justifyContent: "center",
                alignItems: "center",
                backgroundColor: selected === value ? palette.card : "transparent",
              }}
            >
              <Text
                style={{
                  color: palette.foreground,
                  fontFamily: typography.emphasis,
                  fontSize: 14,
                  lineHeight: 18,
                  textAlign: "center",
                }}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    );
  }

  const videoSlot = (slot: number) => (
    <View key={slot} style={{ gap: 12, paddingVertical: 8 }}>
      {clips[slot] && (
        <SnippetPreview key={`${clips[slot]}:${clipRevisions[slot] ?? 0}`} uri={clips[slot]} />
      )}
      {action(clips[slot] ? "Nahrať znova" : "Nahrať kamerou", () => setRecorderSlot(slot), {
        disabled: saving,
      })}
      {action("Vybrať z galérie", () => void chooseGallery(slot), {
        secondary: true,
        disabled: saving,
      })}
      {clips[slot] &&
        action("Odstrániť video", () => removeClip(slot), { secondary: true, disabled: saving })}
    </View>
  );

  return (
    <KeyboardAvoidingView
      behavior={process.env.EXPO_OS === "ios" ? "padding" : "height"}
      style={{ flex: 1, backgroundColor: palette.background }}
    >
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          paddingTop: insets.top + 20,
          paddingLeft: Math.max(insets.left, 20),
          paddingRight: Math.max(insets.right, 20),
          paddingBottom: Math.max(insets.bottom, 28),
          alignItems: "center",
        }}
      >
        <Animated.View
          key={completed ? "processing" : `${stage}:${profileStep}:${mirrorIdx}`}
          entering={STAGE_ENTRANCE}
          style={{ gap: 18, width: "100%", maxWidth: 480 }}
        >
          {errorMsg !== "" && (
            <Text
              selectable
              accessibilityRole="alert"
              style={{
                color: palette.destructive,
                padding: 12,
                borderWidth: 1,
                borderColor: palette.destructive,
                borderRadius: 12,
              }}
            >
              {errorMsg}
            </Text>
          )}
          {completed ? (
            <View style={{ ...panelStyle, alignItems: "center" }}>
              <Text style={{ color: palette.accentInk, fontFamily: typography.strong }}>
                Tvoj profil je hotový
              </Text>
              {heading(ARCHETYPES[completed.seed.archetype].label)}
              <View
                style={{
                  borderWidth: 2,
                  borderColor: palette.border,
                  backgroundColor: palette.muted,
                  borderRadius: 999,
                  padding: 12,
                }}
              >
                <NebulaOrb seed={completed.seed} size={168} staticFrame={reducedMotion} />
              </View>
              <ActivityIndicator
                color={palette.accent}
                accessibilityLabel="Pripravujem tvoje spojenia"
              />
              <Text style={{ color: palette.mutedForeground, textAlign: "center" }}>
                Hľadáme spojenia podľa tvojich odpovedí.
              </Text>
              {action("Pokračovať do Spojení", goToConnections)}
            </View>
          ) : (
            <>
              {stage === "profile" && (
                <>
                  <Text
                    accessibilityLiveRegion="polite"
                    style={{ color: palette.accentInk, fontFamily: typography.strong }}
                  >
                    Krok {profileStep} zo 4
                  </Text>
                  <View style={panelStyle}>
                    {heading(profileTitle[profileStep - 1], profileCopy[profileStep - 1])}
                    {profileStep === 1 && (
                      <View style={{ gap: 8 }}>
                        <Text style={fieldLabel}>Meno</Text>
                        <TextInput
                          value={name}
                          onChangeText={(text) => update({ name: text })}
                          maxLength={30}
                          placeholder="Meno alebo prezývka"
                          placeholderTextColor={palette.mutedForeground}
                          autoCapitalize="words"
                          accessibilityLabel="Meno"
                          returnKeyType="next"
                          onSubmitEditing={handleProfileNext}
                          style={inputStyle}
                        />
                      </View>
                    )}
                    {profileStep === 2 && (
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        {(
                          [
                            ["Deň", "DD", day, 2],
                            ["Mesiac", "MM", month, 2],
                            ["Rok", "RRRR", year, 4],
                          ] as const
                        ).map(([label, placeholder, value, limit], index) => (
                          <View key={label} style={{ flex: index === 2 ? 1.4 : 1, gap: 4 }}>
                            <Text style={fieldLabel}>{label}</Text>
                            <TextInput
                              accessibilityLabel={label}
                              value={value}
                              maxLength={limit}
                              keyboardType="number-pad"
                              onChangeText={(text) => {
                                const next = text.replace(/\D/g, "");
                                update({
                                  birthDate: [
                                    index === 2 ? next : year,
                                    index === 1 ? next : month,
                                    index === 0 ? next : day,
                                  ].join("-"),
                                });
                              }}
                              placeholder={placeholder}
                              placeholderTextColor={palette.mutedForeground}
                              style={{ ...inputStyle, paddingHorizontal: 6, textAlign: "center" }}
                            />
                          </View>
                        ))}
                      </View>
                    )}
                    {profileStep === 3 && (
                      <View
                        style={{
                          paddingVertical: 18,
                          paddingHorizontal: 18,
                          borderRadius: 18,
                          backgroundColor: palette.muted,
                          gap: 4,
                        }}
                      >
                        <Text
                          style={{
                            color: palette.mutedForeground,
                            fontSize: 13,
                            fontFamily: typography.emphasis,
                          }}
                        >
                          Vypočítaný vek
                        </Text>
                        <Text
                          style={{
                            color: palette.foreground,
                            fontSize: 28,
                            fontFamily: typography.title,
                            fontVariant: ["tabular-nums"],
                          }}
                        >
                          {age !== null ? `${age} rokov` : "?"}
                        </Text>
                      </View>
                    )}
                    {profileStep === 4 && (
                      <>
                        {segments<Gender>(
                          "Ja som",
                          [
                            ["male", "Muž"],
                            ["female", "Žena"],
                            ["other", "Nebinárna osoba"],
                          ],
                          gender,
                          (value) => update({ gender: value }),
                        )}
                        {segments<Target>(
                          "Hľadám",
                          [
                            ["male", "Mužov"],
                            ["female", "Ženy"],
                            ["all", "Všetkých"],
                          ],
                          target,
                          (value) => update({ target: value }),
                        )}
                      </>
                    )}
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      {profileStep > 1 && (
                        <View style={{ flex: 1 }}>
                          {action("Späť", () => update({ profileStep: profileStep - 1 }), {
                            secondary: true,
                            disabled: saving,
                          })}
                        </View>
                      )}
                      <View style={{ flex: 2 }}>
                        {action(
                          ["Pokračovať", "Ďalej", "Potvrdiť vek", "Dokončiť profil"][
                            profileStep - 1
                          ],
                          handleProfileNext,
                          { busy: saving, disabled: saving },
                        )}
                      </View>
                    </View>
                  </View>
                </>
              )}

              {stage === "snippets" && (
                <>
                  <Text style={{ color: palette.accentInk, fontFamily: typography.strong }}>
                    Tvoj profil
                  </Text>
                  {heading(
                    "Pridaj krátke video",
                    "Pridaj jedno trojsekundové video. Ľudia v rozhovore ho uvidia, až keď s tým obaja súhlasíte. Ďalšie tri videá sú voliteľné.",
                  )}
                  <View style={panelStyle}>
                    <Text
                      accessibilityRole="header"
                      style={{
                        color: palette.foreground,
                        fontSize: 20,
                        fontFamily: typography.strong,
                      }}
                    >
                      {hasClip ? "Prvé video" : "Prvé video do profilu"}
                    </Text>
                    {videoSlot(firstSlot)}
                  </View>
                  <View style={panelStyle}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: optionalOpen }}
                      onPress={() => setOptionalOpen((value) => !value)}
                      style={{
                        minHeight: 44,
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <Text style={{ ...fieldLabel, flexShrink: 1 }}>
                        Ďalšie videá{" "}
                        <Text style={{ color: palette.mutedForeground, fontWeight: "400" }}>
                          (voliteľné)
                        </Text>
                      </Text>
                      <ChevronDown
                        size={20}
                        color={palette.mutedForeground}
                        style={{ transform: [{ rotate: optionalOpen ? "180deg" : "0deg" }] }}
                      />
                    </Pressable>
                    {optionalOpen && SLOTS.filter((slot) => slot !== firstSlot).map(videoSlot)}
                  </View>
                  {action(saving ? "Ukladám video…" : "Pokračovať", saveSnippets, {
                    busy: saving,
                    disabled: !hasClip || saving,
                  })}
                  <Text style={{ color: palette.mutedForeground, textAlign: "center" }}>
                    Videá sa prehrávajú bez zvuku.
                  </Text>
                </>
              )}

              {stage === "media" && (
                <>
                  <Text style={{ color: palette.accentInk, fontFamily: typography.strong }}>
                    Tvoj profil · voliteľné
                  </Text>
                  {heading(
                    "Hlas a Spotify hymna",
                    "Pridaj krátky hlasový pozdrav alebo obľúbenú skladbu. Oboje môžeš nastaviť aj neskôr v profile.",
                  )}

                  <View style={panelStyle}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                      <View
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 19,
                          backgroundColor: voiceIntro.url ? palette.resonanceGlow : palette.muted,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Mic
                          size={18}
                          color={voiceIntro.url ? palette.accentInk : palette.mutedForeground}
                        />
                      </View>
                      <Text
                        accessibilityRole="header"
                        style={{
                          flex: 1,
                          color: palette.foreground,
                          fontSize: 18,
                          fontFamily: typography.strong,
                        }}
                      >
                        Hlasová vizitka (do 10 s)
                      </Text>
                    </View>
                    {voiceIntro.url ? (
                      <>
                        <VoiceIntroPlayer
                          key={voiceIntro.path ?? voiceIntro.url}
                          url={voiceIntro.url}
                          duration={voiceIntro.duration}
                          title="Tvoj hlas na karte"
                          beforePlay={() => mediaPause.current.song?.()}
                          registerPause={(fn) => {
                            mediaPause.current.voice = fn;
                          }}
                        />
                        {action("Zmeniť hlasovku", () => openMediaSheet("voice"), {
                          secondary: true,
                          disabled: saving,
                        })}
                      </>
                    ) : (
                      <>
                        <Text style={{ color: palette.mutedForeground, fontSize: 14, lineHeight: 20 }}>
                          Krátky pozdrav, ktorý si ostatní vypočujú priamo na tvojej karte v
                          Spojeniach.
                        </Text>
                        {action("Nahrať hlasovku", () => openMediaSheet("voice"), {
                          secondary: true,
                          disabled: saving,
                        })}
                      </>
                    )}
                  </View>

                  <View style={panelStyle}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                      <View
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 19,
                          backgroundColor: favoriteSong ? palette.resonanceGlow : palette.muted,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Music
                          size={18}
                          color={favoriteSong ? palette.accentInk : palette.mutedForeground}
                        />
                      </View>
                      <Text
                        accessibilityRole="header"
                        style={{
                          flex: 1,
                          color: palette.foreground,
                          fontSize: 18,
                          fontFamily: typography.strong,
                        }}
                      >
                        Spotify · Obľúbená skladba
                      </Text>
                    </View>
                    {favoriteSong ? (
                      <>
                        <ProfileSong
                          key={favoriteSong.spotifyUrl}
                          song={favoriteSong}
                          beforePlay={() => mediaPause.current.voice?.()}
                          registerPause={(fn) => {
                            mediaPause.current.song = fn;
                          }}
                        />
                        {action("Zmeniť skladbu", () => openMediaSheet("music"), {
                          secondary: true,
                          disabled: saving,
                        })}
                      </>
                    ) : (
                      <>
                        <Text style={{ color: palette.mutedForeground, fontSize: 14, lineHeight: 20 }}>
                          Vyhľadaj skladbu zo Spotify, ktorá vystihuje tvoju náladu.
                        </Text>
                        {action("Vybrať zo Spotify", () => openMediaSheet("music"), {
                          secondary: true,
                          disabled: saving,
                        })}
                      </>
                    )}
                  </View>

                  {action(
                    voiceIntro.url || favoriteSong ? "Pokračovať" : "Preskočiť zatiaľ",
                    () => {
                      mediaPause.current.voice?.();
                      mediaPause.current.song?.();
                      haptic("tap");
                      update({ stage: "briefing" });
                    },
                    {
                      secondary: !voiceIntro.url && !favoriteSong,
                      disabled: saving,
                    },
                  )}
                </>
              )}

              {stage === "briefing" && (
                <View style={panelStyle}>
                  <Text
                    style={{
                      alignSelf: "flex-start",
                      backgroundColor: palette.secondary,
                      color: palette.foreground,
                      borderRadius: 16,
                      paddingHorizontal: 12,
                      paddingVertical: 5,
                      fontSize: 12,
                      fontFamily: typography.strong,
                    }}
                  >
                    Približne 2 minúty · bez fotiek
                  </Text>
                  {heading(
                    "Poďme sa trochu spoznať.",
                    "Prvé otázky sa týkajú toho, ako sa rozhoduješ vo vzťahoch.",
                  )}
                  <Text
                    style={{
                      color: palette.mutedForeground,
                      fontFamily: typography.body,
                      fontSize: 14,
                      lineHeight: 21,
                    }}
                  >
                    Žiadne správne odpovede — iba to, čo je ti blízke.
                  </Text>
                  {action("Začať", () => {
                    haptic("tap");
                    update({ stage: "situations", weights: [] });
                  })}
                </View>
              )}

              {stage === "situations" && (
                <>
                  <Text
                    accessibilityLiveRegion="polite"
                    style={{ color: palette.mutedForeground, fontSize: 14 }}
                  >
                    Otázka {mirrorIdx + 1} z {MIRROR_PROMPTS.length}
                  </Text>
                  <View
                    accessibilityRole="progressbar"
                    accessibilityLabel="Postup v dotazníku"
                    accessibilityValue={{ min: 0, max: MIRROR_PROMPTS.length, now: mirrorIdx + 1 }}
                    style={{
                      height: 8,
                      borderRadius: 8,
                      backgroundColor: palette.muted,
                      overflow: "hidden",
                    }}
                  >
                    <View
                      style={{
                        height: "100%",
                        width: `${((mirrorIdx + 1) * 100) / MIRROR_PROMPTS.length}%`,
                        backgroundColor: palette.accent,
                      }}
                    />
                  </View>
                  <View style={panelStyle}>{heading(prompt.text)}</View>
                  {prompt.options.map((option, index) => {
                    const chosen = mirrorChoice === index;
                    return (
                      <Pressable
                        key={option.text}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: chosen }}
                        onPress={() => {
                          haptic("tap");
                          setMirrorChoice(index);
                        }}
                        style={{
                          ...panelStyle,
                          minHeight: 64,
                          flexDirection: "row",
                          alignItems: "center",
                          borderColor: chosen ? palette.accent : palette.inkBorder,
                          backgroundColor: chosen ? palette.secondary : palette.card,
                        }}
                      >
                        <Text
                          style={{
                            flex: 1,
                            color: palette.foreground,
                            fontSize: 16,
                            fontFamily: typography.strong,
                            lineHeight: 21,
                          }}
                        >
                          {option.text}
                        </Text>
                        <View
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 16,
                            backgroundColor: chosen ? palette.accent : palette.muted,
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          {chosen ? (
                            <Check size={16} color={palette.accentForeground} />
                          ) : (
                            <Text
                              style={{ color: palette.foreground, fontFamily: typography.strong }}
                            >
                              {String.fromCharCode(65 + index)}
                            </Text>
                          )}
                        </View>
                      </Pressable>
                    );
                  })}
                  {action(
                    mirrorIdx === MIRROR_PROMPTS.length - 1
                      ? "Pokračovať k prioritám"
                      : "Ďalšia situácia",
                    handleMirrorNext,
                    { disabled: mirrorChoice === null },
                  )}
                </>
              )}

              {stage === "priorities" && (
                <PriorityBankroll
                  userId={userId}
                  onConfirm={(values) => update({ priorities: values, stage: "pressure" })}
                />
              )}

              {stage === "pressure" && (
                <PressureTest
                  excludeScenarioIds={profile?.completedPressureScenarios}
                  onDone={({ attachmentStyle, responseTime, hesitated, scenarioId }) =>
                    update({
                      attachmentStyle,
                      avgResponseTime: responseTime,
                      hesitated,
                      pressureScenarioId: scenarioId,
                      stage: "reflection",
                    })
                  }
                />
              )}

              {stage === "reflection" && (
                <View style={panelStyle}>
                  {heading(
                    "Hodnota, ktorú si si vybral/a",
                    "Zdieľanú odpoveď môžu vidieť prihlásení ľudia v Antidote. Stiahnuť ju môžeš vo svojom profile. Už odoslané reakcie si odpoveď ponechajú.",
                  )}
                  <Text style={fieldLabel}>{REFLECTION_QUESTION}</Text>
                  <TextInput
                    accessibilityLabel={REFLECTION_QUESTION}
                    value={reflection}
                    onChangeText={(value) => update({ reflection: value })}
                    maxLength={REFLECTION_MAX_LENGTH}
                    multiline
                    editable={!saving}
                    style={{ ...inputStyle, minHeight: 128, textAlignVertical: "top" }}
                  />
                  {action(
                    saving ? "Ukladám…" : "Zdieľať a pokračovať",
                    () => finishOnboarding(reflection.trim()),
                    { busy: saving, disabled: saving || !reflection.trim() },
                  )}
                  {action("Preskočiť", () => finishOnboarding(null), {
                    secondary: true,
                    disabled: saving,
                  })}
                </View>
              )}
            </>
          )}
        </Animated.View>
      </ScrollView>

      <VideoRecorderModal
        title="Nahrávanie videa"
        slotIndex={recorderSlot}
        onCapture={saveClip}
        onClose={() => setRecorderSlot(null)}
      />
      {mediaSheet === "voice" && (
        <VoiceIntroDrawer
          hasExisting={Boolean(voiceIntro.path || voiceIntro.url)}
          visible={mediaSheetVisible}
          onClose={dismissMediaSheet}
          onClosed={clearMediaSheet}
          onSave={async (uri, duration) => {
            const saved = await saveProfileVoiceIntroFile(
              userId,
              uri,
              duration,
              voiceIntro.path,
            );
            setVoiceIntro(saved);
            setProfile((current) =>
              current
                ? {
                    ...current,
                    voiceIntroPath: saved.path,
                    voiceIntroUrl: saved.url,
                    voiceIntroDuration: saved.duration,
                  }
                : current,
            );
            haptic("success");
          }}
          onRemove={async () => {
            await removeProfileVoiceIntro(userId, voiceIntro.path);
            setVoiceIntro({ path: null, url: null, duration: null });
            setProfile((current) =>
              current
                ? {
                    ...current,
                    voiceIntroPath: null,
                    voiceIntroUrl: null,
                    voiceIntroDuration: null,
                  }
                : current,
            );
            haptic("tap");
          }}
        />
      )}
      {mediaSheet === "music" && (
        <MusicSheet
          current={favoriteSong}
          visible={mediaSheetVisible}
          onClose={dismissMediaSheet}
          onClosed={clearMediaSheet}
          onSave={async (song) => {
            const saved = await saveFavoriteSong(userId, song);
            setFavoriteSong(saved);
            setProfile((current) =>
              current ? { ...current, favoriteSong: saved } : current,
            );
            haptic("success");
          }}
        />
      )}
    </KeyboardAvoidingView>
  );
}

const STAGE_ENTRANCE = FadeInUp.duration(270).reduceMotion(ReduceMotion.System);

function SnippetPreview({ uri }: { uri: string }) {
  const { palette } = useAppTheme();
  const reduceMotion = useReducedMotion();
  const player = useVideoPlayer(uri, (clip) => {
    clip.loop = true;
    clip.muted = true;
    clip.timeUpdateEventInterval = 0.2;
    if (!reduceMotion) clip.play();
  });
  const [playing, setPlaying] = useState(!reduceMotion);
  const status = useEvent(player, "statusChange");

  useEffect(() => {
    const listener = player.addListener("timeUpdate", ({ currentTime }) => {
      if (currentTime < 3) return;
      player.currentTime = 0;
    });
    const ended = player.addListener("playToEnd", () => {
      player.currentTime = 0;
      if (playing) player.play();
    });
    return () => {
      listener.remove();
      ended.remove();
    };
  }, [player, playing]);

  return (
    <View style={{ gap: 6, alignItems: "center" }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={playing ? "Pozastaviť ukážku videa" : "Prehrať ukážku videa"}
        onPress={() => {
          if (playing) player.pause();
          else player.play();
          setPlaying(!playing);
        }}
        style={{
          width: "100%",
          maxWidth: 260,
          aspectRatio: 4 / 5,
          borderRadius: 18,
          borderCurve: "continuous",
          overflow: "hidden",
          backgroundColor: "#151214",
        }}
      >
        <VideoView
          player={player}
          nativeControls={false}
          contentFit="cover"
          surfaceType="textureView"
          pointerEvents="none"
          style={{ width: "100%", height: "100%" }}
        />
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            right: 10,
            bottom: 10,
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 999,
            backgroundColor: "rgba(21, 18, 20, 0.72)",
          }}
        >
          {playing ? <Pause size={13} color="#ffffff" /> : <Play size={13} color="#ffffff" />}
          <Text style={{ color: "#ffffff", fontSize: 12, fontFamily: typography.strong }}>
            {playing ? "Prehráva sa" : "Prehrať"}
          </Text>
        </View>
      </Pressable>
      {status?.status === "error" && (
        <Text accessibilityRole="alert" style={{ color: palette.destructive, fontSize: 13 }}>
          Video sa nepodarilo načítať.
        </Text>
      )}
    </View>
  );
}
