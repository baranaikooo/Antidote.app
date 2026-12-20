import { ArrowRight, MessageCircle } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { MotionPressable } from "@/components/motion-pressable";
import { pickLocaleText, type AppLocale } from "@antidote/shared";
import { useHaptic } from "@/lib/haptics";
import { useAppLocale } from "@/lib/locale-context";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";
import { Radius } from "@/theme";

export type AttachmentResult = "Secure" | "Anxious" | "Avoidant";

export type PressureScenario = {
  id: string;
  sender: string;
  context: string;
  message: string;
  options: ReadonlyArray<{ text: string; style: AttachmentResult }>;
};

export const PRESSURE_TIME_LIMIT_SECONDS = 14;
export const PRESSURE_TYPING_DELAY_MS = 1800;

export const PRESSURE_SCENARIOS: ReadonlyArray<PressureScenario> = [
  {
    id: "scenario_01_ghosting",
    sender: "Partner",
    context: "Popoludní v pracovný deň",
    message: "Prečo mi neodpisuješ celé poobede? Deje sa niečo?",
    options: [
      { text: "Som ponorený/á do práce, mobil mám bokom. Ozvem sa večer.", style: "Avoidant" },
      {
        text: "Prepáč, nechcel/a som, aby to vyznelo chladne. Hneď ako skončím, volám.",
        style: "Anxious",
      },
      { text: "Nič sa nedeje, len mám dnes plnú hlavu. Večer som tvoj/a.", style: "Secure" },
    ],
  },
  {
    id: "scenario_02_cancellation",
    sender: "Partner",
    context: "Hodinu pred stretnutím",
    message: "Prepáč, dnes to nedávam. Som úplne vyčerpaný/á, musím to zrušiť.",
    options: [
      { text: "V poriadku, aspoň si spravím vlastný večer.", style: "Avoidant" },
      { text: "Mrzí ma to. Nechceš, aby som sa aspoň na chvíľu zastavil/a?", style: "Anxious" },
      { text: "Úplne chápem, oddýchni si. Presunieme to na iný deň.", style: "Secure" },
    ],
  },
  {
    id: "scenario_03_jealousy",
    sender: "Partner",
    context: "Večerná správa",
    message: "Kamoši hovorili, že ťa dnes videli v meste s niekým na káve.",
    options: [
      { text: "Bolo to pracovné. Nevidím dôvod hlásiť každú kávu.", style: "Avoidant" },
      { text: "Poďme si zavolať, nechcem, aby si o tom musel/a premýšľať.", style: "Anxious" },
      {
        text: "Hej, stretol/a som známeho. Pokojne ti poviem viac, nič za tým nie je.",
        style: "Secure",
      },
    ],
  },
  {
    id: "scenario_04_control",
    sender: "Partner",
    context: "Spoločný víkend",
    message: "Kto ti dnes toľko píše? Dúfam, že predo mnou nič neskrývaš.",
    options: [
      { text: "Svoj telefón si nechávam pre seba. Nemám pred tebou tajnosti.", style: "Avoidant" },
      { text: "Pozri sa pokojne so mnou, nech máš istotu, že sa nič nedeje.", style: "Anxious" },
      { text: "Riešim len pár vecí z práce. Odložím mobil, nech máme pokoj.", style: "Secure" },
    ],
  },
  {
    id: "scenario_05_distance",
    sender: "Partner",
    context: "Po náročnom týždni",
    message: "Mám pocit, že si posledné dni nejaký/á vzdialený/á. Je medzi nami všetko ok?",
    options: [
      { text: "Je, len teraz potrebujem trochu ticha a priestoru pre seba.", style: "Avoidant" },
      {
        text: "Určite áno — mrzí ma, ak som pôsobil/a odťažito. Stretnime sa dnes.",
        style: "Anxious",
      },
      {
        text: "Áno, len na mňa doľahol ťažký týždeň. Rád/a sa o tom porozprávam.",
        style: "Secure",
      },
    ],
  },
];

const PRESSURE_SCENARIOS_CS: ReadonlyArray<PressureScenario> = [
  {
    id: "scenario_01_ghosting",
    sender: "Partner",
    context: "Odpoledne v pracovní den",
    message: "Proč mi neodepisuješ celé odpoledne? Děje se něco?",
    options: [
      { text: "Jsem ponořený/á do práce, mobil mám bokem. Ozvu se večer.", style: "Avoidant" },
      { text: "Promiň, nechtěl/a jsem, aby to vyznělo chladně. Jakmile skončím, volám.", style: "Anxious" },
      { text: "Nic se neděje, jen mám dnes plnou hlavu. Večer jsem tvůj/tvá.", style: "Secure" },
    ],
  },
  {
    id: "scenario_02_cancellation",
    sender: "Partner",
    context: "Hodinu před setkáním",
    message: "Promiň, dnes to nedávám. Jsem úplně vyčerpaný/á, musím to zrušit.",
    options: [
      { text: "V pořádku, aspoň si udělám vlastní večer.", style: "Avoidant" },
      { text: "Mrzí mě to. Nechceš, abych se aspoň na chvíli zastavil/a?", style: "Anxious" },
      { text: "Úplně chápu, odpočiň si. Přesuneme to na jiný den.", style: "Secure" },
    ],
  },
  {
    id: "scenario_03_jealousy",
    sender: "Partner",
    context: "Večerní zpráva",
    message: "Kámoši říkali, že tě dnes viděli ve městě s někým na kávě.",
    options: [
      { text: "Bylo to pracovní. Nevidím důvod hlásit každou kávu.", style: "Avoidant" },
      { text: "Pojďme si zavolat, nechci, abys o tom musel/a přemýšlet.", style: "Anxious" },
      { text: "Jo, potkal/a jsem známého. Klidně ti řeknu víc, nic za tím není.", style: "Secure" },
    ],
  },
  {
    id: "scenario_04_control",
    sender: "Partner",
    context: "Společný víkend",
    message: "Kdo ti dnes tolik píše? Doufám, že přede mnou nic neskrýváš.",
    options: [
      { text: "Svůj telefon si nechávám pro sebe. Nemám před tebou tajnosti.", style: "Avoidant" },
      { text: "Podívej se klidně se mnou, ať máš jistotu, že se nic neděje.", style: "Anxious" },
      { text: "Řeším jen pár věcí z práce. Odložím mobil, ať máme klid.", style: "Secure" },
    ],
  },
  {
    id: "scenario_05_distance",
    sender: "Partner",
    context: "Po náročném týdnu",
    message: "Mám pocit, že jsi poslední dny nějaký/á vzdálený/á. Je mezi námi všechno ok?",
    options: [
      { text: "Je, jen teď potřebuju trochu ticha a prostoru pro sebe.", style: "Avoidant" },
      { text: "Určitě ano — mrzí mě, jestli jsem působil/a odtažitě. Sejděme se dnes.", style: "Anxious" },
      { text: "Ano, jen na mě dolehl těžký týden. Rád/a si o tom promluvím.", style: "Secure" },
    ],
  },
];

const PRESSURE_SCENARIOS_EN: ReadonlyArray<PressureScenario> = [
  {
    id: "scenario_01_ghosting",
    sender: "Partner",
    context: "Weekday afternoon",
    message: "Why haven't you replied all afternoon? Is something wrong?",
    options: [
      { text: "I'm deep in work with my phone aside. I'll text you tonight.", style: "Avoidant" },
      { text: "Sorry, I didn't mean to seem cold. Calling you the second I finish.", style: "Anxious" },
      { text: "Nothing's wrong, just a busy head today. All yours tonight.", style: "Secure" },
    ],
  },
  {
    id: "scenario_02_cancellation",
    sender: "Partner",
    context: "An hour before meeting",
    message: "Sorry, I can't make it today. I'm exhausted and need to cancel.",
    options: [
      { text: "Alright, I'll enjoy an evening to myself.", style: "Avoidant" },
      { text: "I'm sorry to hear that. Want me to stop by for a bit?", style: "Anxious" },
      { text: "Totally get it, get some rest. We'll reschedule.", style: "Secure" },
    ],
  },
  {
    id: "scenario_03_jealousy",
    sender: "Partner",
    context: "Evening text",
    message: "Friends said they saw you having coffee with someone downtown today.",
    options: [
      { text: "It was work. I don't need to report every coffee.", style: "Avoidant" },
      { text: "Let's call — I don't want you overthinking it.", style: "Anxious" },
      { text: "Yeah, bumped into an acquaintance. Happy to tell you more, nothing behind it.", style: "Secure" },
    ],
  },
  {
    id: "scenario_04_control",
    sender: "Partner",
    context: "Weekend together",
    message: "Who's texting you so much today? Hope you're not hiding anything.",
    options: [
      { text: "I keep my phone private. I'm not hiding anything from you.", style: "Avoidant" },
      { text: "Look with me if you want, so you know nothing's going on.", style: "Anxious" },
      { text: "Just sorting a couple work things. Putting my phone away so we can relax.", style: "Secure" },
    ],
  },
  {
    id: "scenario_05_distance",
    sender: "Partner",
    context: "After a rough week",
    message: "I feel like you've been distant lately. Are we okay?",
    options: [
      { text: "We are, I just need some quiet space right now.", style: "Avoidant" },
      { text: "Of course — sorry if I seemed distant. Let's meet today.", style: "Anxious" },
      { text: "Yeah, just a heavy week catching up. Happy to talk about it.", style: "Secure" },
    ],
  },
];

export function getLocalizedPressureScenario(
  scenario: PressureScenario,
  locale: AppLocale = "sk",
): PressureScenario {
  if (locale === "sk") return scenario;
  const list = locale === "cs" ? PRESSURE_SCENARIOS_CS : PRESSURE_SCENARIOS_EN;
  return list.find((item) => item.id === scenario.id) ?? scenario;
}

export function pickPressureScenario(
  excluded: string[] = [],
  previousId?: string,
): PressureScenario {
  const alternatives = PRESSURE_SCENARIOS.filter((scenario) => scenario.id !== previousId);
  const eligible = alternatives.filter((scenario) => !excluded.includes(scenario.id));
  const pool = eligible.length ? eligible : alternatives;
  return pool[Math.floor(Math.random() * pool.length)];
}

export type PressureTestResult = {
  attachmentStyle: AttachmentResult;
  responseTime: number;
  hesitated: boolean;
  scenarioId: string;
};

export function PressureTest({
  excludeScenarioIds = [],
  onDone,
}: {
  excludeScenarioIds?: string[];
  onDone: (result: PressureTestResult) => void;
}) {
  const { palette } = useAppTheme();
  const { locale, t } = useAppLocale();
  const haptic = useHaptic();
  const hapticRef = useRef(haptic);
  useEffect(() => {
    hapticRef.current = haptic;
  }, [haptic]);
  const reduceMotion = useReducedMotion();

  const startTimeRef = useRef<number>(0);
  const lastTickRef = useRef<number>(0);

  const [scenario, setScenario] = useState(() => pickPressureScenario(excludeScenarioIds));
  const localizedScenario = getLocalizedPressureScenario(scenario, locale);
  const [showIntro, setShowIntro] = useState(true);
  const [isTyping, setIsTyping] = useState(true);
  const [timeLeft, setTimeLeft] = useState(PRESSURE_TIME_LIMIT_SECONDS);
  const [outcome, setOutcome] = useState<"answered" | "expired" | null>(null);

  useEffect(() => {
    if (showIntro) return;
    setIsTyping(true);
    const delay = reduceMotion ? 450 : PRESSURE_TYPING_DELAY_MS;
    const typingTimer = setTimeout(() => {
      setIsTyping(false);
      hapticRef.current("tap");
      const now = performance.now();
      startTimeRef.current = now;
      lastTickRef.current = now;
    }, delay);
    return () => clearTimeout(typingTimer);
  }, [reduceMotion, scenario.id, showIntro]);

  useEffect(() => {
    if (showIntro || isTyping || outcome) return;

    const interval = setInterval(() => {
      const now = performance.now();
      const elapsed = (now - startTimeRef.current) / 1000;
      const remaining = PRESSURE_TIME_LIMIT_SECONDS - elapsed;

      if (remaining <= 0) {
        clearInterval(interval);
        setOutcome("expired");
        setTimeLeft(0);
        hapticRef.current("warning");
        return;
      }

      setTimeLeft(remaining);
      if (remaining < 3.5 && now - lastTickRef.current >= 900) {
        hapticRef.current("tick");
        lastTickRef.current = now;
      }
    }, 100);

    return () => clearInterval(interval);
  }, [isTyping, outcome, scenario.id, showIntro]);

  function retry() {
    haptic("tap");
    const next = pickPressureScenario(excludeScenarioIds, scenario.id);
    setScenario(next);
    setTimeLeft(PRESSURE_TIME_LIMIT_SECONDS);
    setIsTyping(true);
    setOutcome(null);
  }

  function handleSelect(style: AttachmentResult) {
    if (outcome || isTyping) return;
    const responseTime = Math.max(0.05, (performance.now() - startTimeRef.current) / 1000);
    if (responseTime >= PRESSURE_TIME_LIMIT_SECONDS) {
      setOutcome("expired");
      setTimeLeft(0);
      haptic("warning");
      return;
    }
    setOutcome("answered");
    haptic("medium");
    onDone({
      attachmentStyle: style,
      responseTime,
      hesitated: false,
      scenarioId: scenario.id,
    });
  }

  const cardStyle = { paddingVertical: 16, gap: 20 };

  if (showIntro) {
    return (
      <View style={cardStyle}>
        <Text style={{ color: palette.accentInk, fontFamily: typography.strong, fontSize: 14 }}>
          {t("Spontánna reakcia · 3 z 3", "Spontánní reakce · 3 z 3", "Instinct check · 3 of 3")}
        </Text>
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
          {t("Ako odpovieš na správu?", "Jak odpovíš na zprávu?", "How would you reply?")}
        </Text>
        <Text
          style={{
            color: palette.mutedForeground,
            fontFamily: typography.body,
            fontSize: 15,
            lineHeight: 22,
          }}
        >
          {t(
            "Predstav si, že ti píše niekto blízky. Vyber odpoveď, ktorá ti napadne ako prvá.",
            "Představ si, že ti píše někdo blízký. Vyber odpověď, která tě napadne jako první.",
            "Picture someone close texting you. Pick the reply that comes to mind first.",
          )}
        </Text>
        <View
          style={{
            borderTopWidth: 1,
            borderBottomWidth: 1,
            borderColor: palette.border,
            paddingVertical: 14,
          }}
        >
          <Text
            style={{
              color: palette.mutedForeground,
              fontFamily: typography.body,
              fontSize: 13,
              lineHeight: 19,
            }}
          >
            {t(
              `Od zobrazenia správy máš ${PRESSURE_TIME_LIMIT_SECONDS} sekúnd. Ak čas vyprší, dostaneš inú situáciu.`,
              `Od zobrazení zprávy máš ${PRESSURE_TIME_LIMIT_SECONDS} sekund. Pokud čas vyprší, dostaneš jinou situaci.`,
              `You have ${PRESSURE_TIME_LIMIT_SECONDS} seconds once the message appears. If time runs out, you'll get a new scenario.`,
            )}
          </Text>
        </View>
        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel={t("Zobraziť správu", "Zobrazit zprávu", "Show message")}
          onPress={() => {
            haptic("tap");
            setShowIntro(false);
          }}
          style={{
            minHeight: 54,
            paddingHorizontal: 18,
            borderRadius: 16,
            backgroundColor: palette.accent,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
          }}
        >
          <Text
            style={{
              color: palette.accentForeground,
              fontSize: 16,
              fontFamily: typography.strong,
            }}
          >
            {t("Zobraziť správu", "Zobrazit zprávu", "Show message")}
          </Text>
          <ArrowRight size={18} color={palette.accentForeground} />
        </MotionPressable>
      </View>
    );
  }

  if (outcome === "expired") {
    return (
      <View style={cardStyle}>
        <View accessibilityLiveRegion="polite" style={{ gap: 8 }}>
          <Text
            accessibilityRole="header"
            style={{
              color: palette.foreground,
              fontSize: 30,
              fontFamily: typography.title,
              letterSpacing: -0.7,
              lineHeight: 34,
            }}
          >
            {t("Čas vypršal", "Čas vypršel", "Time's up")}
          </Text>
          <Text
            style={{
              color: palette.mutedForeground,
              fontFamily: typography.body,
              fontSize: 15,
              lineHeight: 22,
            }}
          >
            {t(
              "Odpoveď sa nezaznamenala. Skús inú situáciu.",
              "Odpověď se nezaznamenala. Zkus jinou situaci.",
              "No answer was recorded. Try another scenario.",
            )}
          </Text>
        </View>
        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel={t("Zobraziť inú situáciu", "Zobrazit jinou situaci", "Try another scenario")}
          onPress={retry}
          style={{
            minHeight: 54,
            paddingHorizontal: 18,
            borderRadius: 16,
            backgroundColor: palette.accent,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              color: palette.accentForeground,
              fontSize: 16,
              fontFamily: typography.strong,
            }}
          >
            {t("Zobraziť inú situáciu", "Zobrazit jinou situaci", "Try another scenario")}
          </Text>
        </MotionPressable>
      </View>
    );
  }

  const progressPercent = Math.max(
    0,
    Math.min(100, (timeLeft / PRESSURE_TIME_LIMIT_SECONDS) * 100),
  );
  const isClosingSoon = !isTyping && timeLeft < 3.5;

  return (
    <View style={{ gap: 14 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ color: palette.accentInk, fontFamily: typography.strong, fontSize: 14 }}>
            {t("Spontánna reakcia · 3 z 3", "Spontánní reakce · 3 z 3", "Instinct check · 3 of 3")}
          </Text>
          <Text style={{ color: palette.mutedForeground, fontSize: 13 }}>{localizedScenario.context}</Text>
        </View>
        <Text
          accessibilityLiveRegion="polite"
          style={{
            color: isClosingSoon ? palette.destructive : palette.mutedForeground,
            fontFamily: isClosingSoon ? typography.strong : typography.emphasis,
            fontSize: 14,
            fontVariant: ["tabular-nums"],
          }}
        >
          {isTyping
            ? t("prichádza správa…", "přichází zpráva…", "message incoming…")
            : `${Math.ceil(timeLeft)} s`}
        </Text>
      </View>

      <View
        accessibilityRole="progressbar"
        accessibilityLabel={t("Zostávajúci čas", "Zbývající čas", "Time left")}
        accessibilityValue={{
          min: 0,
          max: PRESSURE_TIME_LIMIT_SECONDS,
          now: isTyping ? PRESSURE_TIME_LIMIT_SECONDS : Math.ceil(timeLeft),
        }}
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
            width: `${isTyping ? 100 : progressPercent}%`,
            backgroundColor: isTyping
              ? palette.border
              : isClosingSoon
                ? palette.destructive
                : palette.accent,
          }}
        />
      </View>

      <View style={cardStyle}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingBottom: 12,
            borderBottomWidth: 1,
            borderBottomColor: palette.border,
          }}
        >
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: palette.foreground,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <MessageCircle size={18} color={palette.background} />
          </View>
          <View style={{ gap: 2 }}>
            <Text
              style={{ color: palette.foreground, fontSize: 15, fontFamily: typography.strong }}
            >
              {localizedScenario.sender}
            </Text>
            <Text style={{ color: palette.mutedForeground, fontSize: 12 }}>
              {isTyping
                ? t("píše správu…", "píše zprávu…", "typing…")
                : t("práve teraz", "právě teď", "just now")}
            </Text>
          </View>
        </View>

        <View style={{ minHeight: 84, justifyContent: "center" }}>
          {isTyping ? (
            <View
              style={{
                alignSelf: "flex-start",
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderRadius: Radius.md,
                backgroundColor: palette.muted,
              }}
            >
              <Text style={{ color: palette.mutedForeground, fontFamily: typography.emphasis }}>
                •••
              </Text>
            </View>
          ) : (
            <Text
              style={{
                color: palette.foreground,
                fontSize: 21,
                lineHeight: 28,
                fontFamily: typography.display,
                letterSpacing: -0.4,
              }}
            >
              „{localizedScenario.message}“
            </Text>
          )}
        </View>
      </View>

      <Text style={{ color: palette.mutedForeground, fontSize: 13 }}>
        {isTyping
          ? t("Počkaj na správu…", "Počkej na zprávu…", "Wait for the message…")
          : t("Ťuknutím odošleš vybranú odpoveď.", "Klepnutím odešleš vybranou odpověď.", "Tap to send your reply.")}
      </Text>

      <View style={{ gap: 10 }}>
        {localizedScenario.options.map((option) => (
          <Pressable
            key={option.style}
            accessibilityRole="button"
            accessibilityState={{ disabled: isTyping || outcome === "answered" }}
            disabled={isTyping || outcome === "answered"}
            onPress={() => handleSelect(option.style)}
            style={({ pressed }) => ({
              minHeight: 62,
              padding: 16,
              borderRadius: 18,
              borderCurve: "continuous",
              borderWidth: 1,
              borderColor: palette.border,
              backgroundColor: pressed ? palette.muted : palette.card,
              justifyContent: "center",
              opacity: isTyping || outcome === "answered" ? 0.45 : 1,
            })}
          >
            <Text
              style={{
                color: palette.foreground,
                fontSize: 15,
                lineHeight: 21,
                fontFamily: typography.strong,
              }}
            >
              {option.text}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
