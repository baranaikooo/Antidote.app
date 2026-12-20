import React, { useEffect, useRef, useState } from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import Animated, {
  FadeInDown,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { dilemmas, type Game, type useGuessGame } from "@/lib/guess-game";
import { useAppLocale } from "@/lib/locale-context";
import { useAppTheme } from "@/lib/theme-context";
import { useHaptic } from "@/lib/haptics";
import { illustration, Radius } from "@/theme";
import { typography } from "@/typography";
import { ThreadAction } from "./thread-shared-question";
import { ResonanceAvatar } from "./resonance-avatar";
import { MotionPressable } from "./motion-pressable";
import { ChoiceArt, GuessPair } from "./guess-art";

type Players = { name: string; me: string; myId: string; partnerId: string };
type Controls = ReturnType<typeof useGuessGame>;
const labels = {
  idle: "Odhadni ma",
  sent: "Pozvánka odoslaná",
  invited: "Pozvánka do hry",
  play: "Pokračovať v hre",
  waiting: "Čakáš na odpovede",
  done: "Pozrieť výsledky",
};
const enter = FadeInDown.duration(230).reduceMotion(ReduceMotion.System);
const title = { fontFamily: typography.title, fontSize: 36, lineHeight: 39, letterSpacing: -1.1 };
const body = { fontFamily: typography.body, fontSize: 17, lineHeight: 24 };

function QuietAction({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { palette } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{ minHeight: 46, justifyContent: "center", paddingHorizontal: 6, alignSelf: "center" }}
    >
      <Text
        style={{ fontFamily: typography.emphasis, fontSize: 15, color: palette.mutedForeground }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function GameNotice({
  controls,
  open,
  quiet,
  seen,
}: {
  controls: Controls;
  open: () => void;
  quiet: boolean;
  seen: boolean;
}) {
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
  const { game, act, busy, failed } = controls;
  if (!game) return null;
  const localizedLabels = {
    idle: t(labels.idle, "Odhadni mě", "Guess me"),
    sent: t(labels.sent, "Pozvánka odeslána", "Invite sent"),
    invited: t(labels.invited, "Pozvánka do hry", "Game invite"),
    play: t(labels.play, "Pokračovat ve hře", "Continue game"),
    waiting: t(labels.waiting, "Čekáš na odpovědi", "Waiting for replies"),
    done: t(labels.done, "Zobrazit výsledky", "View results"),
  };
  const proposal = game.phase === "idle" || (game.phase === "done" && seen);
  if (proposal && (!game.suggest || !quiet)) return null;
  return (
    <Animated.View entering={enter} style={{ paddingVertical: 6 }}>
      <MotionPressable
        accessibilityRole="button"
        onPress={open}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          padding: 14,
          borderRadius: 24,
          backgroundColor: palette.butter,
        }}
      >
        <View style={{ width: "33%" }}>
          <GuessPair height={80} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text
            style={{
              fontFamily: typography.title,
              color: palette.butterForeground,
              fontSize: 22,
              letterSpacing: -0.6,
            }}
          >
            {proposal ? localizedLabels.idle : localizedLabels[game.phase]}
          </Text>
          <Text
            style={{ fontFamily: typography.body, color: palette.butterForeground, fontSize: 15 }}
          >
            {proposal
              ? t("Ako dobre sa už poznáte?", "Jak dobře se už znáte?", "How well do you know each other?")
              : t("Odhadni ma · 3 otázky", "Odhadni mě · 3 otázky", "Guess me · 3 questions")}
          </Text>
        </View>
        <Text style={{ color: palette.butterForeground, fontSize: 23 }}>→</Text>
      </MotionPressable>
      {proposal && (
        <QuietAction
          disabled={busy}
          onPress={() => act("dismiss")}
          label={t("Možno neskôr", "Možná později", "Maybe later")}
        />
      )}
      {failed && (
        <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
          {t("Zmenu sa nepodarilo uložiť.", "Změnu se nepodařilo uložit.", "Could not save change.")}
        </Text>
      )}
    </Animated.View>
  );
}

// Review and reveal use the same positions so each prediction stays beside its author.
function Answers({
  game,
  name,
  own,
  other,
}: {
  game: Game;
  name: string;
  own: string;
  other?: string;
}) {
  const { palette } = useAppTheme();
  const { locale, t } = useAppLocale();
  const { fontScale, width } = useWindowDimensions();
  const skItems = dilemmas(game, "sk");
  return (
    <View style={{ gap: 20 }}>
      {dilemmas(game, locale).map(([prompt, ...options], i) => {
        const j = 2 * i;
        const same = other && own[j] === other[j];
        return (
          <View key={skItems[i][0]} style={{ gap: 9 }}>
            <Text
              style={{ fontFamily: typography.display, color: palette.foreground, fontSize: 20 }}
            >
              <Text style={{ color: palette.accentInk }}>{i + 1}. </Text>
              {prompt}
            </Text>
            <View
              style={{ flexDirection: fontScale > 1.3 || width < 330 ? "column" : "row", gap: 8 }}
            >
              {[own, other].map((picks, k) => {
                const target = k === 0 ? other : own;
                const answer = picks?.[j] ?? own[j + 1];
                const correct = target && picks && target[j] === picks[j + 1];
                return (
                  <View
                    key={k}
                    style={{
                      flexGrow: 1,
                      flexBasis: fontScale > 1.3 || width < 330 ? "auto" : 0,
                      padding: 13,
                      gap: 4,
                      borderRadius: 17,
                      backgroundColor: answer === "0" ? illustration.mint : illustration.peach,
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: typography.emphasis,
                        color: illustration.ink,
                        fontSize: 14,
                      }}
                    >
                      {k === 0 ? t("Ty", "Ty", "You") : other ? name : t("Tvoj tip", "Tvůj tip", "Your guess")}
                    </Text>
                    <Text
                      style={{
                        fontFamily: typography.title,
                        color: illustration.ink,
                        fontSize: 18,
                      }}
                    >
                      {options[Number(answer)]}
                    </Text>
                    {other && picks && (
                      <Text
                        style={{
                          fontFamily: typography.body,
                          color: illustration.ink,
                          fontSize: 14,
                        }}
                      >
                        {t("Tip", "Tip", "Guess")} · {options[Number(picks[j + 1])]}
                        {correct ? " ✓" : ""}
                      </Text>
                    )}
                  </View>
                );
              })}
            </View>
            {same && (
              <Text style={{ fontFamily: typography.emphasis, color: palette.accentInk }}>
                {t("Tu sa zhodnete.", "Tady se shodnete.", "You agree on this one.")}
              </Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

function Results({
  game,
  name,
  me,
  myId,
  partnerId,
  seen,
}: Players & { game: Game; seen: boolean }) {
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
  const haptic = useHaptic();
  const turn = useSharedValue(0);
  const own = game.own!;
  const other = game.other!;
  const matches = [0, 2, 4].some((i) => own[i] === other[i]);
  useEffect(() => {
    turn.set(withTiming(1, { duration: 360, reduceMotion: ReduceMotion.System }));
    if (!seen) haptic(matches ? "success" : "medium");
  }, [turn, haptic, matches, seen]);
  const reveal = useAnimatedStyle(() => ({
    transform: [{ perspective: 900 }, { rotateY: (1 - turn.get()) * 80 + "deg" }],
  }));
  const meet = useAnimatedStyle(() => ({
    transform: [{ translateX: matches ? -16 * turn.get() : 0 }],
  }));
  return (
    <Animated.View style={[{ gap: 20, paddingVertical: 10 }, reveal]}>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <ResonanceAvatar name={me} seed={myId} size={44} />
        <Animated.View style={meet}>
          <ResonanceAvatar name={name} seed={partnerId} size={44} />
        </Animated.View>
        <Text
          style={{ flex: 1, fontSize: 26, fontFamily: typography.title, color: palette.foreground }}
        >
          {t("Tak čo, ", "Tak co, ", "So, ")}
          <Text style={{ color: palette.accentInk }}>{t("vyšlo to?", "vyšlo to?", "did you nail it?")}</Text>
        </Text>
      </View>
      <Answers game={game} name={name} own={own} other={other} />
    </Animated.View>
  );
}

function Choices({
  game,
  controls,
  name,
  me,
  myId,
  partnerId,
}: Players & { game: Game; controls: Controls }) {
  const { bits, setBits } = controls;
  const { palette } = useAppTheme();
  const { locale, t } = useAppLocale();
  const { width, height, fontScale } = useWindowDimensions();
  const stack = width < 340 || fontScale > 1.25;
  const haptic = useHaptic();
  const index = Math.min(2, Math.floor(bits.length / 2));
  const [prompt, ...options] = dilemmas(game, locale)[index];
  const [, ...artKeys] = dilemmas(game, "sk")[index];
  const tip = bits.length % 2 === 1;
  const split = prompt.lastIndexOf(". ") + 1;
  return (
    <>
      <View style={{ flexDirection: "row", gap: 6, marginTop: 8 }}>
        {[0, 1, 2].map((n) => (
          <View
            key={n}
            style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: palette.border }}
          >
            <View
              style={{
                height: 5,
                borderRadius: 3,
                backgroundColor: palette.accent,
                width:
                  n < index || bits.length === 6
                    ? "100%"
                    : n === index
                      ? tip
                        ? "75%"
                        : "40%"
                      : "0%",
              }}
            />
          </View>
        ))}
      </View>
      {bits.length === 6 ? (
        <Animated.View entering={enter} style={{ gap: 22, paddingTop: 10 }}>
          <Text style={{ ...title, color: palette.foreground }}>
            {t("Tvoje voľby ", "Tvé volby ", "Your choices ")}
            <Text style={{ color: palette.accentInk }}>{t("a tipy", "a tipy", "& guesses")}</Text>
          </Text>
          <Answers game={game} name={name} own={bits} />
          <ThreadAction
            primary
            fullWidth
            label={t("Odoslať odpovede", "Odeslat odpovědi", "Submit answers")}
            disabled={controls.busy}
            onPress={() => {
              haptic("medium");
              controls.act("submit", bits);
            }}
          />
        </Animated.View>
      ) : (
        <Animated.View entering={enter} key={index} style={{ gap: 20, paddingTop: 16 }}>
          <Text
            style={{ fontFamily: typography.strong, color: palette.mutedForeground, fontSize: 15 }}
          >
            {t(`Otázka ${index + 1} z 3`, `Otázka ${index + 1} z 3`, `Question ${index + 1} of 3`)}
          </Text>
          <Text
            accessibilityLiveRegion="polite"
            style={{ ...title, color: palette.foreground, fontSize: width < 360 ? 31 : 36 }}
          >
            {split ? (
              <>
                {prompt.slice(0, split)}
                {"\n"}
                <Text style={{ color: palette.accentInk }}>{prompt.slice(split).trim()}</Text>
              </>
            ) : (
              prompt
            )}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <ResonanceAvatar name={tip ? name : me} seed={tip ? partnerId : myId} size={36} />
            <Text
              accessibilityLiveRegion="polite"
              style={{
                flex: 1,
                fontFamily: typography.emphasis,
                fontSize: 18,
                color: palette.foreground,
              }}
            >
              {tip
                ? t(
                    `Čo podľa teba vyberie ${name}?`,
                    `Co podle tebe vybere ${name}?`,
                    `What do you think ${name} picks?`,
                  )
                : t("Čo si vyberáš ty?", "Co si vybíráš ty?", "What do you pick?")}
            </Text>
          </View>
          <View style={{ flexDirection: stack ? "column" : "row", gap: 12, alignItems: "stretch" }}>
            {options.map((label, i) => {
              const picked = tip && Number(bits[bits.length - 1]) === i;
              return (
                <MotionPressable
                  key={bits.length + label}
                  accessibilityRole="button"
                  onPress={() => {
                    haptic("tick");
                    setBits(bits + i);
                  }}
                  style={{
                    flexGrow: 1,
                    flexBasis: stack ? "auto" : 0,
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 12,
                    minHeight: stack ? 106 : Math.min(height * 0.28, 242),
                    paddingHorizontal: 12,
                    paddingVertical: 20,
                    borderRadius: Radius.xl,
                    backgroundColor: i === 0 ? illustration.mint : illustration.peach,
                  }}
                >
                  <View style={{ width: stack ? 100 : "100%" }}>
                    <ChoiceArt
                      label={artKeys[i]}
                      right={i === 1}
                      height={stack ? 72 : Math.min(126, width * 0.26)}
                    />
                  </View>
                  <Text
                    style={{
                      fontFamily: typography.title,
                      fontSize: 21,
                      color: illustration.ink,
                      textAlign: "center",
                      letterSpacing: -0.5,
                    }}
                  >
                    {label}
                  </Text>
                  {picked && (
                    <View
                      style={{
                        position: "absolute",
                        top: -9,
                        right: 9,
                        paddingVertical: 4,
                        paddingHorizontal: 12,
                        borderRadius: 12,
                        backgroundColor: illustration.ink,
                        transform: [{ rotate: "5deg" }],
                      }}
                    >
                      <Text style={{ fontFamily: typography.strong, color: "#fff8e6" }}>
                        {t("Ty", "Ty", "You")}
                      </Text>
                    </View>
                  )}
                </MotionPressable>
              );
            })}
          </View>
          <Text
            style={{ ...body, fontSize: 15, color: palette.mutedForeground, textAlign: "center" }}
          >
            {tip
              ? t("Pokojne môžete vybrať to isté.", "Klidně můžete vybrat totéž.", "It's fine to pick the same one.")
              : t("V ďalšom kroku príde na rad tvoj tip.", "V dalším kroku přijde na řadu tvůj tip.", "Next up is your guess for them.")}
          </Text>
        </Animated.View>
      )}
      {bits.length > 0 && (
        <QuietAction
          label={t("Späť o krok", "Zpět o krok", "Step back")}
          disabled={controls.busy}
          onPress={() => setBits(bits.slice(0, -1))}
        />
      )}
    </>
  );
}

export function GamePanel({
  controls,
  name,
  me,
  seen,
  close,
  myId,
  partnerId,
}: Players & { controls: Controls; seen: boolean; close: () => void }) {
  const { game, act, failed, busy, refresh } = controls;
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
  const { height } = useWindowDimensions();
  const haptic = useHaptic();
  const [confirm, setConfirm] = useState(false);
  const [review, setReview] = useState(false);
  const localizedLabels = {
    idle: t(labels.idle, "Odhadni mě", "Guess me"),
    sent: t(labels.sent, "Pozvánka odeslána", "Invite sent"),
    invited: t(labels.invited, "Pozvánka do hry", "Game invite"),
    play: t(labels.play, "Pokračovat ve hře", "Continue game"),
    waiting: t(labels.waiting, "Čekáš na odpovědi", "Waiting for replies"),
    done: t(labels.done, "Zobrazit výsledky", "View results"),
  };
  const initial = useRef(game?.phase);
  useEffect(() => {
    if (game?.phase === "idle" && initial.current && initial.current !== "idle") close();
  }, [game?.phase, close]);
  if (!game)
    return failed ? (
      <ThreadAction
        label={t("Načítať hru znova", "Načíst hru znovu", "Reload game")}
        onPress={() => void refresh()}
      />
    ) : (
      <Text style={{ ...body, color: palette.foreground }}>
        {t("Načítavam hru…", "Načítám hru…", "Loading game…")}
      </Text>
    );
  const phase = game.phase;
  const result =
    phase === "done" &&
    (!seen || review || initial.current === "waiting" || initial.current === "play");
  const players = { name, me, myId, partnerId };
  const intro = phase === "idle" || phase === "invited" || phase === "done";
  return (
    <>
      {failed && (
        <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
          {t(
            "Hru sa nepodarilo aktualizovať. Skús to znova.",
            "Hru se nepodařilo aktualizovat. Zkus to znovu.",
            "Could not update game. Try again.",
          )}
        </Text>
      )}
      {result ? (
        <>
          <Results game={game} seen={seen} {...players} />
          <ThreadAction
            label={t("Späť do rozhovoru", "Zpět do rozhovoru", "Back to chat")}
            primary
            fullWidth
            onPress={close}
          />
        </>
      ) : phase === "play" ? (
        <Choices game={game} controls={controls} {...players} />
      ) : (
        <Animated.View entering={enter} key={phase} style={{ gap: 20, paddingTop: 12 }}>
          <View
            style={{ backgroundColor: illustration.mint, borderRadius: 32, paddingVertical: 20 }}
          >
            <GuessPair height={Math.min(225, height * 0.25)} />
          </View>
          <Text style={{ ...title, color: palette.foreground }}>
            {phase === "invited" ? (
              t(
                `${name} ťa pozýva do hry`,
                `${name} tě zve do hry`,
                `${name} invited you to play`,
              )
            ) : intro ? (
              <>
                {t("Ako dobre sa už ", "Jak dobře se už ", "How well do you ")}
                <Text style={{ color: palette.accentInk }}>
                  {t("poznáte?", "znáte?", "know each other?")}
                </Text>
              </>
            ) : (
              localizedLabels[phase]
            )}
          </Text>
          <Text style={{ ...body, color: palette.mutedForeground }}>
            {intro
              ? t(
                  "Tri otázky pre vás dvoch. Najprv si vyber za seba, potom skús uhádnuť voľbu druhej osoby. Karty otočíme, keď odpoviete obaja.",
                  "Tři otázky pro vás dva. Nejdřív si vyber za sebe, pak zkus uhodnout volbu druhé osoby. Karty otočíme, až odpovíte oba.",
                  "Three questions for both of you. First pick for yourself, then guess what they chose. Cards flip once you both answer.",
                )
              : phase === "sent"
                ? t(
                    "Hra sa začne po prijatí pozvánky.",
                    "Hra začne po přijetí pozvánky.",
                    "The game starts once the invite is accepted.",
                  )
                : t(
                    "Tvoje odpovede sú uložené. Výsledky sa zobrazia, keď odpoviete obaja.",
                    "Tvé odpovědi jsou uložené. Výsledky se zobrazí, až odpovíte oba.",
                    "Your answers are saved. Results appear once you both reply.",
                  )}
          </Text>
          {intro ? (
            <ThreadAction
              primary
              fullWidth
              disabled={busy}
              label={
                phase === "invited"
                  ? t("Prijať pozvánku", "Přijmout pozvánku", "Accept invite")
                  : t("Poslať pozvánku", "Poslat pozvánku", "Send invite")
              }
              onPress={() => {
                haptic();
                act(phase === "invited" ? "accept" : "invite");
              }}
            />
          ) : (
            <ThreadAction
              primary
              fullWidth
              label={t("Späť do rozhovoru", "Zpět do rozhovoru", "Back to chat")}
              onPress={close}
            />
          )}
          {phase === "invited" && (
            <QuietAction
              disabled={busy}
              label={t("Odmietnuť", "Odmítnout", "Decline")}
              onPress={() => act("decline")}
            />
          )}
          {phase === "done" && (
            <QuietAction
              label={t("Posledné výsledky", "Poslední výsledky", "Last results")}
              onPress={() => setReview(true)}
            />
          )}
        </Animated.View>
      )}
      {!intro && (
        <QuietAction
          disabled={busy}
          label={
            confirm
              ? t("Potvrdiť zrušenie", "Potvrdit zrušení", "Confirm cancel")
              : phase === "sent"
                ? t("Stiahnuť pozvánku", "Stáhnout pozvánku", "Withdraw invite")
                : t("Zrušiť hru", "Zrušit hru", "Cancel game")
          }
          onPress={() => (confirm ? act("cancel") : setConfirm(true))}
        />
      )}
    </>
  );
}
