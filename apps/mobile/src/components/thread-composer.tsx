import { Image } from "expo-image";
import { Camera, Image as ImageIcon, Mic, Reply, Send, X } from "lucide-react-native";
import React, { memo, useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
} from "react-native";
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition,
  ReduceMotion,
  ZoomIn,
  ZoomOut,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import {
  FEATURED_GIFS,
  isKlipyGif,
  matchFeaturedGifs,
  type ChatGif,
} from "@antidote/shared";
import { MotionPressable } from "@/components/motion-pressable";
import { ThreadAction } from "@/components/thread-shared-question";
import { VoiceRecorderBox } from "@/components/voice-recorder-box";
import { useHaptic } from "@/lib/haptics";
import { deleteLocalVoiceDraft, saveLocalVoiceDraft, type LocalVoiceDraft } from "@/lib/storage";
import { supabase } from "@/lib/supabase";
import { useAppTheme } from "@/lib/theme-context";
import type { ThreadActivity } from "@/lib/thread-messages";
import { createUuid } from "@/lib/uuid";

export type ThreadComposerHandle = {
  focusInput: () => void;
  setDraftText: (text: string) => void;
};

export type SendAttempt = {
  id: string;
  text: string;
  gif?: ChatGif;
  reply?: string;
  replyId?: string;
};

const pillLayout = LinearTransition.duration(170).reduceMotion(ReduceMotion.System);
const iconEnter = FadeIn.duration(130).reduceMotion(ReduceMotion.System);
const iconExit = FadeOut.duration(100).reduceMotion(ReduceMotion.System);
const sendEnter = ZoomIn.duration(140).reduceMotion(ReduceMotion.System);
const sendExit = ZoomOut.duration(100).reduceMotion(ReduceMotion.System);

export const ThreadComposer = memo(function ThreadComposer({
  ref,
  userId,
  matchId,
  replyTo,
  replyToMessageId,
  sending,
  failedSend,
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
  onStopPlaying,
  onBroadcastActivity,
  onHeightChange,
}: {
  ref?: React.Ref<ThreadComposerHandle>;
  userId: string;
  matchId: string;
  replyTo: string | null;
  replyToMessageId: string | null;
  sending: boolean;
  failedSend: SendAttempt | null;
  photoError: string | null;
  voiceFailed: boolean;
  savedMsgDraft: LocalVoiceDraft | null;
  initialShowVoiceRecorder: boolean;
  onClearReply: () => void;
  onSendTextOrGif: (text: string, gif?: ChatGif, retry?: SendAttempt) => void;
  onSendPhoto: () => Promise<void>;
  onSendVoice: (uri: string, duration: number) => Promise<void>;
  onDraftChange: (draft: LocalVoiceDraft | null, id: string | null) => void;
  onVoiceCancel: () => void;
  onStopPlaying: () => void;
  onBroadcastActivity: (kind: ThreadActivity) => void;
  onHeightChange?: (height: number) => void;
}) {
  const { palette } = useAppTheme();
  const insets = useSafeAreaInsets();
  const haptic = useHaptic();
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [input, setInput] = useState("");
  const [showVoiceRecorder, setShowVoiceRecorder] = useState(initialShowVoiceRecorder);
  const [showGifs, setShowGifs] = useState(false);
  const [gifQuery, setGifQuery] = useState("");
  const [gifSearch, setGifSearch] = useState("");

  useEffect(() => {
    if (!savedMsgDraft) setShowVoiceRecorder(false);
  }, [savedMsgDraft]);

  useEffect(() => {
    const timer = setTimeout(() => setGifSearch(gifQuery.trim()), 250);
    return () => clearTimeout(timer);
  }, [gifQuery]);

  useImperativeHandle(
    ref,
    () => ({
      focusInput: () => {
        requestAnimationFrame(() => inputRef.current?.focus());
      },
      setDraftText: (text: string) => {
        setInput(text);
        requestAnimationFrame(() => inputRef.current?.focus());
      },
    }),
    [],
  );

  const gifQueryResult = useQuery({
    queryKey: ["chat-gifs", gifSearch],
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
      return { live: false, gifs: matchFeaturedGifs(gifSearch) };
    },
  });

  const gifPending =
    gifQuery.trim().length >= 2 && (gifQuery.trim() !== gifSearch || gifQueryResult.isFetching);
  const gifResults = gifPending
    ? []
    : gifSearch.length < 2
      ? FEATURED_GIFS
      : (gifQueryResult.data?.gifs ?? []);

  const hasText = input.trim().length > 0;
  const typingMode = input.length > 0;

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
        backgroundColor: palette.glassBgStrong,
        borderTopWidth: 1,
        borderTopColor: palette.border,
        paddingHorizontal: 12,
        paddingTop: 8,
        paddingBottom: Math.max(10, insets.bottom),
        gap: 8,
      }}
    >
      {replyTo && (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: palette.muted,
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderRadius: 12,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
            <Reply size={14} color={palette.accent} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.foreground, fontWeight: "700" }}>
                {replyToMessageId ? "Odpovedáš na správu" : "Reaguješ na zdieľanú odpoveď"}
              </Text>
              <Text numberOfLines={1} style={{ color: palette.mutedForeground, fontSize: 12 }}>
                {replyTo}
              </Text>
            </View>
          </View>
          <MotionPressable
            accessibilityRole="button"
            accessibilityLabel="Zrušiť odpoveď"
            hitSlop={12}
            disabled={sending}
            onPress={onClearReply}
          >
            <X size={14} color={palette.mutedForeground} />
          </MotionPressable>
        </View>
      )}
      {failedSend && (
        <View style={{ gap: 6 }}>
          <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
            Správu sa nepodarilo odoslať. Skús to znova.
          </Text>
          <ThreadAction
            label="Skúsiť znova"
            disabled={sending}
            onPress={() => onSendTextOrGif(failedSend.text, failedSend.gif, failedSend)}
          />
        </View>
      )}
      {photoError && (
        <Text accessibilityRole="alert" style={{ color: palette.destructive, fontSize: 12 }}>
          {photoError}
        </Text>
      )}
      {voiceFailed && showVoiceRecorder && (
        <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
          Hlasovú správu sa nepodarilo odoslať. Skús to znova.
        </Text>
      )}

      {showVoiceRecorder ? (
        <VoiceRecorderBox
          maxSeconds={60}
          initialUri={savedMsgDraft ? savedMsgDraft.uri : undefined}
          initialDuration={savedMsgDraft ? savedMsgDraft.duration : undefined}
          sending={sending}
          autoStart={!savedMsgDraft}
          previewLabel="Hlasovka"
          submitLabel={voiceFailed ? "Skúsiť znova" : "Odoslať"}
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
      ) : (
        <Animated.View
          layout={pillLayout}
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            backgroundColor: palette.muted,
            borderRadius: 24,
            borderCurve: "continuous",
            paddingHorizontal: 6,
            paddingVertical: 4,
            gap: 4,
          }}
        >
          {!typingMode && (
            <Animated.View entering={iconEnter} exiting={iconExit} layout={pillLayout}>
              <MotionPressable
                accessibilityRole="button"
                accessibilityLabel="Poslať fotku"
                hitSlop={4}
                disabled={sending}
                onPress={() => void onSendPhoto()}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: palette.surface,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Camera size={18} color={palette.foreground} />
              </MotionPressable>
            </Animated.View>
          )}

          <TextInput
            ref={inputRef}
            nativeID="thread-composer-input"
            accessibilityLabel="Správa"
            value={input}
            onChangeText={(next) => {
              setInput(next);
              onBroadcastActivity(next.trim().length > 0 ? "typing" : null);
            }}
            onBlur={() => onBroadcastActivity(null)}
            multiline
            blurOnSubmit={false}
            maxLength={2000}
            placeholder={replyTo ? "Napíš, čo ťa zaujalo…" : "Napíš správu…"}
            placeholderTextColor={palette.mutedForeground}
            style={{
              flex: 1,
              maxHeight: 165,
              minHeight: 40,
              paddingHorizontal: 10,
              paddingVertical: 9,
              fontSize: 15,
              lineHeight: 21,
              textAlignVertical: "center",
              color: palette.foreground,
            }}
          />

          {!typingMode && (
            <Animated.View
              entering={iconEnter}
              exiting={iconExit}
              layout={pillLayout}
              style={{ flexDirection: "row", alignItems: "center", gap: 2 }}
            >
              <MotionPressable
                accessibilityRole="button"
                accessibilityLabel="Nahrať hlasovú správu"
                hitSlop={4}
                disabled={sending}
                onPress={() => {
                  haptic("tap");
                  onStopPlaying();
                  setShowGifs(false);
                  setShowVoiceRecorder(true);
                }}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Mic size={19} color={palette.accentInk} />
              </MotionPressable>
              <MotionPressable
                accessibilityRole="button"
                accessibilityLabel="GIFy"
                hitSlop={4}
                onPress={() => {
                  haptic("tap");
                  setShowGifs((v) => !v);
                }}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: showGifs ? palette.accent : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <ImageIcon
                  size={18}
                  color={showGifs ? palette.accentForeground : palette.foreground}
                />
              </MotionPressable>
            </Animated.View>
          )}

          {typingMode && (
            <Animated.View entering={sendEnter} exiting={sendExit} layout={pillLayout}>
              <MotionPressable
                accessibilityRole="button"
                accessibilityLabel="Odoslať správu"
                hitSlop={4}
                onPress={submitText}
                disabled={sending || !hasText}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: palette.accent,
                  opacity: hasText ? 1 : 0.5,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {sending ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Send size={17} color="#ffffff" />
                )}
              </MotionPressable>
            </Animated.View>
          )}
        </Animated.View>
      )}

      {showGifs && (
        <View style={{ gap: 8, paddingTop: 4 }}>
          <TextInput
            accessibilityLabel="Hľadať GIFy"
            value={gifQuery}
            onChangeText={setGifQuery}
            placeholder="Hľadať GIFy…"
            maxLength={80}
            placeholderTextColor={palette.mutedForeground}
            style={{
              backgroundColor: palette.muted,
              borderRadius: 12,
              paddingHorizontal: 12,
              paddingVertical: 8,
              color: palette.foreground,
              fontSize: 13,
            }}
          />
          <Text style={{ color: palette.mutedForeground, fontSize: 12 }}>
            {gifPending
              ? "Hľadám GIFy…"
              : gifSearch.length < 2
                ? "Odporúčané GIFy"
                : !gifQueryResult.data?.live
                  ? "Výsledky z obľúbeného výberu GIFov."
                  : gifResults.length
                    ? "Výsledky z KLIPY"
                    : "Žiadne GIFy. Skús iné slovo."}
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
                accessibilityLabel={"Odoslať GIF – " + gif.label}
                disabled={sending}
                key={gif.url}
                onPress={() => {
                  setShowGifs(false);
                  onSendTextOrGif("", gif);
                }}
              >
                <Image
                  source={{ uri: gif.previewUrl }}
                  style={{ width: 96, height: 76, borderRadius: 12 }}
                  contentFit="cover"
                />
              </MotionPressable>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
});
