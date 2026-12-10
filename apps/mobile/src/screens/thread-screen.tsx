import { FlashList, type FlashListRef, type ListRenderItem } from "@shopify/flash-list";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import {
  ArrowDown,
  ArrowLeft,
  Eye,
  Mic,
  MoreVertical,
  Reply,
  ShieldCheck,
  X,
} from "lucide-react-native";
import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Pressable,
  ScrollView,
  Text,
  View,
  type ScrollViewProps,
} from "react-native";
import {
  KeyboardAvoidingView,
  KeyboardChatScrollView,
  KeyboardGestureArea,
  KeyboardStickyView,
  type KeyboardChatScrollViewRef,
} from "react-native-keyboard-controller";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutDown,
  LinearTransition,
  ReduceMotion,
  ZoomIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { REPORT_REASONS, type ChatGif, type ChatMessage } from "@antidote/shared";
import { introductionFor } from "@antidote/shared/match-intro";
import { ImageLightbox } from "@/components/image-lightbox";
import { MotionPressable } from "@/components/motion-pressable";
import { PartnerProfileModal } from "@/components/partner-profile-modal";
import { SheetModal } from "@/components/sheet-modal";
import { StoryMomentsCard } from "@/components/story-moments-card";
import {
  ThreadComposer,
  type SendAttempt,
  type ThreadComposerHandle,
} from "@/components/thread-composer";
import {
  ThreadMessageOverlay,
  type MessageAnchorRect,
} from "@/components/thread-message-overlay";
import { VideoAvatar } from "@/components/video-avatar";
import { ThreadAction, ThreadSharedQuestion } from "@/components/thread-shared-question";
import { ThreadVoicePlayer } from "@/components/thread-voice-player";
import { useAuth } from "@/lib/auth-context";
import {
  hasConversationPilotResponse,
  markConversationRead,
  submitConversationPilotResponse,
} from "@/lib/conversation-inbox";
import {
  fetchConversationPartners,
  fetchSharedProfileVideos,
  readConversationStatus,
  setConversationChoice,
  type ConversationChoice,
} from "@/lib/conversations";
import { useHaptic } from "@/lib/haptics";
import { readSharedQuestion } from "@/lib/shared-question";
import { deleteLocalVoiceDraft, kv, readLocalVoiceDraft } from "@/lib/storage";
import {
  saveChatMessage,
  sendChatImageFile,
  supabase,
  toggleMessageReaction,
  uploadVoiceMessageFile,
} from "@/lib/supabase";
import { useAppTheme } from "@/lib/theme-context";
import { mergeThreadMessages, useThreadMessages, useThreadPresence } from "@/lib/thread-messages";
import { createUuid } from "@/lib/uuid";

const visibleContent = { startRenderingFromBottom: true, autoscrollToBottomThreshold: 0.1 };
type OptionPanel = "menu" | "confirm" | "report";

const chatEaseOut = Easing.bezier(0.22, 1, 0.36, 1);
const reactionEnter = ZoomIn.springify()
  .damping(20)
  .stiffness(340)
  .mass(0.65)
  .reduceMotion(ReduceMotion.System);
const reactionLayout = LinearTransition.springify()
  .damping(24)
  .stiffness(300)
  .reduceMotion(ReduceMotion.System);
const activityEnter = FadeInDown.duration(180).easing(chatEaseOut).reduceMotion(ReduceMotion.System);
const activityExit = FadeOutDown.duration(130).reduceMotion(ReduceMotion.System);
const headerStatusEnter = FadeIn.duration(150).reduceMotion(ReduceMotion.System);
const headerStatusExit = FadeOut.duration(110).reduceMotion(ReduceMotion.System);

function TypingDot({ index }: { index: number }) {
  const { palette } = useAppTheme();
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      pulse.set(0.5);
      return;
    }
    pulse.set(
      withDelay(
        index * 150,
        withRepeat(
          withSequence(
            withTiming(1, { duration: 300, easing: chatEaseOut, reduceMotion: ReduceMotion.System }),
            withTiming(0, { duration: 340, easing: chatEaseOut, reduceMotion: ReduceMotion.System }),
            withDelay(240, withTiming(0, { duration: 10 })),
          ),
          -1,
          false,
        ),
      ),
    );
  }, [index, pulse, reduceMotion]);

  const dotStyle = useAnimatedStyle(() => {
    const p = pulse.get();
    return {
      opacity: 0.42 + p * 0.58,
      transform: [{ translateY: -3.5 * p }, { scale: 0.9 + p * 0.15 }],
    };
  });

  return (
    <Animated.View
      style={[
        {
          width: 7,
          height: 7,
          borderRadius: 3.5,
          backgroundColor: palette.mutedForeground,
        },
        dotStyle,
      ]}
    />
  );
}

function PartnerTypingBubble({ kind }: { kind: "typing" | "recording" }) {
  const { palette } = useAppTheme();
  return (
    <Animated.View
      entering={activityEnter}
      exiting={activityExit}
      style={{
        alignSelf: "flex-start",
        backgroundColor: palette.surface,
        borderWidth: 1.5,
        borderColor: palette.inkBorder,
        borderRadius: 20,
        borderBottomLeftRadius: 4,
        borderCurve: "continuous",
        paddingHorizontal: 14,
        paddingVertical: kind === "recording" ? 9 : 12,
        flexDirection: "row",
        alignItems: "center",
        gap: kind === "recording" ? 7 : 5,
      }}
    >
      {kind === "recording" ? (
        <>
          <Mic size={14} color={palette.accentInk} />
          <Text style={{ color: palette.accentInk, fontSize: 13, fontWeight: "600" }}>
            Nahráva hlasovku…
          </Text>
        </>
      ) : (
        <>
          <TypingDot index={0} />
          <TypingDot index={1} />
          <TypingDot index={2} />
        </>
      )}
    </Animated.View>
  );
}

const ThreadMessageRow = memo(function ThreadMessageRow({
  item,
  target,
  isAudioActive,
  shouldAnimateEntry,
  failedAttempt,
  onRetry,
  onAnimatedEntry,
  onLongPress,
  onPreviewImage,
  onPlayVoice,
  onToggleReaction,
}: {
  item: ChatMessage;
  target: string;
  isAudioActive: boolean;
  shouldAnimateEntry: boolean;
  failedAttempt?: SendAttempt;
  onRetry: (attempt: SendAttempt) => void;
  onAnimatedEntry: (id: string) => void;
  onLongPress: (message: ChatMessage, rect: MessageAnchorRect | null) => void;
  onPreviewImage: (url: string) => void;
  onPlayVoice: (id: string) => void;
  onToggleReaction: (message: ChatMessage, emoji: string) => void;
}) {
  const { palette } = useAppTheme();
  const reduceMotion = useReducedMotion();
  const bubbleRef = useRef<React.ComponentRef<typeof View>>(null);
  const mine = item.from === "me";
  const audio = item.media?.kind === "audio";
  const visualOnly =
    (item.media?.kind === "image" || item.media?.kind === "gif") &&
    !item.text &&
    !item.replyContext;
  const accentBubble = mine && !audio && !visualOnly;

  const entryProgress = useSharedValue(1);
  const pressScale = useSharedValue(1);
  const renderedId = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (target !== "Cell" || renderedId.current === item.id) return;
    renderedId.current = item.id;
    entryProgress.set(1);
    pressScale.set(1);
    if (!shouldAnimateEntry) return;
    onAnimatedEntry(item.id);
    if (reduceMotion) return;
    entryProgress.set(0);
    entryProgress.set(
      withSpring(1, {
        damping: 24,
        stiffness: 310,
        mass: 0.72,
        reduceMotion: ReduceMotion.System,
      }),
    );
  }, [entryProgress, item.id, onAnimatedEntry, pressScale, reduceMotion, shouldAnimateEntry, target]);

  const rowAnimatedStyle = useAnimatedStyle(() => {
    const p = entryProgress.get();
    return {
      opacity: p,
      transform: [
        { translateY: (1 - p) * 14 },
        { scale: (0.94 + p * 0.06) * pressScale.get() },
      ],
    };
  });

  const triggerLongPress = () => {
    const node = bubbleRef.current;
    if (node && typeof node.measureInWindow === "function") {
      node.measureInWindow((x, y, width, height) => {
        onLongPress(item, width > 0 && height > 0 ? { x, y, width, height } : null);
      });
      return;
    }
    onLongPress(item, null);
  };

  return (
    <Animated.View
      style={[
        { alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "88%", marginBottom: 10 },
        rowAnimatedStyle,
      ]}
    >
      <View ref={bubbleRef} collapsable={false}>
        <Pressable
          onPressIn={() => {
            if (!reduceMotion) {
              pressScale.set(
                withTiming(0.98, {
                  duration: 110,
                  easing: chatEaseOut,
                  reduceMotion: ReduceMotion.System,
                }),
              );
            }
          }}
          onPressOut={() => {
            if (!reduceMotion) {
              pressScale.set(
                withTiming(1, {
                  duration: 150,
                  easing: chatEaseOut,
                  reduceMotion: ReduceMotion.System,
                }),
              );
            }
          }}
          onLongPress={failedAttempt ? undefined : triggerLongPress}
          delayLongPress={240}
          style={{
            width: audio ? "100%" : undefined,
            backgroundColor: visualOnly
              ? "transparent"
              : accentBubble
                ? palette.accent
                : mine
                  ? palette.secondary
                  : palette.surface,
            borderWidth: visualOnly ? 0 : 1.5,
            borderColor: visualOnly ? "transparent" : palette.inkBorder,
            borderRadius: 20,
            borderBottomRightRadius: visualOnly ? 20 : mine ? 4 : 20,
            borderBottomLeftRadius: visualOnly ? 20 : mine ? 20 : 4,
            borderCurve: "continuous",
            paddingHorizontal: visualOnly ? 0 : 14,
            paddingVertical: visualOnly ? 0 : 10,
            gap: 6,
          }}
        >
        {item.replyContext && (
          <Text
            selectable
            accessibilityLabel={"Odpoveď na správu. " + item.replyContext}
            style={{
              color: accentBubble ? palette.accentForeground : palette.mutedForeground,
              fontSize: 12,
              borderLeftWidth: 1,
              borderColor: accentBubble ? palette.accentForeground : palette.border,
              paddingLeft: 8,
            }}
          >
            {item.replyContext}
          </Text>
        )}

        {item.media?.kind === "gif" && (
          <Image
            accessibilityLabel={item.media.label ?? "GIF"}
            source={{ uri: item.media.url }}
            style={{ width: 180, height: 140, borderRadius: 12 }}
            contentFit="contain"
          />
        )}

        {item.media?.kind === "image" && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Zväčšiť fotku"
            style={{ alignSelf: "center" }}
            onPress={() => onPreviewImage(item.media!.url)}
            onLongPress={triggerLongPress}
          >
            <Image
              accessibilityLabel={item.media.label ?? "Fotka"}
              source={{ uri: item.media.url }}
              style={{ width: 220, height: 220, borderRadius: 18 }}
              contentFit="cover"
            />
          </Pressable>
        )}

        {item.media?.kind === "audio" &&
          (target === "Measurement" ? (
            <View style={{ minHeight: 66 }} />
          ) : (
            <ThreadVoicePlayer
              key={item.id}
              id={item.id}
              url={item.media.url}
              duration={item.media.duration}
              label={mine ? "Tvoja hlasovka" : "Hlasová správa"}
              received={!mine}
              active={isAudioActive}
              onActivate={onPlayVoice}
            />
          ))}

        {item.text ? (
          <Text
            selectable
            style={{
              color: accentBubble ? palette.accentForeground : palette.foreground,
              fontSize: 15,
              lineHeight: 21,
            }}
          >
            {item.text}
          </Text>
        ) : null}
      </Pressable>
      </View>
      {failedAttempt && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Správu sa nepodarilo odoslať. Odoslať znova"
          hitSlop={8}
          onPress={() => onRetry(failedAttempt)}
          style={{ alignSelf: "flex-end", paddingVertical: 6 }}
        >
          <Text style={{ color: palette.destructive, fontSize: 12, fontWeight: "600" }}>
            Neodoslané · Skúsiť znova
          </Text>
        </Pressable>
      )}
      {!!item.reactions?.length && (
        <Animated.View
          layout={reactionLayout}
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 4,
            marginTop: 4,
            alignSelf: mine ? "flex-end" : "flex-start",
          }}
        >
          {item.reactions.map((reaction) => (
            <Animated.View key={reaction.emoji} entering={reactionEnter} layout={reactionLayout}>
              <MotionPressable
                accessibilityRole="button"
                onPress={() => onToggleReaction(item, reaction.emoji)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 999,
                  backgroundColor: reaction.mine ? palette.resonanceGlow : palette.surface,
                  borderWidth: 1,
                  borderColor: reaction.mine ? palette.accent : palette.border,
                }}
              >
                <Text style={{ fontSize: 13 }}>{reaction.emoji}</Text>
                {reaction.count > 1 && (
                  <Text style={{ color: palette.foreground, fontSize: 11, fontWeight: "700" }}>
                    {reaction.count}
                  </Text>
                )}
              </MotionPressable>
            </Animated.View>
          ))}
        </Animated.View>
      )}
    </Animated.View>
  );
});

function ThreadModal({
  title,
  onClose,
  onBack,
  children,
}: {
  title: string;
  onClose: () => void;
  onBack?: () => void;
  children: React.ReactNode;
}) {
  const { palette } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(true);
  const requestClose = onBack ?? (() => setVisible(false));
  return (
    <SheetModal visible={visible} onRequestClose={requestClose} onClosed={onClose}>
      <KeyboardAvoidingView
        behavior={process.env.EXPO_OS === "ios" ? "padding" : "height"}
        style={{ flex: 1, backgroundColor: palette.background, paddingTop: insets.top }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            padding: 14,
            borderBottomWidth: 1,
            borderColor: palette.border,
            backgroundColor: palette.glassBgStrong,
          }}
        >
          <Text
            accessibilityRole="header"
            style={{ flex: 1, color: palette.foreground, fontSize: 20, fontWeight: "700" }}
          >
            {title}
          </Text>
          <MotionPressable
            accessibilityRole="button"
            accessibilityLabel="Zavrieť"
            style={{
              width: 44,
              height: 44,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 22,
              backgroundColor: palette.muted,
            }}
            onPress={requestClose}
          >
            <X size={20} color={palette.foreground} />
          </MotionPressable>
        </View>
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 16 + insets.bottom, gap: 12 }}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SheetModal>
  );
}

export function ThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  if (!id || !user?.id) return null;
  return <Thread key={user.id + ":" + id} matchId={id} userId={user.id} />;
}

function Thread({ matchId, userId }: { matchId: string; userId: string }) {
  const { palette } = useAppTheme();
  const { profile } = useAuth();
  const router = useRouter();
  const isFocused = useIsFocused();
  const haptic = useHaptic();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const listRef = useRef<FlashListRef<ChatMessage>>(null);
  const composerRef = useRef<ThreadComposerHandle>(null);
  const pendingReplyFocus = useRef(false);
  const sendLock = useRef(false);
  const sendingTextIds = useRef(new Set<string>());
  const choiceLock = useRef(false);
  const lastReadId = useRef<string | null>(null);
  const [savedMsgDraft, setSavedMsgDraft] = useState(() =>
    readLocalVoiceDraft(userId, matchId, "message"),
  );
  const voiceId = useRef<string | null>(savedMsgDraft?.id ?? null);
  const [sentMessages, setSentMessages] = useState<ChatMessage[]>([]);
  const [threadStartReached, setThreadStartReached] = useState(false);
  const [atLatest, setAtLatest] = useState(true);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyToMessageId, setReplyToMessageId] = useState<string | null>(null);
  const [actionState, setActionState] = useState<{
    message: ChatMessage;
    rect: MessageAnchorRect | null;
  } | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const mountTimeRef = useRef(Date.now());
  const animatedIdsRef = useRef(new Set<string>());
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [failedSends, setFailedSends] = useState<Record<string, SendAttempt | undefined>>({});
  const [voiceFailed, setVoiceFailed] = useState(false);
  const [optionPanel, setOptionPanel] = useState<OptionPanel | null>(null);
  const [choicePending, setChoicePending] = useState(false);
  const [choiceFailed, setChoiceFailed] = useState(false);
  const [feedbackPending, setFeedbackPending] = useState(false);
  const [feedbackFailed, setFeedbackFailed] = useState(false);
  const feedbackKey = "reson:pilot-feedback-skipped:" + userId + ":" + matchId;
  const [feedbackSkipped, setFeedbackSkipped] = useState(() => Boolean(kv.get(feedbackKey)));
  const composerHeightSV = useSharedValue(64 + Math.max(10, insets.bottom));
  const [composerHeight, setComposerHeight] = useState(64 + Math.max(10, insets.bottom));
  const ChatScrollComponent = useMemo(() => {
    const Component = React.forwardRef<KeyboardChatScrollViewRef, ScrollViewProps>((props, ref) => (
      <KeyboardChatScrollView
        {...props}
        ref={ref}
        keyboardLiftBehavior="whenAtEnd"
        offset={insets.bottom}
        extraContentPadding={composerHeightSV}
        onEndVisible={setAtLatest}
      />
    ));
    Component.displayName = "ThreadChatScrollView";
    return Component;
  }, [composerHeightSV, insets.bottom]);
  const handleComposerHeight = useCallback(
    (height: number) => {
      composerHeightSV.set(height);
      setComposerHeight((prev) => (Math.abs(prev - height) > 1 ? height : prev));
    },
    [composerHeightSV],
  );

  const matchRowQuery = useQuery({
    queryKey: ["match-row", matchId, userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("matches")
        .select("user_p, user_q")
        .eq("id", matchId)
        .single();
      if (error) throw error;
      const partnerId = data.user_p === userId ? data.user_q : data.user_p;
      return (await fetchConversationPartners([partnerId]))[0] ?? null;
    },
  });
  const statusKey = ["thread-status", matchId, userId] as const;
  const statusQuery = useQuery({
    queryKey: statusKey,
    queryFn: () => readConversationStatus(matchId, userId),
    refetchInterval: (query) => {
      const current = query.state.data;
      return isFocused && current?.status === "active" && current.consent_pending ? 4000 : false;
    },
  });
  const status = statusQuery.data;
  const active = status?.status === "active";
  const questionQuery = useQuery({
    queryKey: ["shared-question", matchId, userId],
    queryFn: () => readSharedQuestion(matchId),
    refetchInterval: (query) => {
      const q = query.state.data;
      if (!isFocused || !active || !q || q.skipped || !q.required) return false;
      const ready = q.voice_required
        ? Boolean(q.own_voice_path && q.partner_voice_path)
        : Boolean(q.own_answer && q.partner_answer);
      return ready ? false : 4000;
    },
  });
  const history = useThreadMessages(matchId, userId, active || statusQuery.isPending);
  const { refresh: refreshHistory } = history;
  const confirmedIds = useMemo(
    () => new Set(history.messages.map((message) => message.id)),
    [history.messages],
  );
  const { partnerActivity, broadcastActivity } = useThreadPresence(matchId, userId, Boolean(active));
  const messages = useMemo(
    () => mergeThreadMessages(sentMessages, history.messages),
    [sentMessages, history.messages],
  );
  useEffect(() => {
    if (!savedMsgDraft || !history.messages.some((message) => message.id === savedMsgDraft.id))
      return;
    try {
      deleteLocalVoiceDraft(userId, matchId, "message");
    } catch {
      // The persisted recording is already present in the conversation.
    }
    voiceId.current = null;
    setSavedMsgDraft(null);
    void queryClient.invalidateQueries({ queryKey: ["inbox", userId] });
  }, [history.messages, matchId, queryClient, savedMsgDraft, userId]);
  const question = questionQuery.data;
  const chatUnlocked =
    active &&
    (messages.length > 0 ||
      (question !== undefined &&
        (!question?.required ||
          (question.voice_required
            ? Boolean(question.own_voice_path && question.partner_voice_path)
            : Boolean(question.own_answer && question.partner_answer)))));
  const latestIncomingId = messages.findLast((message) => message.from === "them")?.id;
  const pilotFeedbackQuery = useQuery({
    queryKey: ["pilot-feedback", matchId, userId],
    enabled: Boolean(
      active &&
      latestIncomingId &&
      messages.some((message) => message.from === "me") &&
      !feedbackSkipped,
    ),
    queryFn: () => hasConversationPilotResponse(matchId),
  });
  const partner = matchRowQuery.data;
  const reflection = partner?.shared_reflection?.trim();
  const introduction = partner && introductionFor(profile?.topPriority, partner);
  const videosQuery = useQuery({
    queryKey: ["shared-videos", matchId, partner?.id, userId],
    enabled: Boolean(active && status?.is_unlocked && partner?.id),
    queryFn: () => fetchSharedProfileVideos(partner!.id),
    staleTime: 15 * 60_000,
    gcTime: 30 * 60_000,
  });

  useEffect(() => {
    if (!isFocused || !atLatest || optionPanel || !latestIncomingId || !active) return;
    let live = true;
    let marking = false;
    async function mark() {
      if (
        !live ||
        marking ||
        AppState.currentState !== "active" ||
        lastReadId.current === latestIncomingId
      )
        return;
      marking = true;
      try {
        await markConversationRead(matchId, latestIncomingId!);
        if (live) lastReadId.current = latestIncomingId!;
        void queryClient.invalidateQueries({ queryKey: ["inbox", userId] });
      } catch {
        // Retry the read marker when the thread returns to the foreground.
      } finally {
        marking = false;
      }
    }
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void mark();
    });
    void mark();
    return () => {
      live = false;
      subscription.remove();
    };
  }, [active, atLatest, isFocused, latestIncomingId, matchId, optionPanel, queryClient, userId]);

  const jumpToLatest = useCallback(() => {
    void listRef.current?.scrollToEnd({ animated: true });
  }, []);

  const deliverTextOrGif = useCallback(
    async (attempt: SendAttempt) => {
      if (!chatUnlocked || sendingTextIds.current.has(attempt.id)) return;
      sendingTextIds.current.add(attempt.id);
      setFailedSends((previous) => {
        if (!previous[attempt.id]) return previous;
        const next = { ...previous };
        delete next[attempt.id];
        return next;
      });
      try {
        const row = await saveChatMessage(
          matchId,
          userId,
          attempt.text,
          attempt.gif?.url,
          attempt.id,
          attempt.reply,
          attempt.replyId,
        );
        setSentMessages((previous) =>
          previous.map((message) =>
            message.id === row.id
              ? {
                  ...message,
                  replyContext: row.reply_context ?? undefined,
                  replyToMessageId: row.reply_to_message_id ?? undefined,
                  ts: Date.parse(row.created_at),
                  createdAt: row.created_at,
                }
              : message,
          ),
        );
        refreshHistory();
        void queryClient.invalidateQueries({ queryKey: ["inbox", userId] });
      } catch {
        setFailedSends((previous) => ({ ...previous, [attempt.id]: attempt }));
        refreshHistory();
        haptic("warning");
      } finally {
        sendingTextIds.current.delete(attempt.id);
      }
    },
    [chatUnlocked, haptic, matchId, queryClient, refreshHistory, userId],
  );

  const sendTextOrGif = useCallback(
    (rawText: string, gif?: ChatGif) => {
      const text = gif ? "" : rawText.trim();
      if (!chatUnlocked || (!text && !gif)) return;
      const attempt: SendAttempt = {
        id: createUuid(),
        text,
        gif,
        reply: gif ? undefined : (replyTo ?? undefined),
        replyId: gif ? undefined : (replyToMessageId ?? undefined),
      };
      setPhotoError(null);
      if (!gif) {
        setReplyTo(null);
        setReplyToMessageId(null);
      }
      setSentMessages((previous) => [
        ...previous,
        {
          id: attempt.id,
          from: "me",
          text,
          replyContext: attempt.reply,
          replyToMessageId: attempt.replyId,
          ts: Date.now(),
          media: gif ? { kind: "gif", url: gif.url, label: gif.label } : undefined,
        },
      ]);
      broadcastActivity(null);
      haptic("tap");
      if (!atLatest) requestAnimationFrame(jumpToLatest);
      void deliverTextOrGif(attempt);
    },
    [atLatest, broadcastActivity, chatUnlocked, deliverTextOrGif, haptic, jumpToLatest, replyTo, replyToMessageId],
  );

  const sendPhoto = useCallback(async () => {
    if (!chatUnlocked || sendLock.current) return;
    sendLock.current = true;
    setPhotoError(null);
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.85,
      });
      if (picked.canceled || !picked.assets[0]?.uri) return;
      setSending(true);
      const id = createUuid();
      const { row, signedUrl } = await sendChatImageFile(
        matchId,
        userId,
        picked.assets[0].uri,
        id,
        replyToMessageId ?? undefined,
      );
      setSentMessages((previous) =>
        mergeThreadMessages(previous, [
          {
            id: row.id,
            from: "me",
            text: "",
            replyContext: row.reply_context ?? undefined,
            replyToMessageId: row.reply_to_message_id ?? undefined,
            ts: Date.parse(row.created_at),
            createdAt: row.created_at,
            media: signedUrl ? { kind: "image", url: signedUrl, label: "Fotka" } : undefined,
          },
        ]),
      );
      if (!atLatest) requestAnimationFrame(jumpToLatest);
      setReplyTo(null);
      setReplyToMessageId(null);
      refreshHistory();
      void queryClient.invalidateQueries({ queryKey: ["inbox", userId] });
      haptic("success");
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Fotku sa nepodarilo odoslať.");
      haptic("warning");
    } finally {
      sendLock.current = false;
      setSending(false);
    }
  }, [atLatest, chatUnlocked, haptic, jumpToLatest, matchId, queryClient, refreshHistory, replyToMessageId, userId]);

  const toggleReaction = useCallback(
    async (message: ChatMessage, emoji: string) => {
      const mine = Boolean(message.reactions?.find((r) => r.mine && r.emoji === emoji));
      setActionState(null);
      try {
        await toggleMessageReaction(message.id, userId, emoji, mine);
        haptic("tap");
        refreshHistory();
      } catch {
        haptic("error");
      }
    },
    [haptic, refreshHistory, userId],
  );

  const sendVoice = useCallback(
    async (uri: string, duration: number) => {
      if (!chatUnlocked || sendLock.current) return;
      sendLock.current = true;
      setSending(true);
      setVoiceFailed(false);
      const id = (voiceId.current ??= createUuid());
      try {
        await uploadVoiceMessageFile(
          matchId,
          userId,
          savedMsgDraft?.id === id ? savedMsgDraft.uri : uri,
          duration,
          id,
        );
        voiceId.current = null;
        setSavedMsgDraft(null);
        broadcastActivity(null);
        try {
          deleteLocalVoiceDraft(userId, matchId, "message");
        } catch {
          // The server already saved the draft under its original ID.
        }
        jumpToLatest();
        refreshHistory();
        void queryClient.invalidateQueries({ queryKey: ["inbox", userId] });
        haptic("success");
      } catch {
        setVoiceFailed(true);
        haptic("warning");
      } finally {
        sendLock.current = false;
        setSending(false);
      }
    },
    [broadcastActivity, chatUnlocked, haptic, jumpToLatest, matchId, queryClient, refreshHistory, savedMsgDraft, userId],
  );

  const backToInbox = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/messages");
  };

  const handleChoice = async (choice: ConversationChoice) => {
    if (choiceLock.current) return;
    choiceLock.current = true;
    setChoicePending(true);
    setChoiceFailed(false);
    try {
      const next = await setConversationChoice(matchId, choice);
      await queryClient.cancelQueries({ queryKey: statusKey });
      queryClient.setQueryData(statusKey, next);
      void queryClient.invalidateQueries({ queryKey: ["inbox", userId] });
      if (next.status === "deleted") {
        haptic("warning");
        setOptionPanel(null);
        backToInbox();
      } else {
        haptic("success");
        if (next.is_unlocked && !status?.is_unlocked) {
          void queryClient.invalidateQueries({ queryKey: ["inbox-unlocked-videos", userId] });
          requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset: 0, animated: true }));
        }
      }
    } catch {
      haptic("error");
      setChoiceFailed(true);
    } finally {
      choiceLock.current = false;
      setChoicePending(false);
    }
  };

  const submitFeedback = async (continues: boolean) => {
    if (feedbackPending) return;
    setFeedbackPending(true);
    setFeedbackFailed(false);
    try {
      await submitConversationPilotResponse(matchId, continues);
      queryClient.setQueryData(["pilot-feedback", matchId, userId], true);
    } catch {
      setFeedbackFailed(true);
    } finally {
      setFeedbackPending(false);
    }
  };

  const showLoadError =
    !status ||
    (active && ((history.failed && messages.length === 0) || (!chatUnlocked && questionQuery.isError)));
  const loading =
    statusQuery.isLoading ||
    (active && !messages.length && (questionQuery.isLoading || history.loading));
  const showInlineVideos = threadStartReached || messages.length === 0;
  const handleThreadStart = () => {
    if (status?.is_unlocked) setThreadStartReached(true);
    if (history.olderCursor && !history.olderFailed) void history.loadOlder();
  };
  const sharedQuestion = question && (
    <ThreadSharedQuestion
      matchId={matchId}
      userId={userId}
      question={question}
      name={partner?.name ?? "Druhá osoba"}
      playingId={isFocused ? playingId : null}
      onPlay={setPlayingId}
      onRecordingChange={(recording) => broadcastActivity(recording ? "recording" : null)}
      onReply={(answer) => {
        setReplyTo(answer);
        setReplyToMessageId(null);
        composerRef.current?.focusInput();
      }}
    />
  );

  const handleLongPressMessage = useCallback(
    (message: ChatMessage, rect: MessageAnchorRect | null) => {
      haptic("tap");
      setActionState({ message, rect });
    },
    [haptic],
  );
  const handleAnimatedEntry = useCallback((messageId: string) => {
    animatedIdsRef.current.add(messageId);
  }, []);
  const openPartnerProfile = useCallback(() => {
    if (!partner) return;
    haptic("tap");
    setPlayingId(null);
    setProfileModalOpen(true);
  }, [haptic, partner]);
  const handleReplyFromOverlay = useCallback((message: ChatMessage) => {
    const snippet =
      message.text.trim() ||
      (message.media?.kind === "audio"
        ? "Hlasová správa"
        : message.media?.kind === "image"
          ? "Fotka"
          : "GIF");
    setReplyTo(snippet);
    setReplyToMessageId(message.id);
    pendingReplyFocus.current = true;
    setActionState(null);
  }, []);
  useEffect(() => {
    if (actionState || !pendingReplyFocus.current) return;
    pendingReplyFocus.current = false;
    if (!isFocused) return;

    const frame = requestAnimationFrame(() => composerRef.current?.focusInput());
    return () => cancelAnimationFrame(frame);
  }, [actionState, isFocused]);
  const hasPartnerActivity = Boolean(partnerActivity);
  useLayoutEffect(() => {
    if (!hasPartnerActivity || !atLatest) return;
    const frame = requestAnimationFrame(jumpToLatest);
    return () => cancelAnimationFrame(frame);
  }, [atLatest, hasPartnerActivity, jumpToLatest]);
  const handleClearReply = useCallback(() => {
    setReplyTo(null);
    setReplyToMessageId(null);
  }, []);
  const handleDraftChange = useCallback(
    (draft: ReturnType<typeof readLocalVoiceDraft>, id: string | null) => {
      voiceId.current = id;
      setVoiceFailed(false);
      setSavedMsgDraft(draft);
      void queryClient.invalidateQueries({ queryKey: ["inbox", userId] });
    },
    [queryClient, userId],
  );
  const handleVoiceCancel = useCallback(() => {
    broadcastActivity(null);
  }, [broadcastActivity]);
  const handleStopPlaying = useCallback(() => {
    setPlayingId(null);
  }, []);
  const handleToggleReaction = useCallback(
    (message: ChatMessage, emoji: string) => {
      void toggleReaction(message, emoji);
    },
    [toggleReaction],
  );
  const handleMessageFromProfile = useCallback(() => {
    setTimeout(() => composerRef.current?.focusInput(), 80);
  }, []);
  const renderMessage = useCallback<ListRenderItem<ChatMessage>>(
    ({ item, target }) => (
      <ThreadMessageRow
        item={item}
        target={target}
        isAudioActive={isFocused && playingId === item.id}
        shouldAnimateEntry={item.ts >= mountTimeRef.current && !animatedIdsRef.current.has(item.id)}
        failedAttempt={confirmedIds.has(item.id) ? undefined : failedSends[item.id]}
        onRetry={deliverTextOrGif}
        onAnimatedEntry={handleAnimatedEntry}
        onLongPress={handleLongPressMessage}
        onPreviewImage={setPreviewImageUrl}
        onPlayVoice={setPlayingId}
        onToggleReaction={handleToggleReaction}
      />
    ),
    [confirmedIds, deliverTextOrGif, failedSends, handleAnimatedEntry, handleLongPressMessage, handleToggleReaction, isFocused, playingId],
  );

  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      {/* Header */}
      <View
        style={{
          paddingTop: insets.top + 10,
          paddingBottom: 12,
          paddingHorizontal: 14,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          borderBottomWidth: 1,
          borderBottomColor: palette.border,
          backgroundColor: palette.glassBgStrong,
        }}
      >
        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel="Späť na správy"
          onPress={backToInbox}
          style={{
            width: 44,
            height: 44,
            borderRadius: 999,
            backgroundColor: palette.muted,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <ArrowLeft size={18} color={palette.foreground} />
        </MotionPressable>

        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>
          {status?.is_unlocked && videosQuery.data?.[0] && (
            <VideoAvatar
              videoUrl={videosQuery.data[0]}
              name={partner?.name ?? "Rozhovor"}
              seed={partner?.id ?? matchId}
              paused={profileModalOpen || !isFocused}
              size={38}
              accessibilityLabel="Zobraziť profil"
              onPress={openPartnerProfile}
            />
          )}
          <Pressable
            accessibilityRole={partner ? "button" : undefined}
            accessibilityLabel={partner ? `Zobraziť profil ${partner.name}` : undefined}
            disabled={!partner}
            onPress={openPartnerProfile}
            style={{ flex: 1 }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text
                accessibilityRole="header"
                numberOfLines={1}
                style={{ color: palette.foreground, fontSize: 18, fontWeight: "800" }}
              >
                {partner?.name ?? "Rozhovor"}
              </Text>
              {partner?.liveness_verified && (
                <ShieldCheck size={15} color={palette.accentInk} accessibilityLabel="Overený profil" />
              )}
            </View>
            {partnerActivity ? (
              <Animated.Text
                key={`activity-${partnerActivity}`}
                entering={headerStatusEnter}
                exiting={headerStatusExit}
                numberOfLines={1}
                style={{ color: palette.accentInk, fontSize: 12, fontWeight: "600" }}
              >
                {partnerActivity === "recording" ? "Nahráva hlasovku…" : "Píše…"}
              </Animated.Text>
            ) : partner?.city && !(question?.voice_required && !chatUnlocked) ? (
              <Animated.Text
                key="city"
                entering={headerStatusEnter}
                exiting={headerStatusExit}
                numberOfLines={1}
                style={{ color: palette.mutedForeground, fontSize: 12 }}
              >
                {partner.city}
              </Animated.Text>
            ) : null}
          </Pressable>
        </View>

        {active && (
          <MotionPressable
            accessibilityRole="button"
            accessibilityLabel="Možnosti rozhovoru"
            onPress={() => {
              setPlayingId(null);
              setChoiceFailed(false);
              setOptionPanel("menu");
            }}
            style={{
              width: 44,
              height: 44,
              borderRadius: 999,
              backgroundColor: palette.muted,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <MoreVertical size={18} color={palette.foreground} />
          </MotionPressable>
        )}
      </View>

      {loading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator
            accessibilityLabel="Načítavam rozhovor"
            size="large"
            color={palette.accent}
          />
        </View>
      ) : showLoadError ? (
        <View style={{ padding: 18, gap: 8 }}>
          <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
            {!chatUnlocked && questionQuery.isError
              ? "Spoločnú otázku sa nepodarilo načítať."
              : "Rozhovor sa nepodarilo načítať."}
          </Text>
          <ThreadAction
            label="Skúsiť znova"
            onPress={() => {
              void statusQuery.refetch();
              void matchRowQuery.refetch();
              void questionQuery.refetch();
              history.refresh();
            }}
          />
        </View>
      ) : !active ? (
        <Text style={{ color: palette.foreground, padding: 18 }}>Rozhovor je ukončený.</Text>
      ) : !chatUnlocked ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, paddingBottom: 16 + insets.bottom }}
        >
          {sharedQuestion}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>
          {history.failed && (
            <View style={{ padding: 12, gap: 5 }}>
              <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                Rozhovor sa nepodarilo načítať.
              </Text>
              <ThreadAction label="Skúsiť znova" onPress={history.refresh} />
            </View>
          )}
          {/* Messages */}
          <KeyboardGestureArea
            interpolator="ios"
            textInputNativeID="thread-composer-input"
            offset={composerHeight}
            style={{ flex: 1 }}
          >
            <FlashList
              ref={listRef}
              renderScrollComponent={ChatScrollComponent}
              data={messages}
              extraData={isFocused ? playingId : null}
              keyExtractor={(m) => m.id}
              getItemType={(item) => item.media?.kind ?? "text"}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              maintainVisibleContentPosition={visibleContent}
              onStartReachedThreshold={0.35}
              onStartReached={
                (status.is_unlocked && !showInlineVideos) ||
                (history.olderCursor && !history.olderFailed)
                  ? handleThreadStart
                  : undefined
              }
              contentContainerStyle={{ padding: 14 }}
            ListHeaderComponent={
              (question && !question.skipped) || status.is_unlocked || history.olderCursor ? (
                <View style={{ gap: 12, marginBottom: messages.length > 0 ? 12 : 4 }}>
                  {question && !question.skipped ? sharedQuestion : null}
                  {status.is_unlocked && (
                    <View
                      style={{
                        backgroundColor: palette.surface,
                        borderRadius: 24,
                        borderCurve: "continuous",
                        borderWidth: 1.5,
                        borderColor: palette.inkBorder,
                        padding: 14,
                        gap: 10,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <Eye size={16} color={palette.accentInk} />
                        <Text style={{ color: palette.foreground, fontWeight: "700" }}>
                          Zdieľané videá z profilu
                        </Text>
                      </View>
                      {videosQuery.isLoading ? (
                        <ActivityIndicator color={palette.accent} />
                      ) : videosQuery.isError ? (
                        <>
                          <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                            Videá sa nepodarilo načítať.
                          </Text>
                          <ThreadAction
                            label="Skúsiť znova"
                            onPress={() => void videosQuery.refetch()}
                          />
                        </>
                      ) : videosQuery.data?.length ? (
                        showInlineVideos ? (
                          <StoryMomentsCard
                            videos={videosQuery.data}
                            name={partner?.name}
                            age={partner?.age}
                            prompt={partner?.shared_reflection}
                            paused={profileModalOpen || !isFocused}
                            onPressCard={openPartnerProfile}
                          />
                        ) : (
                          <ThreadAction
                            label="Zobraziť videá"
                            onPress={() => setThreadStartReached(true)}
                          />
                        )
                      ) : (
                        <Text style={{ color: palette.mutedForeground }}>
                          Profil nemá dostupné videá.
                        </Text>
                      )}
                    </View>
                  )}
                  {history.olderCursor && (
                    <View style={{ alignItems: "center", gap: 6 }}>
                      <ThreadAction
                        label={history.olderFailed ? "Skúsiť znova" : "Načítať staršie správy"}
                        icon={
                          <View style={{ width: 16 }}>
                            {history.loadingOlder && <ActivityIndicator size="small" color={palette.accent} />}
                          </View>
                        }
                        disabled={history.loadingOlder}
                        onPress={() => void history.loadOlder()}
                      />
                      {history.olderFailed && (
                        <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                          Staršie správy sa nepodarilo načítať. Skús to znova.
                        </Text>
                      )}
                    </View>
                  )}
                </View>
              ) : null
            }
            ListEmptyComponent={
              introduction && (!question || question.skipped) ? (
                <View
                  style={{
                    backgroundColor: palette.surface,
                    borderRadius: 20,
                    padding: 16,
                    gap: 8,
                  }}
                >
                  <Text style={{ color: palette.foreground, fontWeight: "700" }}>
                    {reflection ? "Zdieľaná odpoveď" : "Otázka na úvod"}
                  </Text>
                  <Text selectable style={{ color: palette.foreground }}>
                    {introduction.text}
                  </Text>
                  {reflection && (
                    <ThreadAction
                      label="Nadviazať"
                      icon={<Reply size={16} color={palette.foreground} />}
                      onPress={() => {
                        if (sendLock.current) return;
                        setReplyTo(reflection);
                        setReplyToMessageId(null);
                        composerRef.current?.focusInput();
                      }}
                    />
                  )}
                </View>
              ) : null
            }
            ListFooterComponent={
              partnerActivity ||
              !status.is_unlocked ||
              (pilotFeedbackQuery.data === false && !feedbackSkipped) ? (
                <View style={{ gap: 10, marginTop: messages.length > 0 ? 6 : 12 }}>
                  {partnerActivity && <PartnerTypingBubble kind={partnerActivity} />}
                  {!status.is_unlocked && (
                    <View
                      style={{
                        backgroundColor: palette.surface,
                        borderRadius: 20,
                        borderCurve: "continuous",
                        borderWidth: 1.5,
                        borderColor: palette.inkBorder,
                        padding: 15,
                        gap: 8,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <Eye size={16} color={palette.accentInk} />
                        <Text style={{ color: palette.foreground, fontWeight: "700" }}>
                          Zdieľanie videí z profilu
                        </Text>
                      </View>
                      <Text style={{ color: palette.mutedForeground }}>
                        {status.consent_pending
                          ? "Súhlas uložený. Čakáme na rozhodnutie druhej osoby."
                          : "Videá sa sprístupnia, keď s tým budete obaja súhlasiť."}
                      </Text>
                      <ThreadAction
                        label={
                          status.consent_pending ? "Odvolať súhlas" : "Súhlasím so zdieľaním videí"
                        }
                        primary={!status.consent_pending}
                        disabled={choicePending}
                        onPress={() => void handleChoice(status.consent_pending ? "withdraw" : "share")}
                      />
                      {choiceFailed && !optionPanel && (
                        <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                          Voľbu sa nepodarilo uložiť. Skús to znova.
                        </Text>
                      )}
                    </View>
                  )}
                  {pilotFeedbackQuery.data === false && !feedbackSkipped && (
                    <View
                      style={{
                        backgroundColor: palette.surface,
                        borderRadius: 20,
                        padding: 15,
                        gap: 8,
                      }}
                    >
                      <Text style={{ color: palette.foreground, fontWeight: "700" }}>
                        Chcel/a by si v tomto rozhovore pokračovať?
                      </Text>
                      <Text style={{ color: palette.mutedForeground }}>
                        Odpoveď je dobrovoľná. Druhá osoba ju neuvidí.
                      </Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                        <ThreadAction
                          disabled={feedbackPending}
                          label="Áno"
                          onPress={() => void submitFeedback(true)}
                        />
                        <ThreadAction
                          disabled={feedbackPending}
                          label="Nie"
                          onPress={() => void submitFeedback(false)}
                        />
                        <ThreadAction
                          disabled={feedbackPending}
                          label="Preskočiť"
                          onPress={() => {
                            kv.set(feedbackKey, "1");
                            setFeedbackSkipped(true);
                          }}
                        />
                      </View>
                      {feedbackFailed && (
                        <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                          Odpoveď sa nepodarilo uložiť. Skús to znova.
                        </Text>
                      )}
                    </View>
                  )}
                </View>
              ) : null
            }
              renderItem={renderMessage}
            />
          </KeyboardGestureArea>

          <KeyboardStickyView
            offset={{ closed: 0, opened: insets.bottom }}
            style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}
          >
            {!atLatest && messages.length > 0 && (
              <Animated.View
                entering={headerStatusEnter}
                exiting={headerStatusExit}
                pointerEvents="box-none"
                style={{ alignItems: "center", paddingBottom: 8 }}
              >
                <ThreadAction
                  label="Na koniec"
                  onPress={jumpToLatest}
                  icon={<ArrowDown size={16} color={palette.foreground} />}
                />
              </Animated.View>
            )}
            <ThreadComposer
              ref={composerRef}
              userId={userId}
              matchId={matchId}
              replyTo={replyTo}
              replyToMessageId={replyToMessageId}
              sending={sending}
              photoError={photoError}
              voiceFailed={voiceFailed}
              savedMsgDraft={savedMsgDraft}
              initialShowVoiceRecorder={Boolean(voiceId.current)}
              onClearReply={handleClearReply}
              onSendTextOrGif={sendTextOrGif}
              onSendPhoto={sendPhoto}
              onSendVoice={sendVoice}
              onDraftChange={handleDraftChange}
              onVoiceCancel={handleVoiceCancel}
              onStopPlaying={handleStopPlaying}
              onBroadcastActivity={broadcastActivity}
              onHeightChange={handleComposerHeight}
            />
          </KeyboardStickyView>
        </View>
      )}

      {active && optionPanel && (
        <ThreadModal
          title={
            {
              menu: "Možnosti rozhovoru",
              confirm: "Ukončiť tento rozhovor?",
              report: "Nahlásiť a ukončiť",
            }[optionPanel]
          }
          onBack={
            optionPanel === "menu"
              ? undefined
              : () => {
                  setChoiceFailed(false);
                  setOptionPanel("menu");
                }
          }
          onClose={() => {
            setChoiceFailed(false);
            setOptionPanel(null);
          }}
        >
          {optionPanel === "menu" && (
            <>
              <Text style={{ color: palette.mutedForeground }}>
                Rozhovor môžeš ukončiť kedykoľvek.
              </Text>
              <ThreadAction label="Ukončiť rozhovor" onPress={() => setOptionPanel("confirm")} />
              <ThreadAction
                label="Nahlásiť a ukončiť"
                destructive
                onPress={() => setOptionPanel("report")}
              />
            </>
          )}
          {optionPanel === "confirm" && (
            <>
              <Text style={{ color: palette.mutedForeground }}>
                Po ukončení si už v tomto rozhovore nebudete môcť písať.
              </Text>
              <ThreadAction
                label="Potvrdiť ukončenie"
                disabled={choicePending}
                destructive
                onPress={() => void handleChoice("close")}
              />
              <ThreadAction
                label="Pokračovať v rozhovore"
                disabled={choicePending}
                onPress={() => setOptionPanel(null)}
              />
            </>
          )}
          {optionPanel === "report" &&
            Object.entries(REPORT_REASONS).map(([reason, label]) => (
              <ThreadAction
                key={reason}
                label={label}
                disabled={choicePending}
                onPress={() => void handleChoice(reason as ConversationChoice)}
              />
            ))}
          {choiceFailed && (
            <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
              Voľbu sa nepodarilo uložiť. Skús to znova.
            </Text>
          )}
        </ThreadModal>
      )}
      {active && (
        <ThreadMessageOverlay
          message={actionState?.message ?? null}
          anchorRect={actionState?.rect ?? null}
          onClose={() => setActionState(null)}
          onToggleReaction={(message, emoji) => void toggleReaction(message, emoji)}
          onReply={handleReplyFromOverlay}
          onPreviewImage={setPreviewImageUrl}
        />
      )}
      {active && (
        <PartnerProfileModal
          visible={profileModalOpen}
          partner={partner}
          videos={status.is_unlocked ? (videosQuery.data ?? []) : []}
          viewerTopPriority={profile?.topPriority}
          sharedQuestionText={question && !question.skipped ? question.question : null}
          onClose={() => setProfileModalOpen(false)}
          onMessagePress={handleMessageFromProfile}
        />
      )}
      {active && (
        <ImageLightbox uri={previewImageUrl} onClose={() => setPreviewImageUrl(null)} />
      )}
    </View>
  );
}
