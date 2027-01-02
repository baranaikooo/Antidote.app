import { illustration, Radius } from "@/theme";
import * as AppleAuthentication from "expo-apple-authentication";
import { Link } from "expo-router";
import { Check, Moon, Sun } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeInUp, ReduceMotion, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { G, Path } from "react-native-svg";
import { AntidoteLogo } from "@/components/antidote-logo";
import { MotionPressable } from "@/components/motion-pressable";
import { useAuth } from "@/lib/auth-context";
import { useHaptic } from "@/lib/haptics";
import { useAppLocale } from "@/lib/locale-context";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";

const OPTIONS = [
  { value: "travel", label: "Cestovania" },
  { value: "love", label: "Šance zamilovať\u00a0sa" },
] as const;

const entering = FadeInUp.duration(270).reduceMotion(ReduceMotion.System);

function ChoiceDrawing({ travel, compact }: { travel: boolean; compact: boolean }) {
  return (
    <Svg width="100%" height={compact ? 76 : 108} viewBox="0 0 154 112" accessible={false}>
      <G
        stroke={illustration.ink}
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      >
        {travel ? (
          <>
            <Path d="M3 92C50 114 53 73 35 81S41 111 75 78" strokeDasharray="5 6" strokeWidth={2} />
            <Path d="M18 45L137 13L96 95L70 67L53 79L54 56Z" fill="#fff9e9" />
            <Path d="M54 56L137 13L66 62L53 79Z" fill="#60bf99" />
            <Path d="M66 62L70 67M24 24L33 31M45 15L46 24" />
            <Path d="M86 56Q90 62 96 57" strokeWidth={2.5} />
            <Path d="M84 49L85 51M98 48L99 50" strokeWidth={4} />
          </>
        ) : (
          <>
            <Path
              d="M75 100C60 86 13 64 25 32C34 8 61 12 74 35C90 -3 133 12 127 45C123 67 95 89 75 100Z"
              fill="#ff6058"
            />
            <Path d="M36 40Q37 30 47 28" stroke="#fff4e3" strokeWidth={5} />
            <Path d="M59 51L60 55M87 49L88 53" strokeWidth={5} />
            <Path d="M67 60Q76 73 85 59M8 52L15 51M16 71L23 66M134 61L143 65M128 74L134 82" />
          </>
        )}
      </G>
    </Svg>
  );
}

function GoogleMark() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      <Path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
      />
      <Path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <Path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <Path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </Svg>
  );
}

export function LandingScreen() {
  const { palette, isDark, toggleTheme } = useAppTheme();
  const { t } = useAppLocale();
  const { signInWithGoogle, signInWithApple, signingIn, authError } = useAuth();
  const haptic = useHaptic();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const compact = width < 360 || height < 700;
  const stackChoices = width < 300 || fontScale > 1.2;
  const stackFooter = width < 320 || fontScale >= 1.5;
  const [choice, setChoice] = useState<(typeof OPTIONS)[number]["value"] | null>(null);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [returning, setReturning] = useState(false);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    if (process.env.EXPO_OS === "ios") {
      void AppleAuthentication.isAvailableAsync()
        .then(setAppleAvailable)
        .catch(() => {});
    }
  }, []);

  const headlineSize = Math.max(34, Math.min(58, width * 0.113));
  const gap = Math.max(20, Math.min(40, height * 0.04));
  const reducedMotion = useReducedMotion();

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: palette.background,
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
      }}
    >
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: 20,
          paddingBottom: 20,
          paddingLeft: Math.max(insets.left, 20),
          paddingRight: Math.max(insets.right, 20),
        }}
      >
      <View
        style={{
          width: "100%",
          flex: 1,
          justifyContent: "space-between",
          gap,
        }}
      >
        <View
          style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
        >
          <View>
            <AntidoteLogo size={32} />
            <Text
              style={{
                marginLeft: 44,
                color: palette.accentInk,
                fontFamily: typography.emphasis,
                fontSize: 15,
              }}
            >
              {t("Maj to pod kontrolou.", "Měj to pod kontrolou.", "Stay in control.")}
            </Text>
          </View>
          <MotionPressable
            onPress={() => {
              haptic("tick");
              toggleTheme();
            }}
            accessibilityLabel={
              isDark
                ? t(
                    "Prepnúť na svetlý vzhľad",
                    "Přepnout na světlý vzhled",
                    "Switch to light theme",
                  )
                : t(
                    "Prepnúť na tmavý vzhľad",
                    "Přepnout na tmavý vzhled",
                    "Switch to dark theme",
                  )
            }
            accessibilityRole="button"
            style={{
              width: 48,
              height: 48,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {isDark ? (
              <Sun size={18} color={palette.foreground} />
            ) : (
              <Moon size={18} color={palette.foreground} />
            )}
          </MotionPressable>
        </View>

        <View style={{ gap }}>
          <View style={{ gap: 14 }}>
            <Text
              accessibilityRole="header"
              style={{
                color: palette.foreground,
                fontSize: headlineSize,
                lineHeight: headlineSize * 1.06,
                fontFamily: typography.title,
                letterSpacing: -headlineSize * 0.04,
              }}
            >
              {t("Čoho sa na rok", "Čeho se na rok", "What would you")}
              {"\n"}
              <Text style={{ color: palette.accentInk }}>
                {t("vzdáš?", "vzdáš?", "give up for a year?")}
              </Text>
            </Text>
            <Text
              style={{ color: palette.mutedForeground, fontFamily: typography.body, fontSize: 17 }}
            >
              {t(
                "Vyber si na skúšku. Odpoveď sa neuloží.",
                "Vyber si na zkoušku. Odpověď se neuloží.",
                "Try picking one. Your answer is not saved.",
              )}
            </Text>
          </View>
          <View
            style={{ flexDirection: stackChoices ? "column" : "row", gap: 12 }}
            accessibilityRole="radiogroup"
            accessibilityLabel={t("Vyber si odpoveď", "Vyber si odpověď", "Choose an answer")}
          >
            {OPTIONS.map(({ value, label }) => {
              const localizedLabel =
                value === "travel"
                  ? t(label, "Cestování", "Travel")
                  : t(label, "Šance zamilovat\u00a0se", "A chance at love");
              const selected = choice === value;
              const travel = value === "travel";
              return (
                <MotionPressable
                  key={value}
                  onPress={() => {
                    if (selected) return;
                    haptic("tick");
                    setChoice(value);
                  }}
                  accessibilityRole="radio"
                  accessibilityLabel={localizedLabel}
                  accessibilityState={{ checked: selected }}
                  style={{
                    flex: stackChoices ? undefined : 1,
                    paddingVertical: compact ? 12 : 20,
                    paddingHorizontal: 10,
                    gap: 10,
                    borderRadius: Radius.xl,
                    borderCurve: "continuous",
                    backgroundColor: travel ? illustration.mint : illustration.peach,
                    borderWidth: selected ? 2.5 : 1.5,
                    borderColor: selected ? illustration.ink : "transparent",
                    transform: [{ scale: choice && !selected ? 0.97 : 1 }],
                  }}
                >
                  <ChoiceDrawing travel={travel} compact={compact} />
                  <Text
                    style={{
                      color: illustration.ink,
                      fontSize: compact ? 16 : 19,
                      textAlign: "center",
                      fontFamily: typography.title,
                    }}
                  >
                    {localizedLabel}
                  </Text>
                  {selected && (
                    <Animated.View
                      entering={entering}
                      style={{
                        position: "absolute",
                        left: 8,
                        top: 8,
                        padding: 5,
                        borderRadius: 16,
                        backgroundColor: illustration.ink,
                      }}
                    >
                      <Check size={18} color="#fff" />
                    </Animated.View>
                  )}
                </MotionPressable>
              );
            })}
          </View>

          {authError && (
            <Text
              selectable
              accessibilityLiveRegion="polite"
              style={{ color: palette.destructive, fontSize: 13 }}
            >
              {authError}
            </Text>
          )}
          {!choice && !returning ? (
            <View style={{ gap: 8, alignItems: "center" }}>
              <Text
                style={{
                  textAlign: "center",
                  color: palette.mutedForeground,
                  fontFamily: typography.body,
                  fontSize: 16,
                  lineHeight: 23,
                }}
              >
                {t(
                  "Každý rozhovor začnete hlasovou odpoveďou na tú istú otázku.",
                  "Každý rozhovor začnete hlasovou odpovědí na stejnou otázku.",
                  "Every conversation starts with a voice reply to the same question.",
                )}
              </Text>
              <MotionPressable
                accessibilityRole="button"
                onPress={() => setReturning(true)}
                style={{ minHeight: 48, paddingHorizontal: 20, justifyContent: "center" }}
              >
                <Text
                  style={{ color: palette.accentInk, fontFamily: typography.strong, fontSize: 16 }}
                >
                  {t("Už mám účet", "Už mám účet", "I already have an account")}
                </Text>
              </MotionPressable>
            </View>
          ) : (
            <Animated.View
              entering={entering}
              onLayout={() => scroll.current?.scrollToEnd({ animated: !reducedMotion })}
              style={{ gap: 10 }}
            >
              <Text
                accessibilityLiveRegion="polite"
                style={{
                  color: palette.foreground,
                  fontFamily: typography.strong,
                  fontSize: 16,
                  lineHeight: 20,
                  textAlign: "center",
                }}
              >
                {choice
                  ? t(
                      "Zoznamovanie bez hádania.",
                      "Seznamování bez hádání.",
                      "Dating without guesswork.",
                    )
                  : t(
                      "Vitaj späť v Antidote.",
                      "Vítej zpět v Antidote.",
                      "Welcome back to Antidote.",
                    )}
              </Text>
              {choice && (
                <Text
                  style={{
                    color: palette.mutedForeground,
                    fontFamily: typography.body,
                    fontSize: 15,
                    lineHeight: 21,
                    textAlign: "center",
                  }}
                >
                  {t(
                    "Krátky dotazník, najviac 3 profily denne a každý rozhovor začne hlasom.",
                    "Krátký dotazník, nejvýše 3 profily denně a každý rozhovor začne hlasem.",
                    "A short questionnaire, up to 3 profiles a day, and every chat starts with voice.",
                  )}
                </Text>
              )}
              <MotionPressable
                onPress={() => {
                  haptic("medium");
                  void signInWithGoogle();
                }}
                disabled={signingIn}
                accessibilityRole="button"
                accessibilityLabel={t(
                  "Pokračovať cez Google",
                  "Pokračovat přes Google",
                  "Continue with Google",
                )}
                accessibilityState={{ disabled: signingIn, busy: signingIn }}
                style={{
                  minHeight: 56,
                  borderRadius: 16,
                  borderWidth: 1.5,
                  borderColor: palette.inkBorder,
                  backgroundColor: palette.foreground,
                  alignItems: "center",
                  justifyContent: "center",
                  flexDirection: "row",
                  gap: 12,
                  paddingHorizontal: 20,
                  opacity: signingIn ? 0.4 : 1,
                }}
              >
                {signingIn ? (
                  <ActivityIndicator color={palette.background} />
                ) : (
                  <>
                    <GoogleMark />
                    <Text
                      style={{
                        color: palette.background,
                        fontSize: 16,
                        fontFamily: typography.emphasis,
                      }}
                    >
                      {t(
                        "Pokračovať cez Google",
                        "Pokračovat přes Google",
                        "Continue with Google",
                      )}
                    </Text>
                  </>
                )}
              </MotionPressable>
              {appleAvailable && (
                <View
                  pointerEvents={signingIn ? "none" : "auto"}
                  accessibilityElementsHidden={signingIn}
                >
                  <AppleAuthentication.AppleAuthenticationButton
                    buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                    buttonStyle={
                      isDark
                        ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                        : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
                    }
                    cornerRadius={16}
                    style={{ height: 56 }}
                    onPress={() => void signInWithApple()}
                  />
                </View>
              )}
            </Animated.View>
          )}
        </View>

        <View
          style={{
            flexDirection: stackFooter ? "column" : "row",
            marginTop: gap,
            flexWrap: stackFooter ? "nowrap" : "wrap",
            justifyContent: "center",
            alignItems: "center",
            gap: stackFooter ? 2 : 10,
            width: "100%",
          }}
        >
          <Link href="/legal/privacy" asChild>
            <MotionPressable
              accessibilityRole="link"
              style={{
                minHeight: 48,
                maxWidth: "100%",
                justifyContent: "center",
                alignItems: "center",
                paddingHorizontal: 8,
              }}
            >
              <Text
                style={{
                  color: palette.mutedForeground,
                  fontFamily: typography.body,
                  fontSize: 13,
                  textAlign: "center",
                  textDecorationLine: "underline",
                  flexShrink: 1,
                }}
              >
                {t("Ochrana súkromia", "Ochrana soukromí", "Privacy policy")}
              </Text>
            </MotionPressable>
          </Link>
          {!stackFooter && (
            <Text accessible={false} style={{ color: palette.mutedForeground }}>
              ·
            </Text>
          )}
          <Link href="/legal/terms" asChild>
            <MotionPressable
              accessibilityRole="link"
              style={{
                minHeight: 48,
                maxWidth: "100%",
                justifyContent: "center",
                alignItems: "center",
                paddingHorizontal: 8,
              }}
            >
              <Text
                style={{
                  color: palette.mutedForeground,
                  fontFamily: typography.body,
                  fontSize: 13,
                  textAlign: "center",
                  textDecorationLine: "underline",
                  flexShrink: 1,
                }}
              >
                {t("Podmienky", "Podmínky", "Terms")}
              </Text>
            </MotionPressable>
          </Link>
        </View>
      </View>
      </ScrollView>
    </View>
  );
}
