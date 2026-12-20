import { illustration, Radius } from "@/theme";
import { VoicePair } from "@/components/voice-pair";
import { useRouter } from "expo-router";
import { Check, Music } from "lucide-react-native";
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
import Animated, { FadeInUp, ReduceMotion, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  PRIORITY_CATEGORIES,
  REFLECTION_MAX_LENGTH,
  getArchetypeLabel,
  orbSeedFor,
  priorityDistributionFromPercentages,
  profilePromptQuestion,
  readSituationScores,
  scaleSituationWeight,
  type AppLocale,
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
import { ProfileSong } from "@/components/profile-card-details";
import { StoryMomentsCard } from "@/components/story-moments-card";
import { VideoRecorderModal } from "@/components/video-recorder-modal";
import { useAuth } from "@/lib/auth-context";
import { saveFavoriteSong } from "@/lib/favorite-song";
import { useHaptic } from "@/lib/haptics";
import { useAppLocale } from "@/lib/locale-context";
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

const MIRROR_PROMPTS_CS = [
  {
    text: "Dobré ticho mezi dvěma lidmi znamená, že...",
    options: [
      { text: "nikdo z nás teď nemusí nic dokazovat ani zachraňovat konverzaci.", weight: 1.0 },
      { text: "oba jsme unavení, ale je nám spolu příjemně v jedné místnosti.", weight: 0.7 },
      { text: "raději se hned zeptám, nad čím druhý přemýšlí, ať nevznikne nejistota.", weight: 0.4 },
    ],
  },
  {
    text: "Když se s někým blízkým neshodnu v důležité věci...",
    options: [
      { text: "nejdřív chci pochopit, jak k tomu dospěl, i když s ním nesouhlasím.", weight: 1.0 },
      { text: "potřebuju chvíli odstup, abych neřekl/a něco z první emoce.", weight: 0.75 },
      { text: "raději to rychle uzavřu kompromisem, ať mezi námi nezůstane dusno.", weight: 0.4 },
    ],
  },
  {
    text: "Svoboda ve vztahu pro mě vypadá tak, že...",
    options: [
      { text: "můžu se měnit bez strachu, že mě druhý přestane poznávat.", weight: 1.0 },
      { text: "máme každý i vlastní svět, ke kterému se netřeba pořád ptát na povolení.", weight: 0.75 },
      { text: "nic si zbytečně neplánujeme dopředu a necháváme věcem volný průběh.", weight: 0.4 },
    ],
  },
];

const MIRROR_PROMPTS_EN = [
  {
    text: "Good silence between two people means...",
    options: [
      { text: "neither of us has to prove anything or rescue the conversation.", weight: 1.0 },
      { text: "we're both tired, yet comfortable just sharing the same room.", weight: 0.7 },
      { text: "I'd rather ask what's on their mind so uncertainty doesn't build.", weight: 0.4 },
    ],
  },
  {
    text: "When I disagree with someone close on something important...",
    options: [
      { text: "I first want to understand how they got there, even if I disagree.", weight: 1.0 },
      { text: "I need a moment of space so I don't speak from raw emotion.", weight: 0.75 },
      { text: "I'd rather settle quickly on a compromise to avoid lingering tension.", weight: 0.4 },
    ],
  },
  {
    text: "Freedom in a relationship looks like...",
    options: [
      { text: "being able to grow without fearing they'll stop recognizing me.", weight: 1.0 },
      { text: "each having our own world without constantly asking permission.", weight: 0.75 },
      { text: "not over-planning ahead and letting things flow naturally.", weight: 0.4 },
    ],
  },
];

function getMirrorPrompts(locale: AppLocale) {
  if (locale === "cs") return MIRROR_PROMPTS_CS;
  if (locale === "en") return MIRROR_PROMPTS_EN;
  return MIRROR_PROMPTS;
}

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

function OnboardingProgress({
  stage,
  profileStep,
  mirrorIdx,
}: {
  stage: OnboardingStage;
  profileStep: number;
  mirrorIdx: number;
}) {
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
  const phases = [
    t("Profil", "Profil", "Profile"),
    t("Video a hudba", "Video a hudba", "Video & music"),
    t("Otázky", "Otázky", "Questions"),
  ];
  const active = stage === "profile" ? 0 : stage === "snippets" || stage === "media" ? 1 : 2;
  const detail =
    stage === "profile"
      ? t(`Krok ${profileStep} zo 4`, `Krok ${profileStep} ze 4`, `Step ${profileStep} of 4`)
      : stage === "snippets"
        ? t("Krok 1 z 2", "Krok 1 z 2", "Step 1 of 2")
        : stage === "media"
          ? t("Krok 2 z 2", "Krok 2 z 2", "Step 2 of 2")
          : stage === "briefing"
            ? t("Úvod do otázok", "Úvod do otázek", "Intro to questions")
            : stage === "situations"
              ? t(
                  `Otázka ${mirrorIdx + 1} z ${MIRROR_PROMPTS.length}`,
                  `Otázka ${mirrorIdx + 1} z ${MIRROR_PROMPTS.length}`,
                  `Question ${mirrorIdx + 1} of ${MIRROR_PROMPTS.length}`,
                )
              : stage === "priorities"
                ? t("Krok 4 zo 6", "Krok 4 ze 6", "Step 4 of 6")
                : stage === "pressure"
                  ? t("Krok 5 zo 6", "Krok 5 ze 6", "Step 5 of 6")
                  : t("Posledný krok", "Poslední krok", "Final step");
  return (
    <View style={{ gap: 12 }}>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={phases[active]}
        accessibilityValue={{ min: 0, max: phases.length, now: active + 1 }}
        style={{ flexDirection: "row", gap: 8 }}
      >
        {phases.map((label, index) => (
          <View key={label} style={{ flex: 1, gap: 8 }}>
            <View
              style={{
                height: 5,
                borderRadius: 4,
                backgroundColor: index <= active ? palette.accent : palette.cerebralBorder,
              }}
            />
            <Text
              style={{
                fontSize: 13,
                fontFamily: index === active ? typography.strong : typography.body,
                color: index === active ? palette.accentInk : palette.mutedForeground,
              }}
            >
              {label}
            </Text>
          </View>
        ))}
      </View>
      {detail ? (
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: palette.mutedForeground, fontFamily: typography.emphasis }}
        >
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

export function OnboardingScreen({ userId }: { userId: string }) {
  const { palette } = useAppTheme();
  const { locale, t } = useAppLocale();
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
  const [mediaSheet, setMediaSheet] = useState<"music" | null>(null);
  const [mediaSheetVisible, setMediaSheetVisible] = useState(false);
  const [favoriteSong, setFavoriteSong] = useState<FavoriteSong | null>(
    () => profile?.favoriteSong ?? null,
  );
  const mediaPause = useRef<{ song?: () => void }>({});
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
  const mirrorPrompts = getMirrorPrompts(locale);
  const mirrorIdx = Math.min(weights.length, mirrorPrompts.length - 1);
  const prompt = mirrorPrompts[mirrorIdx];
  const clips = SLOTS.map(
    (slot) => localClips[slot] ?? (pendingDeletes.includes(slot) ? null : remoteClips[slot]),
  );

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
  };

  function openMediaSheet(next: "music") {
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
      return warn(
        t(
          "Meno alebo prezývka musí mať aspoň 2 znaky.",
          "Jméno nebo přezdívka musí mít alespoň 2 znaky.",
          "Name or nickname must be at least 2 characters.",
        ),
      );
    if (profileStep === 2 && age === null)
      return warn(t("Zadaj dátum narodenia.", "Zadej datum narození.", "Enter your birth date."));
    if (profileStep === 3 && (age === null || age < 18 || age > 99))
      return warn(
        t(
          "Skontroluj dátum narodenia. Zadaný vek musí byť od 18 do 99 rokov.",
          "Zkontroluj datum narození. Zadaný věk musí být od 18 do 99 let.",
          "Check your birth date. Age must be between 18 and 99.",
        ),
      );
    if (profileStep < 4) {
      haptic("tap");
      update({ profileStep: profileStep + 1 });
      return;
    }
    if (!gender || !target)
      return warn(
        t(
          "Vyber, ako sa chceš uvádzať a koho hľadáš.",
          "Vyber, jak se chceš uvádět a koho hledáš.",
          "Choose how you identify and who you are looking for.",
        ),
      );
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
    }, t("Profil sa nepodarilo uložiť. Skús to znova.", "Profil se nepodařilo uložit. Zkus to znovu.", "Could not save profile. Try again."));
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
      const uri = await pickSnippetVideo(locale);
      if (!uri || submitting.current) return;
      saveClip(slot, uri);
      haptic("success");
    } catch (error) {
      warn(
        error instanceof Error
          ? error.message
          : t(
              "Video sa nepodarilo načítať. Skús to znova.",
              "Video se nepodařilo načíst. Zkus to znovu.",
              "Could not load video. Try again.",
            ),
      );
    }
  }

  function removeClip(slot: number) {
    try {
      removeSnippetDraftFile(userId, slot);
      savedClips.current.delete(slot);
      setLocalClips((previous) => previous.map((clip, index) => (index === slot ? null : clip)));
      setClipRevisions((previous) =>
        previous.map((rev, index) => (index === slot ? rev + 1 : rev)),
      );
      setPendingDeletes((previous) => [...new Set([...previous, slot])]);
      haptic("warning");
    } catch {
      warn(
        t(
          "Video sa nepodarilo odstrániť. Skús to znova.",
          "Video se nepodařilo odstranit. Zkus to znovu.",
          "Could not remove video. Try again.",
        ),
      );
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
    }, t("Video sa nepodarilo uložiť. Skús to znova.", "Video se nepodařilo uložit. Zkus to znovu.", "Could not save video. Try again."));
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
    }, t("Zmenu sa nepodarilo uložiť. Skús to znova.", "Změnu se nepodařilo uložit. Zkus to znovu.", "Could not save change. Try again."));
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
    fontFamily: typography.emphasis,
    backgroundColor: palette.surface,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 54,
    color: palette.foreground,
    fontSize: 17,
  };
  const panelStyle = { gap: 20, paddingVertical: 12 };
  const profileTitle = [
    t("Ako ťa máme volať?", "Jak ti máme říkat?", "What should we call you?"),
    t("Kedy máš narodeniny?", "Kdy máš narozeniny?", "When is your birthday?"),
    t("Skontroluj si vek", "Zkontroluj si věk", "Check your age"),
    t("Koho chceš spoznať?", "Koho chceš poznat?", "Who do you want to meet?"),
  ];
  const profileCopy = [
    t(
      "Stačí aj prezývka. Uvidia ju ľudia na tvojom profile.",
      "Stačí i přezdívka. Uvidí ji lidé na tvém profilu.",
      "A nickname works too. People will see it on your profile.",
    ),
    t(
      "Podľa veku ti odporučíme ľudí.",
      "Podle věku ti doporučíme lidi.",
      "We use your age to recommend matches.",
    ),
    t(
      "Sedí vek vypočítaný z dátumu narodenia?",
      "Sedí věk vypočítaný z data narození?",
      "Does the age calculated from your birth date look right?",
    ),
    t(
      "Zvoľ svoje pohlavie a vyber si, koho v aplikácii hľadáš.",
      "Zvol své pohlaví a vyber si, koho v aplikaci hledáš.",
      "Choose your gender and who you'd like to see in the app.",
    ),
  ];

  const heading = (title: string, copy?: string) => (
    <View style={{ gap: 8 }}>
      <Text
        accessibilityRole="header"
        style={{
          color: palette.foreground,
          fontSize: 36,
          fontFamily: typography.title,
          letterSpacing: -1,
          lineHeight: 39,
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
    options: { secondary?: boolean; disabled?: boolean; busy?: boolean; tint?: string } = {},
  ) => {
    const { secondary, disabled, busy } = options;
    const muted = secondary || (disabled && !busy);
    const color = options.tint
      ? illustration.ink
      : muted
        ? palette.foreground
        : palette.accentForeground;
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
          borderRadius: 28,
          backgroundColor: options.tint ?? (muted ? palette.muted : palette.accent),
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
                if (selected === value) return;
                haptic("tick");
                onSelect(value);
              }}
              style={{
                minHeight: 50,
                flex: 1,
                paddingHorizontal: 8,
                paddingVertical: 8,
                borderRadius: Radius.lg,
                justifyContent: "center",
                alignItems: "center",
                backgroundColor: selected === value ? palette.foreground : "transparent",
              }}
            >
              <Text
                style={{
                  color: selected === value ? palette.background : palette.foreground,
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
                {t("Tvoj profil je hotový", "Tvůj profil je hotový", "Your profile is ready")}
              </Text>
              {heading(getArchetypeLabel(completed.seed.archetype, locale))}
              <View
                style={{
                  borderWidth: 2,
                  borderColor: palette.border,
                  backgroundColor: palette.muted,
                  borderRadius: Radius.pill,
                  padding: 12,
                }}
              >
                <NebulaOrb seed={completed.seed} size={168} staticFrame={reducedMotion} />
              </View>
              <ActivityIndicator
                color={palette.accent}
                accessibilityLabel={t(
                  "Pripravujem tvoje spojenia",
                  "Připravuji tvá spojení",
                  "Preparing your matches",
                )}
              />
              <Text style={{ color: palette.mutedForeground, textAlign: "center" }}>
                {t(
                  "Hľadáme spojenia podľa tvojich odpovedí.",
                  "Hledáme spojení podle tvých odpovědí.",
                  "Finding matches based on your answers.",
                )}
              </Text>
              {action(
                t("Pokračovať do Spojení", "Pokračovat do Spojení", "Continue to Matches"),
                goToConnections,
              )}
            </View>
          ) : (
            <>
              <OnboardingProgress stage={stage} profileStep={profileStep} mirrorIdx={mirrorIdx} />
              {stage === "profile" && (
                <>
                  {profileStep === 1 && <VoicePair />}
                  <View style={panelStyle}>
                    {heading(profileTitle[profileStep - 1], profileCopy[profileStep - 1])}
                    {profileStep === 1 && (
                      <View style={{ gap: 8 }}>
                        <Text style={fieldLabel}>{t("Meno", "Jméno", "Name")}</Text>
                        <TextInput
                          value={name}
                          onChangeText={(text) => update({ name: text })}
                          maxLength={30}
                          placeholder={t("Meno alebo prezývka", "Jméno nebo přezdívka", "Name or nickname")}
                          placeholderTextColor={palette.mutedForeground}
                          autoCapitalize="words"
                          accessibilityLabel={t("Meno", "Jméno", "Name")}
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
                            [t("Deň", "Den", "Day"), t("DD", "DD", "DD"), day, 2],
                            [t("Mesiac", "Měsíc", "Month"), t("MM", "MM", "MM"), month, 2],
                            [t("Rok", "Rok", "Year"), t("RRRR", "RRRR", "YYYY"), year, 4],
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
                          {t("Vypočítaný vek", "Vypočítaný věk", "Calculated age")}
                        </Text>
                        <Text
                          style={{
                            color: palette.foreground,
                            fontSize: 28,
                            fontFamily: typography.title,
                            fontVariant: ["tabular-nums"],
                          }}
                        >
                          {age !== null ? t(`${age} rokov`, `${age} let`, `${age} years`) : "?"}
                        </Text>
                      </View>
                    )}
                    {profileStep === 4 && (
                      <>
                        {segments<Gender>(
                          t("Ja som", "Já jsem", "I am"),
                          [
                            ["male", t("Muž", "Muž", "Man")],
                            ["female", t("Žena", "Žena", "Woman")],
                            ["other", t("Nebinárna osoba", "Nebinární osoba", "Non-binary")],
                          ],
                          gender,
                          (value) => update({ gender: value }),
                        )}
                        {segments<Target>(
                          t("Hľadám", "Hledám", "Looking for"),
                          [
                            ["male", t("Mužov", "Muže", "Men")],
                            ["female", t("Ženy", "Ženy", "Women")],
                            ["all", t("Všetkých", "Všechny", "Everyone")],
                          ],
                          target,
                          (value) => update({ target: value }),
                        )}
                      </>
                    )}
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      {profileStep > 1 && (
                        <View style={{ flex: 1 }}>
                          {action(
                            t("Späť", "Zpět", "Back"),
                            () => update({ profileStep: profileStep - 1 }),
                            {
                              secondary: true,
                              disabled: saving,
                            },
                          )}
                        </View>
                      )}
                      <View style={{ flex: 2 }}>
                        {action(
                          [
                            t("Pokračovať", "Pokračovat", "Continue"),
                            t("Ďalej", "Dál", "Next"),
                            t("Potvrdiť vek", "Potvrdit věk", "Confirm age"),
                            t("Pokračovať k videu", "Pokračovat k videu", "Continue to video"),
                          ][profileStep - 1],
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
                  {heading(
                    t("Pridaj krátke video", "Přidej krátké video", "Add a short video"),
                    t(
                      "Stačia tri sekundy. Video uvidí druhá osoba až po súhlase vás oboch.",
                      "Stačí tři sekundy. Video uvidí druhá osoba až po souhlasu vás obou.",
                      "Three seconds is enough. Videos unlock only after you both agree.",
                    ),
                  )}
                  <StoryMomentsCard
                    slots={SLOTS.map((slot) => ({
                      slot,
                      url: clips[slot] || "",
                      revision: clipRevisions[slot] ?? 0,
                    }))}
                    name={name.trim() || undefined}
                    age={age}
                    busy={saving}
                    onRecord={(slot) => {
                      haptic("tap");
                      setRecorderSlot(slot);
                    }}
                    onUpload={(slot) => void chooseGallery(slot)}
                    onRemove={removeClip}
                  />
                  <Text
                    style={{ color: palette.mutedForeground, textAlign: "center", fontSize: 13 }}
                  >
                    {hasClip
                      ? t(
                          "Hotovo. Ďalšie videá sú voliteľné.",
                          "Hotovo. Další videa jsou volitelná.",
                          "Done. Extra videos are optional.",
                        )
                      : t(
                          "Videá sa prehrávajú bez zvuku.",
                          "Videa se přehrávají bez zvuku.",
                          "Videos play muted.",
                        )}
                  </Text>
                  {action(
                    saving
                      ? t("Ukladám video…", "Ukládám video…", "Saving video…")
                      : t("Pokračovať", "Pokračovat", "Continue"),
                    saveSnippets,
                    {
                      busy: saving,
                      disabled: !hasClip || saving,
                    },
                  )}
                </>
              )}

              {stage === "media" && (
                <>
                  <Text style={{ color: palette.accentInk, fontFamily: typography.strong }}>
                    {t("Voliteľné", "Volitelné", "Optional")}
                  </Text>
                  {heading(
                    t("Tvoja hudba", "Tvá hudba", "Your music"),
                    t(
                      "Skladbu môžeš pridať alebo zmeniť aj neskôr v profile.",
                      "Skladbu můžeš přidat nebo změnit i později v profilu.",
                      "You can add or change your song later in your profile.",
                    ),
                  )}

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
                        {t("Obľúbená skladba", "Oblíbená skladba", "Favorite song")}
                      </Text>
                    </View>
                    {favoriteSong ? (
                      <>
                        <ProfileSong
                          key={favoriteSong.spotifyUrl}
                          song={favoriteSong}
                          registerPause={(fn) => {
                            mediaPause.current.song = fn;
                          }}
                        />
                        {action(
                          t("Zmeniť skladbu", "Změnit skladbu", "Change song"),
                          () => openMediaSheet("music"),
                          {
                            secondary: true,
                            disabled: saving,
                          },
                        )}
                      </>
                    ) : (
                      <>
                        <Text
                          style={{ color: palette.mutedForeground, fontSize: 14, lineHeight: 20 }}
                        >
                          {t(
                            "Vyhľadaj skladbu zo Spotify, ktorá vystihuje tvoju náladu.",
                            "Vyhledej skladbu ze Spotify, která vystihuje tvou náladu.",
                            "Find a Spotify track that captures your mood.",
                          )}
                        </Text>
                        {action(
                          t("Vybrať zo Spotify", "Vybrat ze Spotify", "Pick from Spotify"),
                          () => openMediaSheet("music"),
                          {
                            tint: illustration.peach,
                            disabled: saving,
                          },
                        )}
                      </>
                    )}
                  </View>

                  {action(
                    favoriteSong
                      ? t("Pokračovať", "Pokračovat", "Continue")
                      : t("Teraz preskočiť", "Teď přeskočit", "Skip for now"),
                    () => {
                      mediaPause.current.song?.();
                      haptic("tap");
                      update({ stage: "briefing" });
                    },
                    {
                      secondary: !favoriteSong,
                      disabled: saving,
                    },
                  )}
                </>
              )}

              {stage === "briefing" && (
                <View style={panelStyle}>
                  <VoicePair />
                  {heading(
                    t(
                      "Ako sa rozhoduješ vo vzťahoch?",
                      "Jak se rozhoduješ ve vztazích?",
                      "How do you navigate relationships?",
                    ),
                    t(
                      "Vyber vždy odpoveď, ktorá ti je bližšia. Zaberie to asi dve minúty.",
                      "Vyber vždy odpověď, která je ti bližší. Zabere to asi dvě minuty.",
                      "Always pick the answer closer to you. It takes about two minutes.",
                    ),
                  )}
                  <Text style={{ color: palette.mutedForeground, fontFamily: typography.body, lineHeight: 22 }}>
                    {t(
                      "Keď chceš niekoho spoznať bližšie, môžeš v chate pozastaviť objavovanie. Druhá strana dostane správu aj vtedy, keď ho obnovíš.",
                      "Když chceš někoho poznat blíž, můžeš v chatu pozastavit objevování. Druhá strana dostane zprávu i tehdy, když ho obnovíš.",
                      "When you want to focus on someone, you can pause discovery inside chat. They'll also be notified when you resume.",
                    )}
                  </Text>
                  {action(t("Začať", "Začít", "Start"), () => {
                    haptic("tap");
                    update({ stage: "situations", weights: [] });
                  })}
                </View>
              )}

              {stage === "situations" && (
                <>
                  <View style={panelStyle}>{heading(prompt.text)}</View>
                  {prompt.options.map((option, index) => {
                    const chosen = mirrorChoice === index;
                    return (
                      <MotionPressable
                        key={option.text}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: chosen }}
                        onPress={() => {
                          if (chosen) return;
                          haptic("tick");
                          setMirrorChoice(index);
                        }}
                        style={{
                          gap: 12,
                          padding: 16,
                          borderRadius: Radius.lg,
                          minHeight: 64,
                          flexDirection: "row",
                          alignItems: "center",
                          backgroundColor: chosen ? palette.resonanceGlow : palette.card,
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
                      </MotionPressable>
                    );
                  })}
                  {action(
                    mirrorIdx === MIRROR_PROMPTS.length - 1
                      ? t("Pokračovať k prioritám", "Pokračovat k prioritám", "Continue to priorities")
                      : t("Ďalšia situácia", "Další situace", "Next scenario"),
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
                    t("Čo je naozaj tvoje?", "Co je opravdu tvoje?", "What is truly yours?"),
                    t(
                      "Zdieľanú odpoveď môžu vidieť prihlásení ľudia v Antidote. Stiahnuť ju môžeš vo svojom profile. Už odoslané reakcie si odpoveď ponechajú.",
                      "Sdílenou odpověď mohou vidět přihlášení lidé v Antidote. Stáhnout ji můžeš ve svém profilu. Už odeslané reakce si odpověď ponechají.",
                      "Signed-in people on Antidote can see your shared answer. You can remove it anytime in your profile. Past replies keep the original answer.",
                    ),
                  )}
                  <Text style={fieldLabel}>{profilePromptQuestion("values", locale)}</Text>
                  <TextInput
                    accessibilityLabel={profilePromptQuestion("values", locale)}
                    value={reflection}
                    onChangeText={(value) => update({ reflection: value })}
                    maxLength={REFLECTION_MAX_LENGTH}
                    multiline
                    editable={!saving}
                    style={{ ...inputStyle, minHeight: 128, textAlignVertical: "top" }}
                  />
                  {action(
                    saving
                      ? t("Ukladám…", "Ukládám…", "Saving…")
                      : t("Zdieľať a pokračovať", "Sdílet a pokračovat", "Share and continue"),
                    () => finishOnboarding(reflection.trim()),
                    { busy: saving, disabled: saving || !reflection.trim() },
                  )}
                  {action(
                    t("Preskočiť", "Přeskočit", "Skip"),
                    () => finishOnboarding(null),
                    {
                      secondary: true,
                      disabled: saving,
                    },
                  )}
                </View>
              )}
            </>
          )}
        </Animated.View>
      </ScrollView>

      <VideoRecorderModal
        title={t("Nahrávanie videa", "Nahrávání videa", "Record video")}
        slotIndex={recorderSlot}
        onCapture={saveClip}
        onClose={() => setRecorderSlot(null)}
      />
      {mediaSheet === "music" && (
        <MusicSheet
          current={favoriteSong}
          visible={mediaSheetVisible}
          onClose={dismissMediaSheet}
          onClosed={clearMediaSheet}
          onSave={async (song) => {
            const saved = await saveFavoriteSong(userId, song);
            setFavoriteSong(saved);
            setProfile((current) => (current ? { ...current, favoriteSong: saved } : current));
            haptic("success");
          }}
        />
      )}
    </KeyboardAvoidingView>
  );
}

const STAGE_ENTRANCE = FadeInUp.duration(270).reduceMotion(ReduceMotion.System);
