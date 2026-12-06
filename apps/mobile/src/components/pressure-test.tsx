import { ArrowRight, MessageCircle } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { MotionPressable } from "@/components/motion-pressable";
import { useHaptic } from "@/lib/haptics";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";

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

export function pickPressureScenario(excluded: string[] = [], previousId?: string): PressureScenario {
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
  const haptic = useHaptic();
  const hapticRef = useRef(haptic);
  useEffect(() => {
    hapticRef.current = haptic;
  }, [haptic]);
  const reduceMotion = useReducedMotion();

  const startTimeRef = useRef<number>(0);
  const lastTickRef = useRef<number>(0);

  const [scenario, setScenario] = useState(() => pickPressureScenario(excludeScenarioIds));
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

  const cardStyle = {
    borderRadius: 24,
    padding: 20,
    gap: 16,
    backgroundColor: palette.card,
    borderWidth: 1,
    borderColor: palette.inkBorder,
    boxShadow: "0 2px 0 #0001",
  };

  if (showIntro) {
    return (
      <View style={cardStyle}>
        <Text style={{ color: palette.accentInk, fontFamily: typography.strong, fontSize: 14 }}>
          Spontánna reakcia · 3 z 3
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
          Ako odpovieš na správu?
        </Text>
        <Text
          style={{
            color: palette.mutedForeground,
            fontFamily: typography.body,
            fontSize: 15,
            lineHeight: 22,
          }}
        >
          Prečítaš si správu z bežnej situácie vo vzťahu. Vyber odpoveď, ktorú by si poslal/a ako
          prvú. Žiadna nie je správna ani nesprávna.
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
            Od zobrazenia správy máš {PRESSURE_TIME_LIMIT_SECONDS} sekúnd. Ak čas vyprší, dostaneš
            inú situáciu.
          </Text>
        </View>
        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel="Zobraziť správu"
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
            Zobraziť správu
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
            Čas vypršal
          </Text>
          <Text
            style={{
              color: palette.mutedForeground,
              fontFamily: typography.body,
              fontSize: 15,
              lineHeight: 22,
            }}
          >
            Odpoveď sa nezaznamenala. Skús inú situáciu.
          </Text>
        </View>
        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel="Zobraziť inú situáciu"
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
            Zobraziť inú situáciu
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
            Spontánna reakcia · 3 z 3
          </Text>
          <Text style={{ color: palette.mutedForeground, fontSize: 13 }}>{scenario.context}</Text>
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
          {isTyping ? "prichádza správa…" : `${Math.ceil(timeLeft)} s`}
        </Text>
      </View>

      <View
        accessibilityRole="progressbar"
        accessibilityLabel="Zostávajúci čas"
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
            <Text style={{ color: palette.foreground, fontSize: 15, fontFamily: typography.strong }}>
              {scenario.sender}
            </Text>
            <Text style={{ color: palette.mutedForeground, fontSize: 12 }}>
              {isTyping ? "píše správu…" : "práve teraz"}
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
                borderRadius: 14,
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
              „{scenario.message}“
            </Text>
          )}
        </View>
      </View>

      <Text style={{ color: palette.mutedForeground, fontSize: 13 }}>
        {isTyping ? "Počkaj na správu…" : "Ťuknutím odošleš vybranú odpoveď."}
      </Text>

      <View style={{ gap: 10 }}>
        {scenario.options.map((option) => (
          <Pressable
            key={option.style}
            accessibilityRole="button"
            accessibilityState={{ disabled: isTyping || outcome === "answered" }}
            disabled={isTyping || outcome === "answered"}
            onPress={() => handleSelect(option.style)}
            style={({ pressed }) => ({
              minHeight: 62,
              padding: 16,
              borderRadius: 20,
              borderWidth: 1,
              borderColor: pressed ? palette.accent : palette.inkBorder,
              backgroundColor: pressed ? palette.secondary : palette.card,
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
