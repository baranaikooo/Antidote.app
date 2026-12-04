import * as AppleAuthentication from "expo-apple-authentication";
import { Link } from "expo-router";
import { Check, Compass, Heart, Moon, Sun } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, { FadeInUp, ReduceMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { AntidoteLogo } from "@/components/antidote-logo";
import { useAuth } from "@/lib/auth-context";
import { useHaptic } from "@/lib/haptics";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";

const OPTIONS = [
  { value: "travel", label: "Možnosť cestovať", icon: Compass },
  { value: "love", label: "Možnosť zamilovať sa", icon: Heart },
] as const;

const entering = FadeInUp.duration(220).reduceMotion(ReduceMotion.System);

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
  const { signInWithGoogle, signInWithApple, signingIn, authError } = useAuth();
  const haptic = useHaptic();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [choice, setChoice] = useState<(typeof OPTIONS)[number]["value"] | null>(null);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    if (process.env.EXPO_OS === "ios") {
      void AppleAuthentication.isAvailableAsync()
        .then(setAppleAvailable)
        .catch(() => {});
    }
  }, []);

  const headlineSize = Math.max(30, Math.min(48, width * 0.078));
  const gap = Math.max(20, Math.min(40, height * 0.04));
  const shadow = isDark ? "0 2px 0 #0008" : "0 2px 0 #1e18171c";

  return (
    <ScrollView
      ref={scroll}
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: "center",
        paddingTop: insets.top + 20,
        paddingBottom: Math.max(insets.bottom, 20),
        paddingLeft: Math.max(insets.left, 20),
        paddingRight: Math.max(insets.right, 20),
      }}
    >
      <View style={{ width: "100%", maxWidth: 576, alignSelf: "center", gap }}>
        <View style={{ minHeight: 46, justifyContent: "center", alignItems: "center" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <AntidoteLogo size={32} showWordmark={false} />
            <Text
              style={{
                color: palette.foreground,
                fontSize: 22,
                fontFamily: typography.title,
                letterSpacing: -0.88,
              }}
            >
              Antidote
            </Text>
          </View>
          <Pressable
            onPress={() => {
              haptic("tap");
              toggleTheme();
            }}
            accessibilityLabel={isDark ? "Prepnúť na svetlý vzhľad" : "Prepnúť na tmavý vzhľad"}
            accessibilityRole="button"
            style={({ pressed }) => ({
              position: "absolute",
              right: 0,
              width: 46,
              height: 46,
              borderRadius: 999,
              backgroundColor: palette.glassBg,
              borderWidth: 1,
              borderColor: palette.glassBorder,
              alignItems: "center",
              justifyContent: "center",
              transform: [{ scale: pressed ? 0.95 : 1 }],
              boxShadow: "0 8px 20px -6px #1e181729",
            })}
          >
            {isDark ? (
              <Sun size={18} color={palette.foreground} />
            ) : (
              <Moon size={18} color={palette.foreground} />
            )}
          </Pressable>
        </View>

        <View
          style={{
            gap: 10,
            padding: 20,
            borderRadius: 26,
            borderWidth: 1.5,
            borderColor: palette.inkBorder,
            backgroundColor: palette.card,
            boxShadow: shadow,
          }}
        >
          <Text
            accessibilityRole="header"
            style={{
              maxWidth: 310,
              color: palette.foreground,
              fontSize: headlineSize,
              lineHeight: headlineSize * 1.08,
              fontFamily: typography.title,
              letterSpacing: -headlineSize * 0.025,
            }}
          >
            Čo by si radšej stratil/a na jeden rok?
          </Text>
          <Text
            style={{
              color: palette.mutedForeground,
              fontFamily: typography.body,
              fontSize: 15,
              lineHeight: 21,
            }}
          >
            Žiadne swipovanie · spojenia cez hodnoty a hlas
          </Text>
        </View>

        <View style={{ gap: 12 }}>
          <View
            style={{ flexDirection: "row", gap: 12 }}
            accessibilityRole="radiogroup"
            accessibilityLabel="Vyber si odpoveď"
          >
            {OPTIONS.map(({ value, label, icon: Icon }) => {
              const selected = choice === value;
              const tint = value === "travel" ? palette.sage : palette.accent;
              const ink = value === "travel" ? palette.sageForeground : palette.accentForeground;
              return (
                <Pressable
                  key={value}
                  onPress={() => {
                    haptic("medium");
                    setChoice(value);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  style={({ pressed }) => ({
                    flex: 1,
                    minHeight: Math.max(124, Math.min(176, width * 0.26)),
                    gap: 18,
                    padding: 14,
                    borderRadius: 20,
                    borderWidth: 1.5,
                    borderColor: selected ? tint : palette.inkBorder,
                    backgroundColor: palette.card,
                    overflow: "hidden",
                    boxShadow: shadow,
                    transform: [{ scale: pressed ? 0.97 : 1 }],
                  })}
                >
                  {selected && (
                    <View
                      pointerEvents="none"
                      style={{
                        position: "absolute",
                        inset: 0,
                        backgroundColor: tint,
                        opacity: 0.13,
                      }}
                    />
                  )}
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "flex-start",
                      justifyContent: "space-between",
                    }}
                  >
                    <View
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 16,
                        backgroundColor: selected ? tint : palette.muted,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icon size={21} color={selected ? ink : palette.foreground} />
                    </View>
                    <View
                      style={{
                        width: selected ? 24 : 18,
                        height: selected ? 24 : 18,
                        margin: selected ? 0 : 3,
                        borderRadius: 999,
                        borderWidth: selected ? 0 : 1.5,
                        borderColor: palette.mutedForeground,
                        backgroundColor: selected ? tint : "transparent",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {selected && <Check size={19} color={ink} />}
                    </View>
                  </View>
                  <Text
                    style={{
                      color: palette.foreground,
                      fontSize: Math.max(14, Math.min(17, width * 0.036)),
                      fontFamily: typography.display,
                    }}
                  >
                    {label}
                  </Text>
                </Pressable>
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
          {choice !== null && (
            <Animated.View
              entering={entering}
              onLayout={() => scroll.current?.scrollToEnd({ animated: false })}
              style={{ gap: 10 }}
            >
              <Text
                accessibilityLiveRegion="polite"
                style={{
                  color: palette.mutedForeground,
                  fontFamily: typography.body,
                  fontSize: 14,
                  lineHeight: 20,
                  textAlign: "center",
                }}
              >
                Podľa odpovedí ti odporučíme ľudí.
              </Text>
              <Pressable
                onPress={() => {
                  haptic("medium");
                  void signInWithGoogle();
                }}
                disabled={signingIn}
                accessibilityRole="button"
                accessibilityLabel="Pokračovať cez Google"
                accessibilityState={{ disabled: signingIn, busy: signingIn }}
                style={({ pressed }) => ({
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
                  boxShadow: pressed ? "none" : shadow,
                  transform: [{ translateY: pressed ? 2 : 0 }],
                })}
              >
                {signingIn ? (
                  <ActivityIndicator color={palette.background} />
                ) : (
                  <>
                    <GoogleMark />
                    <Text
                      style={{
                        color: palette.background,
                        fontSize: 14,
                        fontFamily: typography.emphasis,
                      }}
                    >
                      Pokračovať cez Google
                    </Text>
                  </>
                )}
              </Pressable>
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
            flexDirection: "row",
            flexWrap: "wrap",
            justifyContent: "center",
            alignItems: "center",
            gap: 10,
          }}
        >
          <Link href="/legal/privacy" asChild>
            <Pressable
              accessibilityRole="link"
              style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 4 }}
            >
              <Text
                style={{
                  color: palette.mutedForeground,
                  fontFamily: typography.body,
                  fontSize: 13,
                  textDecorationLine: "underline",
                }}
              >
                Ochrana súkromia
              </Text>
            </Pressable>
          </Link>
          <Text accessible={false} style={{ color: palette.mutedForeground }}>
            ·
          </Text>
          <Link href="/legal/terms" asChild>
            <Pressable
              accessibilityRole="link"
              style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 4 }}
            >
              <Text
                style={{
                  color: palette.mutedForeground,
                  fontFamily: typography.body,
                  fontSize: 13,
                  textDecorationLine: "underline",
                }}
              >
                Podmienky
              </Text>
            </Pressable>
          </Link>
        </View>
      </View>
    </ScrollView>
  );
}
