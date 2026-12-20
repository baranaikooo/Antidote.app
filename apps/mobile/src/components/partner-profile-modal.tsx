import {
  getPriorityCategoryLabel,
  visibleProfileReflection,
  type ConversationPartner,
} from "@antidote/shared";
import { Compass, MapPin, MessageCircle, ShieldCheck, X } from "lucide-react-native";
import React from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { MotionPressable } from "@/components/motion-pressable";
import { StoryMomentsCard } from "@/components/story-moments-card";
import { useAppLocale } from "@/lib/locale-context";
import { useAppTheme } from "@/lib/theme-context";
import { useChatModalMotion } from "@/lib/use-chat-modal-motion";
import { typography } from "@/typography";
import { Radius } from "@/theme";

export function PartnerProfileModal({
  visible,
  origin,
  partner,
  videos,
  viewerTopPriority,
  sharedQuestionText,
  onClose,
  onMessagePress,
}: {
  visible: boolean;
  origin?: { x: number; y: number };
  partner: ConversationPartner | null | undefined;
  videos: string[];
  viewerTopPriority?: string | null;
  sharedQuestionText?: string | null;
  onClose: () => void;
  onMessagePress?: () => void;
}) {
  const { palette, isDark } = useAppTheme();
  const { locale, t } = useAppLocale();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const { progress, onShow, dismiss } = useChatModalMotion(visible && Boolean(partner), onClose);
  const offsetX = origin ? Math.max(-48, Math.min(48, (origin.x - screenWidth / 2) * 0.28)) : 0;
  const offsetY = origin ? Math.max(-72, Math.min(72, (origin.y - screenHeight / 2) * 0.24)) : 28;
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const cardStyle = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: p,
      transform: [
        { translateX: (1 - p) * offsetX },
        { translateY: (1 - p) * offsetY },
        { scale: 0.86 + p * 0.14 },
      ],
    };
  });

  if (!visible || !partner) return null;

  const priorityLabel = getPriorityCategoryLabel(partner.top_priority, locale);
  const sharedPriority = Boolean(
    viewerTopPriority && partner.top_priority && viewerTopPriority === partner.top_priority,
  );
  const reflection = visibleProfileReflection(partner.shared_reflection);
  const maxCardHeight = Math.min(
    screenHeight - insets.top - insets.bottom - 28,
    Math.round(screenHeight * 0.84),
  );
  const identityText = `${partner.name}${partner.age > 0 ? `, ${partner.age}` : ""}`;

  return (
    <Modal
      visible
      transparent
      statusBarTranslucent
      animationType="none"
      onShow={onShow}
      onRequestClose={() => dismiss()}
    >
      <GestureHandlerRootView
        accessibilityViewIsModal
        style={[
          StyleSheet.absoluteFill,
          {
            justifyContent: "center",
            paddingTop: insets.top + 14,
            paddingBottom: insets.bottom + 14,
            paddingHorizontal: 12,
          },
        ]}
      >
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: isDark
                ? "rgba(8, 6, 8, 0.78)"
                : "rgba(20, 14, 16, 0.58)",
            },
            backdropStyle,
          ]}
        >
          <Pressable
            accessible={false}
            onPress={() => dismiss()}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>

        <Animated.View
          style={[
            {
              width: "100%",
              maxWidth: 420,
              alignSelf: "center",
              maxHeight: maxCardHeight,
              borderRadius: 28,
              borderCurve: "continuous",
              backgroundColor: palette.surface,
              borderWidth: 1,
              borderColor: palette.glassBorder,
              overflow: "hidden",
              boxShadow: isDark
                ? "0 24px 54px -12px rgba(0, 0, 0, 0.75)"
                : "0 22px 48px -14px rgba(24, 18, 18, 0.32)",
            },
            cardStyle,
          ]}
        >
          <ScrollView
            bounces
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 82 }}
          >
            {/* Hero portrait video section */}
            <View style={{ position: "relative", backgroundColor: "#121011" }}>
              {videos.length > 0 ? (
                <StoryMomentsCard
                  videos={videos}
                  name={partner.name}
                  age={partner.age}
                  variant="hero"
                  hideIdentity
                />
              ) : (
                <View
                  style={{
                    width: "100%",
                    aspectRatio: 4 / 3,
                    backgroundColor: palette.muted,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ color: palette.mutedForeground, fontSize: 14 }}>
                    {t("Profil nemá dostupné videá.", "Profil nemá dostupná videa.", "No videos available.")}
                  </Text>
                </View>
              )}

              {/* Subtle top gradient so identity & close stay crisp over video */}
              <Svg
                pointerEvents="none"
                width="100%"
                height={92}
                style={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 22 }}
              >
                <Defs>
                  <LinearGradient id="partnerProfileTopFade" x1="0%" y1="0%" x2="0%" y2="100%">
                    <Stop offset="0%" stopColor="#000000" stopOpacity={0.68} />
                    <Stop offset="100%" stopColor="#000000" stopOpacity={0} />
                  </LinearGradient>
                </Defs>
                <Rect width="100%" height="100%" fill="url(#partnerProfileTopFade)" />
              </Svg>

              {/* Top-left identity + verification badge */}
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  top: 24,
                  left: 14,
                  right: 62,
                  zIndex: 30,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 7,
                }}
              >
                {partner.liveness_verified && (
                  <View
                    accessibilityLabel={t("Overený profil", "Ověřený profil", "Verified profile")}
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 12,
                      backgroundColor: palette.accent,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <ShieldCheck size={14} color="#ffffff" />
                  </View>
                )}
                <Text
                  accessibilityRole="header"
                  numberOfLines={1}
                  style={{
                    flex: 1,
                    color: "#ffffff",
                    fontSize: 21,
                    fontFamily: typography.title,
                    textShadowColor: "rgba(0, 0, 0, 0.55)",
                    textShadowOffset: { width: 0, height: 1 },
                    textShadowRadius: 5,
                  }}
                >
                  {identityText}
                </Text>
              </View>

              {/* Top-right close button */}
              <MotionPressable
                accessibilityRole="button"
                accessibilityLabel={t("Zavrieť profil", "Zavřít profil", "Close profile")}
                hitSlop={8}
                onPress={() => dismiss()}
                style={{
                  position: "absolute",
                  top: 20,
                  right: 12,
                  zIndex: 30,
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: "rgba(0, 0, 0, 0.48)",
                  borderWidth: 1,
                  borderColor: "rgba(255, 255, 255, 0.18)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <X size={18} color="#ffffff" />
              </MotionPressable>
            </View>

            {/* Profile details body */}
            <View style={{ paddingHorizontal: 18, paddingTop: 18, gap: 18 }}>
              {!!partner.city && (
                <View style={{ gap: 4 }}>
                  <Text
                    style={{
                      color: palette.mutedForeground,
                      fontSize: 12.5,
                      fontFamily: typography.emphasis,
                    }}
                  >
                    {t("Poloha", "Poloha", "Location")}
                  </Text>
                  <Text
                    style={{
                      color: palette.foreground,
                      fontSize: 20,
                      fontFamily: typography.title,
                    }}
                  >
                    {partner.city}
                  </Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                    <MapPin size={13} color={palette.mutedForeground} />
                    <Text style={{ color: palette.mutedForeground, fontSize: 13 }}>
                      {t("Aktuálna poloha", "Aktuální poloha", "Current location")}
                    </Text>
                  </View>
                </View>
              )}

              {!!reflection && (
                <View style={{ gap: 5 }}>
                  <Text
                    style={{
                      color: palette.mutedForeground,
                      fontSize: 12.5,
                      fontFamily: typography.emphasis,
                    }}
                  >
                    {t("O mne", "O mně", "About")}
                  </Text>
                  <Text
                    selectable
                    style={{
                      color: palette.foreground,
                      fontSize: 16,
                      lineHeight: 23,
                      fontFamily: typography.strong,
                    }}
                  >
                    {reflection}
                  </Text>
                </View>
              )}

              {!!priorityLabel && (
                <View style={{ gap: 7 }}>
                  <Text
                    style={{
                      color: palette.mutedForeground,
                      fontSize: 12.5,
                      fontFamily: typography.emphasis,
                    }}
                  >
                    {t("Hlavná priorita", "Hlavní priorita", "Top priority")}
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        paddingHorizontal: 12,
                        paddingVertical: 7,
                        borderRadius: Radius.pill,
                        backgroundColor: sharedPriority ? palette.resonanceGlow : palette.muted,
                        borderWidth: 1,
                        borderColor: sharedPriority ? palette.accent : palette.border,
                      }}
                    >
                      <Compass
                        size={14}
                        color={sharedPriority ? palette.accentInk : palette.foreground}
                      />
                      <Text
                        style={{
                          color: sharedPriority ? palette.accentInk : palette.foreground,
                          fontSize: 13.5,
                          fontFamily: typography.strong,
                        }}
                      >
                        {priorityLabel}
                      </Text>
                    </View>
                    {sharedPriority && (
                      <View
                        style={{
                          paddingHorizontal: 11,
                          paddingVertical: 7,
                          borderRadius: Radius.pill,
                          backgroundColor: palette.muted,
                        }}
                      >
                        <Text
                          style={{
                            color: palette.accentInk,
                            fontSize: 12.5,
                            fontFamily: typography.emphasis,
                          }}
                        >
                          {t("Rovnaká priorita", "Stejná priorita", "Shared priority")}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
              )}

              {!!sharedQuestionText && (
                <View
                  style={{
                    gap: 4,
                    padding: 13,
                    borderRadius: 16,
                    borderCurve: "continuous",
                    backgroundColor: palette.muted,
                  }}
                >
                  <Text
                    style={{
                      color: palette.mutedForeground,
                      fontSize: 12,
                      fontFamily: typography.emphasis,
                    }}
                  >
                    {t("Spoločná otázka", "Společná otázka", "Shared question")}
                  </Text>
                  <Text
                    style={{
                      color: palette.foreground,
                      fontSize: 14,
                      lineHeight: 20,
                      fontFamily: typography.body,
                    }}
                  >
                    {sharedQuestionText}
                  </Text>
                </View>
              )}
            </View>
          </ScrollView>

          {/* Bottom floating chat button (Badoo-inspired) */}
          <View
            pointerEvents="box-none"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 14,
              alignItems: "center",
            }}
          >
            <MotionPressable
              accessibilityRole="button"
              accessibilityLabel={t("Napísať správu", "Napsat zprávu", "Send a message")}
              onPress={() => dismiss(onMessagePress)}
              style={{
                width: 54,
                height: 54,
                borderRadius: 27,
                backgroundColor: palette.foreground,
                alignItems: "center",
                justifyContent: "center",
                borderWidth: 2,
                borderColor: palette.surface,
                boxShadow: "0 10px 24px -6px rgba(0, 0, 0, 0.35)",
              }}
            >
              <MessageCircle size={23} color={palette.background} />
            </MotionPressable>
          </View>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}
