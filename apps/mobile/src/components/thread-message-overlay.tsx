import { MESSAGE_REACTION_EMOJIS, type ChatMessage } from "@antidote/shared";
import { Image } from "expo-image";
import { Maximize2, Mic, Reply, Share2 } from "lucide-react-native";
import React, { useEffect } from "react";
import {
  BackHandler,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MotionPressable } from "@/components/motion-pressable";
import { useAppTheme } from "@/lib/theme-context";

export type MessageAnchorRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

function formatMessageTime(ts: number): string {
  if (!Number.isFinite(ts)) return "";
  return new Date(ts).toLocaleTimeString("sk-SK", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function ThreadMessageOverlay({
  message,
  anchorRect,
  onClose,
  onToggleReaction,
  onReply,
  onPreviewImage,
}: {
  message: ChatMessage | null;
  anchorRect: MessageAnchorRect | null;
  onClose: () => void;
  onToggleReaction: (message: ChatMessage, emoji: string) => void;
  onReply: (message: ChatMessage) => void;
  onPreviewImage?: (url: string) => void;
}) {
  const { palette, isDark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const reduceMotion = useReducedMotion();

  const progress = useSharedValue(0);

  useEffect(() => {
    if (!message) {
      progress.set(0);
      return;
    }
    if (reduceMotion) {
      progress.set(1);
      return;
    }
    progress.set(0);
    progress.set(
      withSpring(1, {
        damping: 22,
        stiffness: 320,
        mass: 0.72,
        reduceMotion: ReduceMotion.System,
      }),
    );
  }, [message, progress, reduceMotion]);

  useEffect(() => {
    if (!message || typeof BackHandler?.addEventListener !== "function") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [message, onClose]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: progress.get(),
  }));
  const emojiPillStyle = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: p,
      transform: [{ translateY: (1 - p) * 10 }, { scale: 0.88 + p * 0.12 }],
    };
  });
  const previewStyle = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: 0.75 + p * 0.25,
      transform: [{ scale: 0.97 + p * 0.04 }],
    };
  });
  const menuStyle = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: p,
      transform: [{ translateY: (1 - p) * -8 }, { scale: 0.92 + p * 0.08 }],
    };
  });

  if (!message) return null;

  const mine = message.from === "me";
  const hasText = Boolean(message.text.trim());
  const isImage = message.media?.kind === "image";
  const isGif = message.media?.kind === "gif";
  const isAudio = message.media?.kind === "audio";
  const visualOnly = (isImage || isGif) && !hasText && !message.replyContext;
  const accentBubble = mine && !isAudio && !visualOnly;

  const reactionRowHeight = 56;
  const menuHeight = 42 + 48 + (hasText ? 48 : 0) + (isImage ? 48 : 0);
  const estimatedPreviewHeight = clamp(
    anchorRect?.height ?? (isImage || isGif ? 176 : 64),
    44,
    220,
  );
  const minPreviewTop = insets.top + reactionRowHeight + 22;
  const maxPreviewTop = Math.max(
    minPreviewTop,
    screenHeight - insets.bottom - menuHeight - estimatedPreviewHeight - 24,
  );
  const fallbackTop = clamp(
    (screenHeight - estimatedPreviewHeight) / 2 - 24,
    minPreviewTop,
    maxPreviewTop,
  );
  const previewTop = anchorRect
    ? clamp(anchorRect.y, minPreviewTop, maxPreviewTop)
    : fallbackTop;

  const horizontalMargin = 14;
  const menuWidth = Math.min(238, screenWidth - horizontalMargin * 2);
  const timeLabel = formatMessageTime(message.ts);

  const handleShareText = () => {
    const text = message.text.trim();
    onClose();
    if (!text) return;
    void Share.share({ message: text }).catch(() => {});
  };

  return (
    <View
      accessibilityViewIsModal
      style={[StyleSheet.absoluteFill, { zIndex: 100, elevation: 24 }]}
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: isDark
              ? "rgba(9, 7, 9, 0.76)"
              : "rgba(22, 16, 17, 0.56)",
          },
          backdropStyle,
        ]}
      >
        <Pressable
          accessible={false}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

        <View
          pointerEvents="box-none"
          style={[
            StyleSheet.absoluteFill,
            {
              paddingHorizontal: horizontalMargin,
              paddingTop: previewTop - reactionRowHeight - 10,
            },
          ]}
        >
          {/* Floating Emoji Reaction Pill */}
          <Animated.View
            style={[
              {
                alignSelf: mine ? "flex-end" : "flex-start",
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                paddingHorizontal: 8,
                paddingVertical: 6,
                borderRadius: 999,
                borderCurve: "continuous",
                backgroundColor: palette.surface,
                borderWidth: 1,
                borderColor: palette.glassBorder,
                boxShadow: isDark
                  ? "0 16px 36px -8px rgba(0, 0, 0, 0.65)"
                  : "0 14px 32px -10px rgba(24, 18, 18, 0.24)",
                marginBottom: 10,
              },
              emojiPillStyle,
            ]}
          >
            {MESSAGE_REACTION_EMOJIS.map((emoji) => {
              const selected = Boolean(
                message.reactions?.some((r) => r.mine && r.emoji === emoji),
              );
              return (
                <MotionPressable
                  key={emoji}
                  accessibilityRole="button"
                  accessibilityLabel={`Reagovať ${emoji}`}
                  accessibilityState={{ selected }}
                  onPress={() => onToggleReaction(message, emoji)}
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 21,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: selected ? palette.resonanceGlow : "transparent",
                    borderWidth: selected ? 1.5 : 0,
                    borderColor: palette.accent,
                  }}
                >
                  <Text style={{ fontSize: 23 }}>{emoji}</Text>
                </MotionPressable>
              );
            })}
          </Animated.View>

          {/* Highlighted Message Bubble Preview */}
          <Animated.View
            pointerEvents="none"
            style={[
              {
                alignSelf: mine ? "flex-end" : "flex-start",
                maxWidth: "84%",
                backgroundColor:
                  (isImage || isGif) && !hasText
                    ? "transparent"
                    : accentBubble
                      ? palette.accent
                      : palette.surface,
                borderWidth: (isImage || isGif) && !hasText ? 0 : 1.5,
                borderColor:
                  (isImage || isGif) && !hasText ? "transparent" : palette.inkBorder,
                borderRadius: 20,
                borderBottomRightRadius: (isImage || isGif) && !hasText ? 20 : mine ? 4 : 20,
                borderBottomLeftRadius: (isImage || isGif) && !hasText ? 20 : mine ? 20 : 4,
                borderCurve: "continuous",
                paddingHorizontal: (isImage || isGif) && !hasText ? 0 : 14,
                paddingVertical: (isImage || isGif) && !hasText ? 0 : 10,
                gap: 6,
                boxShadow: "0 14px 32px -10px rgba(0, 0, 0, 0.35)",
              },
              previewStyle,
            ]}
          >
            {isGif && message.media?.url && (
              <Image
                source={{ uri: message.media.url }}
                style={{ width: 168, height: 128, borderRadius: 14 }}
                contentFit="contain"
              />
            )}
            {isImage && message.media?.url && (
              <Image
                source={{ uri: message.media.url }}
                style={{ width: 184, height: 184, borderRadius: 18 }}
                contentFit="cover"
              />
            )}
            {isAudio && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Mic
                  size={16}
                  color={accentBubble ? palette.accentForeground : palette.accentInk}
                />
                <Text
                  style={{
                    color: accentBubble ? palette.accentForeground : palette.foreground,
                    fontSize: 14,
                    fontWeight: "600",
                  }}
                >
                  {mine ? "Tvoja hlasovka" : "Hlasová správa"}
                </Text>
              </View>
            )}
            {hasText && (
              <Text
                numberOfLines={4}
                style={{
                  color: accentBubble ? palette.accentForeground : palette.foreground,
                  fontSize: 15,
                  lineHeight: 21,
                }}
              >
                {message.text}
              </Text>
            )}
          </Animated.View>

          {/* Compact Floating Options Card */}
          <Animated.View
            style={[
              {
                alignSelf: mine ? "flex-end" : "flex-start",
                width: menuWidth,
                marginTop: 10,
                borderRadius: 20,
                borderCurve: "continuous",
                backgroundColor: palette.surface,
                borderWidth: 1,
                borderColor: palette.glassBorder,
                overflow: "hidden",
                boxShadow: isDark
                  ? "0 20px 44px -10px rgba(0, 0, 0, 0.7)"
                  : "0 18px 40px -12px rgba(24, 18, 18, 0.24)",
              },
              menuStyle,
            ]}
          >
            {!!timeLabel && (
              <View
                style={{
                  paddingHorizontal: 14,
                  paddingTop: 10,
                  paddingBottom: 7,
                  borderBottomWidth: 1,
                  borderBottomColor: palette.border,
                }}
              >
                <Text
                  style={{
                    color: palette.mutedForeground,
                    fontSize: 12,
                    fontWeight: "600",
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {timeLabel}
                </Text>
              </View>
            )}

            <MotionPressable
              accessibilityRole="button"
              accessibilityLabel="Odpovedať na správu"
              onPress={() => onReply(message)}
              style={{
                minHeight: 48,
                paddingHorizontal: 14,
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
              }}
            >
              <Reply size={18} color={palette.foreground} />
              <Text style={{ color: palette.foreground, fontSize: 15, fontWeight: "600" }}>
                Odpovedať
              </Text>
            </MotionPressable>

            {isImage && message.media?.url && onPreviewImage && (
              <MotionPressable
                accessibilityRole="button"
                accessibilityLabel="Zväčšiť fotku"
                onPress={() => {
                  const url = message.media!.url;
                  onClose();
                  onPreviewImage(url);
                }}
                style={{
                  minHeight: 48,
                  paddingHorizontal: 14,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  borderTopWidth: 1,
                  borderTopColor: palette.border,
                }}
              >
                <Maximize2 size={18} color={palette.foreground} />
                <Text style={{ color: palette.foreground, fontSize: 15, fontWeight: "600" }}>
                  Zväčšiť fotku
                </Text>
              </MotionPressable>
            )}

            {hasText && (
              <MotionPressable
                accessibilityRole="button"
                accessibilityLabel="Zdieľať text správy"
                onPress={handleShareText}
                style={{
                  minHeight: 48,
                  paddingHorizontal: 14,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  borderTopWidth: 1,
                  borderTopColor: palette.border,
                }}
              >
                <Share2 size={18} color={palette.foreground} />
                <Text style={{ color: palette.foreground, fontSize: 15, fontWeight: "600" }}>
                  Zdieľať text
                </Text>
              </MotionPressable>
            )}
          </Animated.View>
        </View>
    </View>
  );
}
