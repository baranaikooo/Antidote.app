import { Image } from "expo-image";
import { Image as ImageIcon, Mic, Reply, X } from "lucide-react-native";
import React, {
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { KeyboardController, KeyboardEvents } from "react-native-keyboard-controller";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutDown,
  LinearTransition,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { getFeaturedGifs, isKlipyGif, matchFeaturedGifs, type ChatGif } from "@antidote/shared";
import { MotionPressable } from "@/components/motion-pressable";
import { VoiceRecorderBox } from "@/components/voice-recorder-box";
import { useHaptic } from "@/lib/haptics";
import { useAppLocale } from "@/lib/locale-context";
import { deleteLocalVoiceDraft, saveLocalVoiceDraft, type LocalVoiceDraft } from "@/lib/storage";
import { supabase } from "@/lib/supabase";
import { useAppTheme } from "@/lib/theme-context";
import type { ThreadActivity } from "@/lib/thread-messages";
import { createUuid } from "@/lib/uuid";
import { typography } from "@/typography";
import { Radius } from "@/theme";

export type ThreadReply = {
  text: string;
  messageId?: string;
};

export type ThreadComposerHandle = {
  focusInput: () => void;
  addQuestion: (question: string) => boolean;
};

export type SendAttempt = {
  id: string;
  text: string;
  gif?: ChatGif;
  reply?: string;
  replyId?: string;
};

const pillEaseOut = Easing.bezier(0.22, 1, 0.36, 1);
const pillEaseIn = Easing.bezier(0.4, 0, 1, 1);
const pillLayout = LinearTransition.springify()
  .damping(24)
  .stiffness(320)
  .mass(0.7)
  .reduceMotion(ReduceMotion.System);
const iconEnter = FadeIn.duration(160).easing(pillEaseOut).reduceMotion(ReduceMotion.System);
const iconExit = FadeOut.duration(110).easing(pillEaseIn).reduceMotion(ReduceMotion.System);
const drawerEnter = FadeInDown.duration(180).easing(pillEaseOut).reduceMotion(ReduceMotion.System);
const drawerExit = FadeOutDown.duration(130).easing(pillEaseIn).reduceMotion(ReduceMotion.System);
const composerActionSize = 44;
const messageLimit = 2000;
const composerActionGap = 2;
const mediaActionsWidth = 2 * composerActionSize + composerActionGap;
const sendActionWidth = 72;
const actionEnter = FadeIn.duration(150).easing(pillEaseOut).reduceMotion(ReduceMotion.System);
const actionExit = FadeOut.duration(100).easing(pillEaseIn).reduceMotion(ReduceMotion.System);

function GifIcon({ color }: { color: string }) {
  return (
    <View
      style={{
        height: 21,
        minWidth: 28,
        paddingHorizontal: 4,
        borderRadius: 6,
        borderCurve: "continuous",
        borderWidth: 1.75,
        borderColor: color,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text
        style={{
          color,
          fontSize: 9.5,
          fontFamily: typography.title,
          letterSpacing: 0.4,
          lineHeight: 11,
        }}
      >
        GIF
      </Text>
    </View>
  );
}

export const ThreadComposer = memo(function ThreadComposer({
  ref,
  userId,
  matchId,
  reply,
  sending,
  photoError,
  voiceFailed,
  savedMsgDraft,
  initialShowVoiceRecorder,
  onClearReply,
  onSendTextOrGif,
  onSendPhoto,
  onSendVoice,
  onDraftChange,
  onVoiceCancel,
  onVoiceRecorderVisibility,
  onBroadcastActivity,
  onHeightChange,
}: {
  ref?: React.Ref<ThreadComposerHandle>;
  userId: string;
  matchId: string;
  reply: ThreadReply | null;
  sending: boolean;
  photoError: string | null;
  voiceFailed: boolean;
  savedMsgDraft: LocalVoiceDraft | null;
  initialShowVoiceRecorder: boolean;
  onClearReply: () => void;
  onSendTextOrGif: (text: string, gif?: ChatGif) => void;
  onSendPhoto: () => Promise<void>;
  onSendVoice: (uri: string, duration: number) => Promise<void>;
  onDraftChange: (draft: LocalVoiceDraft | null, id: string | null) => void;
  onVoiceCancel: () => void;
  onVoiceRecorderVisibility?: (open: boolean) => void;
  onBroadcastActivity: (kind: ThreadActivity) => void;
  onHeightChange?: (height: number) => void;
}) {
  const { palette } = useAppTheme();
  const { locale, t } = useAppLocale();
  const insets = useSafeAreaInsets();
  const haptic = useHaptic();
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [visibleReply, setVisibleReply] = useState<ThreadReply | null>(null);
  const [input, setInput] = useState("");
  const [focused, setFocused] = useState(false);
  const [showVoiceRecorder, setShowVoiceRecorder] = useState(initialShowVoiceRecorder);
  const [showGifs, setShowGifs] = useState(false);
  const [gifQuery, setGifQuery] = useState("");
  const [gifSearch, setGifSearch] = useState("");

  useEffect(() => {
    if (!savedMsgDraft) setShowVoiceRecorder(false);
  }, [savedMsgDraft]);

  useEffect(() => {
    onVoiceRecorderVisibility?.(showVoiceRecorder);
    return () => onVoiceRecorderVisibility?.(false);
  }, [onVoiceRecorderVisibility, showVoiceRecorder]);

  useEffect(() => {
    const timer = setTimeout(() => setGifSearch(gifQuery.trim()), 250);
    return () => clearTimeout(timer);
  }, [gifQuery]);

  const focusInput = useCallback(() => {
    const field = inputRef.current;
    if (!field) return;
    // Android can dismiss the keyboard while leaving its input focused.
    if (!KeyboardController.isVisible() && field.isFocused()) {
      KeyboardController.setFocusTo("current");
    } else {
      field.focus();
    }
  }, []);
  useImperativeHandle(
    ref,
    () => ({
      focusInput,
      addQuestion(question) {
        const next = input.trim() ? input.trimEnd() + " " + question : question;
        if (next.length > messageLimit) return false;
        setShowGifs(false);
        setInput(next);
        return true;
      },
    }),
    [focusInput, input],
  );

  useLayoutEffect(() => {
    if (!reply) {
      setVisibleReply(null);
      return;
    }

    if (Platform.OS === "web" || KeyboardController.isVisible()) {
      focusInput();
      setVisibleReply(reply);
      return;
    }

    const showReply = () => setVisibleReply(reply);
    const subscription = KeyboardEvents.addListener("keyboardWillShow", showReply);
    // A hardware keyboard may focus the field without opening a software keyboard.
    const fallback = setTimeout(showReply, 400);
    focusInput();

    return () => {
      clearTimeout(fallback);
      subscription.remove();
    };
  }, [focusInput, reply]);

  const gifQueryResult = useQuery({
    queryKey: ["chat-gifs", gifSearch, locale],
    enabled: showGifs && gifSearch.length >= 2,
    queryFn: async () => {
      try {
        const { data, error } = await supabase.functions.invoke("search-chat-gifs", {
          body: { query: gifSearch },
        });
        if (!error && data?.source === "klipy" && Array.isArray(data.gifs)) {
          return {
            live: true,
            gifs: (data.gifs as ChatGif[]).filter(
              (gif) => isKlipyGif(gif?.url) && isKlipyGif(gif?.previewUrl),
            ),
          };
        }
      } catch {
        // Keep the built-in catalog available when the live search fails.
      }
      return { live: false, gifs: matchFeaturedGifs(gifSearch, locale) };
    },
  });

  const gifPending =
    gifQuery.trim().length >= 2 && (gifQuery.trim() !== gifSearch || gifQueryResult.isFetching);
  const gifResults = gifPending
    ? []
    : gifSearch.length < 2
      ? getFeaturedGifs(locale)
      : (gifQueryResult.data?.gifs ?? []);

  const hasText = input.trim().length > 0;
  const replyPreview = visibleReply === reply ? reply : null;
  const actionWidth = useSharedValue(mediaActionsWidth);

  useEffect(() => {
    const target = hasText ? sendActionWidth : showVoiceRecorder ? 0 : mediaActionsWidth;
    actionWidth.set(withTiming(target, {
      duration: 200,
      easing: pillEaseOut,
      reduceMotion: ReduceMotion.System,
    }));
  }, [actionWidth, hasText, showVoiceRecorder]);

  const actionRailStyle = useAnimatedStyle(() => ({ width: actionWidth.get() }));

  const submitText = () => {
    const trimmed = input.trim();
    if (!trimmed) return;
    setInput("");
    setShowGifs(false);
    onSendTextOrGif(trimmed);
  };

  const handleLayout = (event: LayoutChangeEvent) => {
    onHeightChange?.(event.nativeEvent.layout.height);
  };

  return (
    <View
      onLayout={handleLayout}
      style={{
        backgroundColor: palette.background,
        paddingHorizontal: 12,
        paddingTop: 8,
        paddingBottom: Math.max(10, insets.bottom),
        gap: 8,
      }}
    >
      {replyPreview && (
        <Animated.View
          entering={drawerEnter}
          exiting={drawerExit}
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: palette.muted,
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderRadius: Radius.sm,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
            <Reply size={14} color={palette.accent} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>
                {replyPreview.messageId
                  ? t("Odpovedáš na správu", "Odpovídáš na zprávu", "Replying to message")
                  : t(
                      "Reaguješ na zdieľanú odpoveď",
                      "Reaguješ na sdílenou odpověď",
                      "Replying to shared answer",
                    )}
              </Text>
              <Text numberOfLines={1} style={{ color: palette.mutedForeground, fontSize: 12 }}>
                {replyPreview.text}
              </Text>
            </View>
          </View>
          <MotionPressable
            accessibilityRole="button"
            accessibilityLabel={t("Zrušiť odpoveď", "Zrušit odpověď", "Cancel reply")}
            hitSlop={12}
            disabled={sending}
            onPress={onClearReply}
          >
            <X size={14} color={palette.mutedForeground} />
          </MotionPressable>
        </Animated.View>
      )}
      {photoError && (
        <Text accessibilityRole="alert" style={{ color: palette.destructive, fontSize: 12 }}>
          {photoError}
        </Text>
      )}
      {voiceFailed && showVoiceRecorder && (
        <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
          {t(
            "Hlasovú správu sa nepodarilo odoslať. Skús to znova.",
            "Hlasovou zprávu se nepodařilo odeslat. Zkus to znovu.",
            "Could not send voice message. Try again.",
          )}
        </Text>
      )}

      {showVoiceRecorder && (
        <Animated.View entering={iconEnter} exiting={iconExit} layout={pillLayout}>
          <VoiceRecorderBox
            maxSeconds={60}
            initialUri={savedMsgDraft ? savedMsgDraft.uri : undefined}
            initialDuration={savedMsgDraft ? savedMsgDraft.duration : undefined}
            sending={sending}
            autoStart={!savedMsgDraft}
            previewLabel={t("Hlasovka", "Hlasovka", "Voice note")}
            submitLabel={
              voiceFailed
                ? t("Skúsiť znova", "Zkusit znovu", "Try again")
                : t("Odoslať", "Odeslat", "Send")
            }
            onRecordingChange={(recording) => onBroadcastActivity(recording ? "recording" : null)}
            onCancel={() => {
              onVoiceCancel();
              setShowVoiceRecorder(false);
            }}
            onDraftChange={(d) => {
              const id = d ? createUuid() : null;
              if (d && id) {
                const saved = saveLocalVoiceDraft({
                  userId,
                  matchId,
                  kind: "message",
                  id,
                  sourceUri: d.uri,
                  duration: d.duration,
                  updatedAt: Date.now(),
                });
                onDraftChange(saved, id);
              } else {
                deleteLocalVoiceDraft(userId, matchId, "message");
                onDraftChange(null, null);
              }
            }}
            onSubmit={onSendVoice}
          />
        </Animated.View>
      )}

      {(!showVoiceRecorder || reply) && (
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            backgroundColor: palette.surface,
            borderRadius: Radius.xl,
            borderCurve: "continuous",
            borderWidth: 1,
            borderColor: focused ? palette.accentInk : "transparent",
            paddingHorizontal: 4,
            paddingVertical: 3,
            gap: composerActionGap,
          }}
        >
          {!showVoiceRecorder && (
            <MotionPressable
              accessibilityRole="button"
              accessibilityLabel={t("Poslať fotku", "Poslat fotku", "Send photo")}
              hitSlop={4}
              disabled={sending}
              onPress={() => void onSendPhoto()}
              style={{
                width: composerActionSize,
                height: composerActionSize,
                borderRadius: Radius.pill,
                backgroundColor: palette.surface,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ImageIcon size={20} color={palette.accentInk} />
            </MotionPressable>
          )}

          <TextInput
            ref={inputRef}
            nativeID="thread-composer-input"
            accessibilityLabel={t("Správa", "Zpráva", "Message")}
            value={input}
            onChangeText={(next) => {
              const typing = next.trim().length > 0;
              setInput(next);
              if (typing) setShowGifs(false);
              onBroadcastActivity(typing ? "typing" : null);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setFocused(false);
              onBroadcastActivity(null);
            }}
            multiline
            blurOnSubmit={false}
            maxLength={messageLimit}
            placeholder={
              replyPreview
                ? t("Napíš, čo ťa zaujalo…", "Napiš, co tě zaujalo…", "Write what caught your eye…")
                : t("Napíš správu…", "Napiš zprávu…", "Write a message…")
            }
            placeholderTextColor={palette.mutedForeground}
            style={{
              flex: 1,
              maxHeight: 165,
              minHeight: composerActionSize,
              paddingHorizontal: 10,
              paddingVertical: 9,
              fontSize: 16,
              lineHeight: 21,
              textAlignVertical: "center",
              color: palette.foreground,
            }}
          />

          <Animated.View style={[{ height: composerActionSize }, actionRailStyle]}>
            {!hasText && !showVoiceRecorder && (
              <Animated.View
                entering={actionEnter}
                exiting={actionExit}
                style={{ position: "absolute", right: 0, flexDirection: "row", gap: composerActionGap }}
              >
                <MotionPressable
                  accessibilityRole="button"
                  accessibilityLabel={t(
                    "Nahrať hlasovú správu",
                    "Nahrát hlasovou zprávu",
                    "Record voice message",
                  )}
                  disabled={sending}
                  onPress={() => {
                    haptic("tap");
                    onVoiceRecorderVisibility?.(true);
                    setShowGifs(false);
                    void KeyboardController.dismiss();
                    setShowVoiceRecorder(true);
                  }}
                  style={{
                    width: composerActionSize,
                    height: composerActionSize,
                    borderRadius: Radius.lg,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Mic size={19} color={palette.accentInk} />
                </MotionPressable>
                <MotionPressable
                  accessibilityRole="button"
                  accessibilityLabel={t("GIFy", "GIFy", "GIFs")}
                  accessibilityState={{ expanded: showGifs }}
                  onPress={() => {
                    haptic("tap");
                    setShowGifs((v) => !v);
                  }}
                  style={{
                    width: composerActionSize,
                    height: composerActionSize,
                    borderRadius: Radius.lg,
                    backgroundColor: showGifs ? palette.secondary : "transparent",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <GifIcon color={palette.foreground} />
                </MotionPressable>
              </Animated.View>
            )}

            {hasText && (
              <Animated.View entering={actionEnter} exiting={actionExit} style={{ position: "absolute", right: 0 }}>
                <MotionPressable
                  accessibilityRole="button"
                  accessibilityLabel={t("Odoslať správu", "Odeslat zprávu", "Send message")}
                  onPress={submitText}
                  disabled={sending}
                  style={{
                    width: sendActionWidth,
                    height: composerActionSize,
                    borderRadius: Radius.pill,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {sending ? (
                    <ActivityIndicator size="small" color={palette.accentInk} />
                  ) : (
                    <Text style={{ color: palette.accentInk, fontSize: 14, fontFamily: typography.strong }}>
                      {t("Odoslať", "Odeslat", "Send")}
                    </Text>
                  )}
                </MotionPressable>
              </Animated.View>
            )}
          </Animated.View>
        </View>
      )}

      {showGifs && (
        <Animated.View
          entering={drawerEnter}
          exiting={drawerExit}
          style={{ gap: 8, paddingTop: 4 }}
        >
          <TextInput
            accessibilityLabel={t("Hľadať GIFy", "Hledat GIFy", "Search GIFs")}
            value={gifQuery}
            onChangeText={setGifQuery}
            placeholder={t("Hľadať GIFy…", "Hledat GIFy…", "Search GIFs…")}
            maxLength={80}
            placeholderTextColor={palette.mutedForeground}
            style={{
              backgroundColor: palette.muted,
              borderRadius: Radius.sm,
              paddingHorizontal: 12,
              paddingVertical: 8,
              color: palette.foreground,
              fontSize: 13,
            }}
          />
          <Text style={{ color: palette.mutedForeground, fontSize: 12 }}>
            {gifPending
              ? t("Hľadám GIFy…", "Hledám GIFy…", "Searching GIFs…")
              : gifSearch.length < 2
                ? t("Odporúčané GIFy", "Doporučené GIFy", "Featured GIFs")
                : !gifQueryResult.data?.live
                  ? t(
                      "Výsledky z obľúbeného výberu GIFov.",
                      "Výsledky z oblíbeného výběru GIFů.",
                      "Results from featured GIFs.",
                    )
                  : gifResults.length
                    ? t("Výsledky z KLIPY", "Výsledky z KLIPY", "Results from KLIPY")
                    : t(
                        "Žiadne GIFy. Skús iné slovo.",
                        "Žádné GIFy. Zkus jiné slovo.",
                        "No GIFs found. Try another word.",
                      )}
          </Text>
          <ScrollView
            horizontal
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            {gifResults.map((gif) => (
              <MotionPressable
                accessibilityRole="button"
                accessibilityLabel={
                  t("Odoslať GIF – ", "Odeslat GIF – ", "Send GIF – ") + gif.label
                }
                disabled={sending}
                key={gif.url}
                onPress={() => {
                  setShowGifs(false);
                  onSendTextOrGif("", gif);
                }}
              >
                <Image
                  source={{ uri: gif.previewUrl }}
                  style={{ width: 96, height: 76, borderRadius: Radius.sm }}
                  contentFit="cover"
                />
              </MotionPressable>
            ))}
          </ScrollView>
        </Animated.View>
      )}
    </View>
  );
});
