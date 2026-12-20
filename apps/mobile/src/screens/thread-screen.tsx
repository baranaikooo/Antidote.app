import { typography } from "@/typography";
import { FlashList, type FlashListRef, type ListRenderItem } from "@shopify/flash-list";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image, type ImageSource } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import {
  ArrowDown,
  ArrowLeft,
  Eye,
  EyeOff,
  Flag,
  MessageCircleOff,
  MessageSquareText,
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
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type ScrollViewProps,
} from "react-native";
import {
  KeyboardAvoidingView,
  KeyboardChatScrollView,
  KeyboardController,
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
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  getReportReasons,
  localizeSharedQuestion,
  visibleProfileReflection,
  type ChatGif,
  type ChatMessage,
} from "@antidote/shared";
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
  type ThreadReply,
} from "@/components/thread-composer";
import {
  ThreadMessageOverlay,
  type MessageAnchorRect,
} from "@/components/thread-message-overlay";
import { ThreadPhoto } from "@/components/thread-photo";
import { VideoAvatar } from "@/components/video-avatar";
import { ThreadAction, ThreadSharedQuestion } from "@/components/thread-shared-question";
import { ThreadHistoryVoice } from "@/components/thread-voice-player";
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
import { getConversationTopics } from "@/lib/conversation-topics";
import { getPauseNotice, getResumeNotice, useDiscoveryPause } from "@/lib/discovery-pause";
import { useAppLocale } from "@/lib/locale-context";
import { readSharedQuestion } from "@/lib/shared-question";
import { deleteLocalVoiceDraft, kv, readLocalVoiceDraft } from "@/lib/storage";
import {
  saveChatMessage,
  sendChatImageFile,
  supabase,
  toggleMessageReaction,
  uploadVoiceMessageFile,
  type ThreadMessage,
} from "@/lib/supabase";
import { useAppTheme } from "@/lib/theme-context";
import { GameNotice, GamePanel } from "@/components/guess-game";
import { useGuessGame } from "@/lib/guess-game";
import { mergeThreadMessages, useThreadMessages, useThreadPresence } from "@/lib/thread-messages";
import { createUuid } from "@/lib/uuid";
import { Radius } from "@/theme";

const keepLatestOffset = { disabled: true };
const dateLocaleMap = { sk: "sk-SK", cs: "cs-CZ", en: "en-US" } as const;
const groupWindowMs = 2 * 60_000;
const timeDividerMs = 30 * 60_000;
const pauseNoticeTexts = new Set([
  getPauseNotice("sk"),
  getPauseNotice("cs"),
  getPauseNotice("en"),
  getResumeNotice("sk"),
  getResumeNotice("cs"),
  getResumeNotice("en"),
]);

function isSameDay(a: number, b: number) {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

function joinsBubble(a: ThreadMessage, b?: ThreadMessage) {
  return Boolean(
    b && a.from === b.from && !a.media && !b.media && !a.replyContext && !b.replyContext &&
    Math.abs(a.ts - b.ts) < groupWindowMs && isSameDay(a.ts, b.ts),
  );
}
type OptionPanel = "menu" | "confirm" | "report" | "topics" | "questions" | "pause" | "game";

const headerActionStyle = {
  width: 48,
  height: 48,
  alignItems: "center",
  justifyContent: "center",
} as const;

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
  const { t } = useAppLocale();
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
  const { t } = useAppLocale();
  return (
    <Animated.View
      entering={activityEnter}
      exiting={activityExit}
      style={{
        alignSelf: "flex-start",
        backgroundColor: palette.muted,
        borderRadius: Radius.lg,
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
          <Text style={{ color: palette.accentInk, fontSize: 13, fontFamily: typography.emphasis }}>
            {t("Nahráva hlasovku…", "Nahrává hlasovku…", "Recording a voice note…")}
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
  userId,
  photoSize,
  photoUploading,
  localPhotoUri,
  joinsOlder,
  joinsNewer,
  timeDivider,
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
  item: ThreadMessage;
  target: string;
  userId: string;
  photoSize: number;
  photoUploading: boolean;
  localPhotoUri?: string;
  joinsOlder: boolean;
  joinsNewer: boolean;
  timeDivider?: string;
  isAudioActive: boolean;
  shouldAnimateEntry: boolean;
  failedAttempt?: SendAttempt;
  onRetry: (attempt: SendAttempt) => void;
  onAnimatedEntry: (id: string) => void;
  onLongPress: (message: ChatMessage, rect: MessageAnchorRect | null, photo?: ImageSource) => void;
  onPreviewImage: (source: ImageSource) => void;
  onPlayVoice: (id: string) => void | false;
  onToggleReaction: (message: ChatMessage, emoji: string) => void;
}) {
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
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
      withTiming(1, {
        duration: mine ? 250 : 180,
        easing: chatEaseOut,
        reduceMotion: ReduceMotion.System,
      }),
    );
  }, [entryProgress, item.id, mine, onAnimatedEntry, pressScale, reduceMotion, shouldAnimateEntry, target]);

  const rowAnimatedStyle = useAnimatedStyle(() => {
    const p = entryProgress.get();
    return {
      opacity: p,
      transform: [
        { translateX: mine ? (1 - p) * 12 : 0 },
        { translateY: (1 - p) * (mine ? 24 : 10) },
        { scale: (0.94 + p * 0.06) * pressScale.get() },
      ],
    };
  });

  const triggerLongPress = (photo?: ImageSource) => {
    const node = bubbleRef.current;
    if (node && typeof node.measureInWindow === "function") {
      node.measureInWindow((x, y, width, height) => {
        onLongPress(item, width > 0 && height > 0 ? { x, y, width, height } : null, photo);
      });
      return;
    }
    onLongPress(item, null, photo);
  };

  const bubbleStyle = {
    backgroundColor: visualOnly
      ? "transparent"
      : accentBubble
        ? palette.accent
        : mine
          ? palette.secondary
          : palette.muted,
    borderRadius: 21,
    borderTopRightRadius: mine && joinsOlder ? 7 : 21,
    borderBottomRightRadius: mine ? (joinsNewer ? 7 : 4) : 21,
    borderTopLeftRadius: !mine && joinsOlder ? 7 : 21,
    borderBottomLeftRadius: !mine ? (joinsNewer ? 7 : 4) : 21,
    borderCurve: "continuous" as const,
    paddingHorizontal: visualOnly ? 0 : 14,
    paddingVertical: visualOnly ? 0 : 9,
    gap: 6,
  };

  const bubbleContent = (
    <>
      {item.replyContext && (
        <Text
          selectable
          accessibilityLabel={
            t("Odpoveď na správu. ", "Odpověď na zprávu. ", "Reply to message. ") + item.replyContext
          }
          style={{
            color: accentBubble ? palette.accentForeground : palette.mutedForeground,
            fontSize: 12,
            opacity: accentBubble ? 0.85 : 1,
            borderLeftWidth: accentBubble ? 2 : 1,
            borderColor: accentBubble ? "rgba(255,255,255,0.65)" : palette.border,
            paddingLeft: 8,
          }}
        >
          {item.replyContext}
        </Text>
      )}

      {item.media?.kind === "gif" && (target === "Measurement" ? (
        <View style={{ width: 180, height: 140 }} />
      ) : (
        <Image
          accessibilityLabel={item.media.label ?? "GIF"}
          source={{ uri: item.media.url }}
          recyclingKey={item.id}
          cachePolicy="memory-disk"
          style={{ width: 180, height: 140, borderRadius: Radius.md }}
          contentFit="contain"
        />
      ))}

      {item.media?.kind === "image" && (target === "Measurement" ? (
        <View style={{ width: photoSize, height: photoSize }} />
      ) : (
        <ThreadPhoto
          key={item.id}
          id={item.id}
          userId={userId}
          imagePath={item.imagePath}
          localUri={localPhotoUri || item.media.url}
          size={photoSize}
          uploading={photoUploading}
          onPreview={onPreviewImage}
          onLongPress={triggerLongPress}
        />
      ))}

      {item.media?.kind === "audio" &&
        (target === "Measurement" ? (
          <View style={{ minHeight: 66 }} />
        ) : (
          <ThreadHistoryVoice
            key={item.id}
            id={item.id}
            userId={userId}
            path={item.voicePath}
            url={item.media.url}
            duration={item.media.duration}
            label={
              mine
                ? t("Tvoja hlasovka", "Tvoje hlasovka", "Your voice note")
                : t("Hlasová správa", "Hlasová zpráva", "Voice message")
            }
            received={!mine}
            active={isAudioActive}
            onActivate={onPlayVoice}
          />
        ))}

      {item.text ? (
        <Text
          style={{
            color: accentBubble ? palette.accentForeground : palette.foreground,
            fontSize: 16,
            lineHeight: 22,
          }}
        >
          {item.text}
        </Text>
      ) : null}
    </>
  );

  return (
    <>
      {timeDivider && (
        <Text
          style={{
            alignSelf: "center",
            color: palette.mutedForeground,
            fontSize: 12,
            marginTop: 16,
            marginBottom: 12,
          }}
        >
          {timeDivider}
        </Text>
      )}
    <Animated.View
      style={[
        {
          alignSelf: mine ? "flex-end" : "flex-start",
          width: audio ? "82%" : undefined,
          maxWidth: audio ? 328 : "84%",
          marginBottom: joinsNewer ? 3 : 10,
        },
        rowAnimatedStyle,
      ]}
    >
      <View ref={bubbleRef} collapsable={false}>
        {item.media?.kind === "image" ? (
          <View style={bubbleStyle}>{bubbleContent}</View>
        ) : (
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
            onLongPress={failedAttempt ? undefined : () => triggerLongPress()}
            delayLongPress={240}
            style={bubbleStyle}
          >
            {bubbleContent}
          </Pressable>
        )}
      </View>
      {failedAttempt && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(
            "Správu sa nepodarilo odoslať. Odoslať znova",
            "Zprávu se nepodařilo odeslat. Odeslat znovu",
            "Message failed to send. Tap to retry",
          )}
          hitSlop={8}
          onPress={() => onRetry(failedAttempt)}
          style={{ alignSelf: "flex-end", paddingVertical: 6 }}
        >
          <Text style={{ color: palette.destructive, fontSize: 12, fontFamily: typography.emphasis }}>
            {t("Neodoslané · Skúsiť znova", "Neodesláno · Zkusit znovu", "Not sent · Try again")}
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
                  borderRadius: Radius.pill,
                  backgroundColor: reaction.mine ? palette.resonanceGlow : palette.surface,
                  borderWidth: 1,
                  borderColor: reaction.mine ? palette.accent : palette.border,
                }}
              >
                <Text style={{ fontSize: 13 }}>{reaction.emoji}</Text>
                {reaction.count > 1 && (
                  <Text style={{ color: palette.foreground, fontSize: 11, fontFamily: typography.strong }}>
                    {reaction.count}
                  </Text>
                )}
              </MotionPressable>
            </Animated.View>
          ))}
        </Animated.View>
      )}
    </Animated.View>
    </>
  );
});

function ThreadModal({
  title,
  compact,
  onClose,
  onBack,
  children,
}: {
  title: string;
  compact?: boolean;
  onClose: () => void;
  onBack?: () => void;
  children: React.ReactNode;
}) {
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(true);
  const requestClose = onBack ?? (() => setVisible(false));
  return (
    <SheetModal visible={visible} dimBackground={compact} onRequestClose={requestClose} onClosed={onClose}>
      <KeyboardAvoidingView
        behavior={process.env.EXPO_OS === "ios" ? "padding" : "height"}
        style={compact ? {
          maxHeight: "55%",
          backgroundColor: palette.background,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          borderWidth: 1,
          borderColor: palette.border,
          overflow: "hidden",
        } : { flex: 1, backgroundColor: palette.background, paddingTop: insets.top }}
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
            style={{ flex: 1, color: palette.foreground, fontSize: 20, fontFamily: typography.strong }}
          >
            {title}
          </Text>
          <MotionPressable
            accessibilityRole="button"
            accessibilityLabel={onBack ? t("Späť", "Zpět", "Back") : t("Zavrieť", "Zavřít", "Close")}
            style={{
              width: 44,
              height: 44,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: Radius.pill,
              backgroundColor: palette.muted,
            }}
            onPress={requestClose}
          >
            {onBack ? <ArrowLeft size={20} color={palette.foreground} /> : <X size={20} color={palette.foreground} />}
          </MotionPressable>
        </View>
        <ScrollView
          key={title}
          style={compact ? { flexGrow: 0 } : undefined}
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
  const { locale, t } = useAppLocale();
  const { profile } = useAuth();
  const chatDay = useMemo(
    () => new Intl.DateTimeFormat(dateLocaleMap[locale], { day: "numeric", month: "short", year: "numeric" }),
    [locale],
  );
  const chatTime = useMemo(
    () => new Intl.DateTimeFormat(dateLocaleMap[locale], { hour: "2-digit", minute: "2-digit" }),
    [locale],
  );
  const topics = useMemo(() => getConversationTopics(locale), [locale]);
  const localizedPauseNotice = getPauseNotice(locale);
  const reportReasons = useMemo(() => getReportReasons(locale), [locale]);
  const router = useRouter();
  const isFocused = useIsFocused();
  const haptic = useHaptic();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const photoSize = Math.min(228, Math.floor(width * 0.62));

  const listRef = useRef<FlashListRef<ThreadMessage>>(null);
  const historyDragStarted = useRef(false);
  const composerRef = useRef<ThreadComposerHandle>(null);
  const sendLock = useRef(false);
  const sendingTextIds = useRef(new Set<string>());
  const choiceLock = useRef(false);
  const lastReadId = useRef<string | null>(null);
  const [savedMsgDraft, setSavedMsgDraft] = useState(() =>
    readLocalVoiceDraft(userId, matchId, "message"),
  );
  const voiceId = useRef<string | null>(savedMsgDraft?.id ?? null);
  const [sentMessages, setSentMessages] = useState<ThreadMessage[]>([]);
  const [showInlineVideos, setShowInlineVideos] = useState(false);
  const [atLatest, setAtLatest] = useState(true);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [voiceComposerOpen, setVoiceComposerOpen] = useState(Boolean(voiceId.current));
  const questionRecorderOpen = useRef(false);
  const [reply, setReply] = useState<ThreadReply | null>(null);
  const [actionState, setActionState] = useState<{
    message: ChatMessage;
    rect: MessageAnchorRect | null;
    photo?: ImageSource;
  } | null>(null);
  const [profileOrigin, setProfileOrigin] = useState<{ x: number; y: number } | null>();
  const profileModalOpen = profileOrigin !== undefined;
  const [previewPhoto, setPreviewPhoto] = useState<ImageSource | null>(null);
  const [uploadingPhotoId, setUploadingPhotoId] = useState<string | null>(null);
  const mountTimeRef = useRef(Date.now());
  const animatedIdsRef = useRef(new Set<string>());
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [failedSends, setFailedSends] = useState<Record<string, SendAttempt | undefined>>({});
  const [voiceFailed, setVoiceFailed] = useState(false);
  const [optionPanel, setOptionPanel] = useState<OptionPanel | null>(null);
  const [topicIndex, setTopicIndex] = useState(0);
  const topic = topics[topicIndex] ?? topics[0];
  const [questionTooLong, setQuestionTooLong] = useState(false);
  const [showToolIntro, setShowToolIntro] = useState(false);
  const pause = useDiscoveryPause(userId, isFocused);
  const pauseIntroKey = `reson:chat-tool-seen:${userId}:pause`;
  useEffect(() => {
    if (showToolIntro && optionPanel === "pause" && pause.status.isSuccess && !pause.status.data) {
      kv.set(pauseIntroKey, "1");
    }
  }, [optionPanel, pause.status.data, pause.status.isSuccess, pauseIntroKey, showToolIntro]);
  const [choicePending, setChoicePending] = useState(false);
  const [choiceFailed, setChoiceFailed] = useState(false);
  const [feedbackPending, setFeedbackPending] = useState(false);
  const [feedbackFailed, setFeedbackFailed] = useState(false);
  const feedbackKey = "reson:pilot-feedback-skipped:" + userId + ":" + matchId;
  const [feedbackSkipped, setFeedbackSkipped] = useState(() => Boolean(kv.get(feedbackKey)));
  const initialComposerHeight = 64 + Math.max(10, insets.bottom);
  const [composerHeight, setComposerHeight] = useState(initialComposerHeight);

  function openThreadTool(panel: "topics" | "pause" | "game") {
    void KeyboardController.dismiss();
    setPlayingId(null);
    setQuestionTooLong(false);
    if (panel === "pause") pause.change.reset();
    if (panel === "game") {
      setOptionPanel(panel);
      return;
    }
    const key = panel === "pause" ? pauseIntroKey : `reson:chat-tool-seen:${userId}:topics`;
    const firstUse = !kv.get(key);
    if (firstUse && panel === "topics") kv.set(key, "1");
    setShowToolIntro(firstUse);
    setOptionPanel(panel);
  }

  const ChatScrollComponent = useMemo(() => {
    const Component = React.forwardRef<KeyboardChatScrollViewRef, ScrollViewProps>((props, ref) => (
      <KeyboardChatScrollView
        {...props}
        ref={ref}
        inverted
        keyboardLiftBehavior="whenAtEnd"
        offset={insets.bottom}
        onEndVisible={setAtLatest}
      />
    ));
    Component.displayName = "ThreadChatScrollView";
    return Component;
  }, [insets.bottom]);
  const handleComposerHeight = useCallback((height: number) => {
    setComposerHeight((previous) => Math.abs(previous - height) > 1 ? height : previous);
  }, []);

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
  const { refresh: refreshHistory, refreshReactions } = history;
  const confirmedIds = useMemo(
    () => new Set(history.messages.map((message) => message.id)),
    [history.messages],
  );
  const { partnerActivity, broadcastActivity } = useThreadPresence(matchId, userId, Boolean(active));
  const messages = useMemo(
    () => (sentMessages.length ? mergeThreadMessages(sentMessages, history.messages) : history.messages),
    [sentMessages, history.messages],
  );
  // The list opens at its native start. Older pages extend the opposite end.
  const messagesNewestFirst = useMemo(() => [...messages].reverse(), [messages]);
  const localPhotoUris = useMemo(() => new Map(
    sentMessages.flatMap((message) =>
      message.media?.kind === "image" ? [[message.id, message.media.url] as const] : [],
    ),
  ), [sentMessages]);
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
  const checkMutualPause = isFocused && chatUnlocked && pause.status.data === true;
  // Notices trigger a fresh check. Only the server can confirm a shared pause.
  const latestPauseNoticeId = checkMutualPause
    ? messages.findLast((message) => pauseNoticeTexts.has(message.text))?.id
    : undefined;
  const mutualPause = useQuery({
    queryKey: ["mutual-discovery-pause", userId, matchId, latestPauseNoticeId],
    enabled: checkMutualPause,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("mutual_discovery_pause", { p_match_id: matchId });
      if (error) throw error;
      return data === true;
    },
  });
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
  const gameControls = useGuessGame(matchId, userId, isFocused && chatUnlocked);
  const seenKey = "guess-seen:" + userId + ":" + matchId;
  const [seenRound, setSeenRound] = useState(() => Number(kv.get(seenKey)));
  const gameSeen = gameControls.game?.round === seenRound;
  function closePanel() {
    if (optionPanel === "game" && gameControls.game?.phase === "done") {
      setSeenRound(gameControls.game.round);
      kv.set(seenKey, String(gameControls.game.round));
    }
    setChoiceFailed(false);
    setOptionPanel(null);
  }
  const reflection = visibleProfileReflection(partner?.shared_reflection);
  const introduction = partner && introductionFor(profile?.topPriority, partner, locale);
  const videosQuery = useQuery({
    queryKey: ["shared-videos", matchId, partner?.id, userId],
    enabled: Boolean(active && status?.is_unlocked && partner?.id),
    queryFn: () => fetchSharedProfileVideos(partner!.id, userId),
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
    const offset =
      Platform.OS === "ios"
        ? -Math.max(0, KeyboardController.state().height - insets.bottom)
        : 0;
    listRef.current?.scrollToOffset({ offset, animated: true });
  }, [insets.bottom]);

  const deliverTextOrGif = useCallback(
    async (attempt: SendAttempt) => {
      if (!chatUnlocked || sendingTextIds.current.has(attempt.id)) return;
      sendingTextIds.current.add(attempt.id);
      haptic("tap");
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
        haptic("error");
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
        reply: !gif || reply?.messageId ? reply?.text : undefined,
        replyId: reply?.messageId,
      };
      setPhotoError(null);
      if (!gif || reply?.messageId) setReply(null);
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
      if (!atLatest) requestAnimationFrame(jumpToLatest);
      void deliverTextOrGif(attempt);
    },
    [atLatest, broadcastActivity, chatUnlocked, deliverTextOrGif, jumpToLatest, reply],
  );

  const sendPhoto = useCallback(async () => {
    if (!chatUnlocked || sendLock.current) return;
    sendLock.current = true;
    setPhotoError(null);
    let id: string | undefined;
    let localUri: string | undefined;
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.7,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      const uri = picked.assets?.[0]?.uri;
      if (picked.canceled || !uri) return;
      haptic("tap");
      localUri = uri;
      const pendingId = createUuid();
      id = pendingId;
      setSending(true);
      setUploadingPhotoId(pendingId);
      const pendingPhoto: ThreadMessage = {
        id: pendingId,
        from: "me",
        text: "",
        replyContext: reply?.messageId ? reply.text : undefined,
        replyToMessageId: reply?.messageId,
        ts: Date.now(),
        media: { kind: "image", url: uri, label: t("Fotka", "Fotka", "Photo") },
      };
      setSentMessages((previous) => mergeThreadMessages(previous, [pendingPhoto]));
      if (!atLatest) requestAnimationFrame(jumpToLatest);
      const row = await sendChatImageFile(
        matchId,
        userId,
        uri,
        pendingId,
        reply?.messageId,
      );
      setSentMessages((previous) =>
        mergeThreadMessages(previous, [
          {
            ...pendingPhoto,
            replyContext: row.reply_context ?? undefined,
            replyToMessageId: row.reply_to_message_id ?? undefined,
            ts: Date.parse(row.created_at),
            createdAt: row.created_at,
          },
        ]),
      );
      if (reply?.messageId) setReply((current) => (current === reply ? null : current));
      refreshHistory();
      void queryClient.invalidateQueries({ queryKey: ["inbox", userId] });
    } catch (err) {
      if (id) {
        setSentMessages((previous) => previous.filter((message) => message.id !== id));
        setPreviewPhoto((photo) => photo?.uri === localUri ? null : photo);
        refreshHistory();
      }
      setPhotoError(
        err instanceof Error
          ? err.message
          : t("Fotku sa nepodarilo odoslať.", "Fotku se nepodařilo odeslat.", "Couldn't send photo."),
      );
      haptic("error");
    } finally {
      sendLock.current = false;
      setUploadingPhotoId(null);
      setSending(false);
    }
  }, [atLatest, chatUnlocked, haptic, jumpToLatest, matchId, queryClient, refreshHistory, reply, t, userId]);

  const toggleReaction = useCallback(
    async (message: ChatMessage, emoji: string) => {
      const mine = Boolean(message.reactions?.find((r) => r.mine && r.emoji === emoji));
      setActionState(null);
      try {
        await toggleMessageReaction(message.id, userId, emoji, mine);
        haptic("tick");
        refreshReactions(message.id);
      } catch {
        haptic("error");
      }
    },
    [haptic, refreshReactions, userId],
  );

  const sendVoice = useCallback(
    async (uri: string, duration: number) => {
      if (!chatUnlocked || sendLock.current) return;
      sendLock.current = true;
      haptic("tap");
      setSending(true);
      setVoiceFailed(false);
      if (!atLatest) jumpToLatest();
      const id = (voiceId.current ??= createUuid());
      try {
        await uploadVoiceMessageFile(
          matchId,
          userId,
          savedMsgDraft?.id === id ? savedMsgDraft.uri : uri,
          duration,
          id,
          reply?.messageId,
        );
        if (reply?.messageId) setReply((current) => (current === reply ? null : current));
        voiceId.current = null;
        setSavedMsgDraft(null);
        broadcastActivity(null);
        try {
          deleteLocalVoiceDraft(userId, matchId, "message");
        } catch {
          // The server already saved the draft under its original ID.
        }
        refreshHistory();
        void queryClient.invalidateQueries({ queryKey: ["inbox", userId] });
      } catch {
        setVoiceFailed(true);
        haptic("error");
      } finally {
        sendLock.current = false;
        setSending(false);
      }
    },
    [atLatest, broadcastActivity, chatUnlocked, haptic, jumpToLatest, matchId, queryClient, refreshHistory, reply, savedMsgDraft, userId],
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
    (active && (questionQuery.isLoading || history.loading));
  const handleScrollBeginDrag = () => {
    historyDragStarted.current = !history.loadingOlder;
  };
  const handleThreadStart = () => {
    if (historyDragStarted.current && history.olderCursor && !history.olderFailed) {
      // FlashList rechecks its edge after each page. Wait for another gesture.
      historyDragStarted.current = false;
      void history.loadOlder();
    }
  };
  const playVoice = useCallback((id: string) => {
    if (voiceComposerOpen || questionRecorderOpen.current) return false;
    setPlayingId(id);
  }, [voiceComposerOpen]);
  const handleVoiceRecorderVisibility = useCallback((open: boolean) => {
    setVoiceComposerOpen(open);
    if (open) setPlayingId(null);
  }, []);
  const handleQuestionRecorderVisibility = useCallback((open: boolean) => {
    questionRecorderOpen.current = open;
    if (open) setPlayingId(null);
  }, []);
  const handleQuestionRecording = useCallback((recording: boolean) => {
    broadcastActivity(recording ? "recording" : null);
  }, [broadcastActivity]);
  const sharedQuestion = question && (
    <ThreadSharedQuestion
      matchId={matchId}
      userId={userId}
      question={question}
      name={partner?.name ?? t("Druhá osoba", "Druhá osoba", "The other person")}
      playingId={isFocused ? playingId : null}
      onPlay={playVoice}
      onRecordingChange={handleQuestionRecording}
      onRecorderVisibility={handleQuestionRecorderVisibility}
      onReply={(answer) => setReply({ text: answer })}
    />
  );

  const handleLongPressMessage = useCallback(
    (message: ChatMessage, rect: MessageAnchorRect | null, photo?: ImageSource) => {
      haptic("medium");
      setActionState({ message, rect, photo });
    },
    [haptic],
  );
  const handleAnimatedEntry = useCallback((messageId: string) => {
    animatedIdsRef.current.add(messageId);
  }, []);
  const openPartnerProfile = useCallback((event?: GestureResponderEvent) => {
    if (!partner) return;
    haptic("tap");
    setPlayingId(null);
    const x = event?.nativeEvent.pageX;
    const y = event?.nativeEvent.pageY;
    setProfileOrigin(typeof x === "number" && typeof y === "number" ? { x, y } : null);
  }, [haptic, partner]);
  const handleReplyFromOverlay = useCallback((message: ChatMessage) => {
    const snippet =
      message.text.trim() ||
      (message.media?.kind === "audio"
        ? t("Hlasová správa", "Hlasová zpráva", "Voice message")
        : message.media?.kind === "image"
          ? t("Fotka", "Fotka", "Photo")
          : "GIF");
    setReply({ text: snippet, messageId: message.id });
    setActionState(null);
  }, [t]);
  const handleClearReply = useCallback(() => {
    setReply(null);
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
  const handleToggleReaction = useCallback(
    (message: ChatMessage, emoji: string) => {
      void toggleReaction(message, emoji);
    },
    [toggleReaction],
  );
  const handleMessageFromProfile = useCallback(() => {
    setTimeout(() => composerRef.current?.focusInput(), 80);
  }, []);
  const renderMessage = useCallback<ListRenderItem<ThreadMessage>>(
    ({ item, index, target }) => {
      const older = messagesNewestFirst[index + 1];
      const newer = messagesNewestFirst[index - 1];
      const startsDay = !older || !isSameDay(item.ts, older.ts);
      const showTime = Number.isFinite(item.ts) &&
        (startsDay || (older && item.ts - older.ts >= timeDividerMs));
      const time = showTime ? chatTime.format(item.ts) : undefined;
      return <ThreadMessageRow
        item={item}
        target={target}
        userId={userId}
        photoSize={photoSize}
        photoUploading={uploadingPhotoId === item.id && !confirmedIds.has(item.id)}
        localPhotoUri={localPhotoUris.get(item.id)}
        joinsOlder={joinsBubble(item, older)}
        joinsNewer={joinsBubble(item, newer)}
        timeDivider={time && startsDay ? `${chatDay.format(item.ts)} · ${time}` : time}
        isAudioActive={isFocused && playingId === item.id}
        shouldAnimateEntry={item.ts >= mountTimeRef.current && !animatedIdsRef.current.has(item.id)}
        failedAttempt={confirmedIds.has(item.id) ? undefined : failedSends[item.id]}
        onRetry={deliverTextOrGif}
        onAnimatedEntry={handleAnimatedEntry}
        onLongPress={handleLongPressMessage}
        onPreviewImage={setPreviewPhoto}
        onPlayVoice={playVoice}
        onToggleReaction={handleToggleReaction}
      />;
    },
    [chatDay, chatTime, confirmedIds, deliverTextOrGif, failedSends, handleAnimatedEntry, handleLongPressMessage, handleToggleReaction, isFocused, localPhotoUris, messagesNewestFirst, photoSize, playVoice, playingId, uploadingPhotoId, userId],
  );

  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      {/* Header */}
      <View
        style={{
          paddingTop: insets.top + 4,
          paddingBottom: 6,
          paddingHorizontal: 10,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          backgroundColor: palette.background,
          borderBottomWidth: 1,
          borderBottomColor: palette.border,
        }}
      >
        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel={t("Späť na správy", "Zpět na zprávy", "Back to messages")}
          onPress={backToInbox}
          style={headerActionStyle}
        >
          <ArrowLeft size={23} color={palette.foreground} />
        </MotionPressable>

        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>
          {partner && (
            <VideoAvatar
              videoUrl={status?.is_unlocked ? videosQuery.data?.[0] : undefined}
              name={partner.name}
              seed={partner.id}
              paused={profileModalOpen || !isFocused}
              size={40}
              accessibilityLabel={t("Zobraziť profil", "Zobrazit profil", "View profile")}
              onPress={openPartnerProfile}
            />
          )}
          <Pressable
            accessibilityRole={partner ? "button" : undefined}
            accessibilityLabel={
              partner
                ? t(`Zobraziť profil ${partner.name}`, `Zobrazit profil ${partner.name}`, `View ${partner.name}'s profile`)
                : undefined
            }
            disabled={!partner}
            onPress={openPartnerProfile}
            style={{ flex: 1 }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text
                accessibilityRole="header"
                numberOfLines={1}
                style={{
                  color: palette.foreground,
                  fontSize: 20,
                  fontFamily: typography.title,
                  flexShrink: 1,
                }}
              >
                {partner?.name ?? t("Rozhovor", "Konverzace", "Conversation")}
              </Text>
              {partner?.liveness_verified && (
                <ShieldCheck
                  size={15}
                  color={palette.accentInk}
                  accessibilityLabel={t("Overený profil", "Ověřený profil", "Verified profile")}
                />
              )}
            </View>
            {partnerActivity ? (
              <Animated.Text
                key={`activity-${partnerActivity}`}
                entering={headerStatusEnter}
                exiting={headerStatusExit}
                numberOfLines={1}
                style={{ color: palette.accentInk, fontSize: 12, fontFamily: typography.emphasis }}
              >
                {partnerActivity === "recording"
                  ? t("Nahráva hlasovku…", "Nahrává hlasovku…", "Recording a voice note…")
                  : t("Píše…", "Píše…", "Typing…")}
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
          <View style={{ flexDirection: "row" }}>
            {chatUnlocked && (
              <>
                <MotionPressable
                  accessibilityRole="button"
                  accessibilityLabel={t("Konverzačný pomocník", "Konverzační pomocník", "Conversation helper")}
                  accessibilityState={{ disabled: voiceComposerOpen }}
                  disabled={voiceComposerOpen}
                  onPress={() => openThreadTool("topics")}
                  style={[headerActionStyle, voiceComposerOpen && { opacity: 0.4 }]}
                >
                  <MessageSquareText size={20} color={palette.foreground} strokeWidth={1.9} />
                </MotionPressable>
                <MotionPressable
                  accessibilityRole="button"
                  accessibilityLabel={t("Pozastaviť objavovanie", "Pozastavit objevování", "Pause discovery")}
                  onPress={() => openThreadTool("pause")}
                  style={headerActionStyle}
                >
                  <EyeOff size={20} color={palette.foreground} strokeWidth={1.9} />
                </MotionPressable>
              </>
            )}
            <MotionPressable
              accessibilityRole="button"
              accessibilityLabel={t("Možnosti rozhovoru", "Možnosti konverzace", "Conversation options")}
              onPress={() => {
                setPlayingId(null);
                setChoiceFailed(false);
                setOptionPanel("menu");
              }}
              style={headerActionStyle}
            >
              <MoreVertical size={20} color={palette.foreground} strokeWidth={1.9} />
            </MotionPressable>
          </View>
        )}
      </View>

      {checkMutualPause && mutualPause.isSuccess && !mutualPause.isFetching && mutualPause.data && (
        <Text
          accessibilityLiveRegion="polite"
          style={{
            color: palette.accentInk,
            fontFamily: typography.emphasis,
            textAlign: "center",
            paddingHorizontal: 16,
            paddingBottom: 8,
          }}
        >
          {t(
            "Obaja ste pozastavili objavovanie.",
            "Oba jste pozastavili objevování.",
            "You've both paused discovery.",
          )}
        </Text>
      )}
      {loading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator
            accessibilityLabel={t("Načítavam rozhovor", "Načítám konverzaci", "Loading conversation")}
            size="large"
            color={palette.accent}
          />
        </View>
      ) : showLoadError ? (
        <View style={{ padding: 18, gap: 8 }}>
          <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
            {!chatUnlocked && questionQuery.isError
              ? t(
                  "Spoločnú otázku sa nepodarilo načítať.",
                  "Společnou otázku se nepodařilo načíst.",
                  "Couldn't load the shared question.",
                )
              : t(
                  "Rozhovor sa nepodarilo načítať.",
                  "Konverzaci se nepodařilo načíst.",
                  "Couldn't load the conversation.",
                )}
          </Text>
          <ThreadAction
            label={t("Skúsiť znova", "Zkusit znovu", "Try again")}
            onPress={() => {
              void statusQuery.refetch();
              void matchRowQuery.refetch();
              void questionQuery.refetch();
              history.refresh();
            }}
          />
        </View>
      ) : !active ? (
        <Text style={{ color: palette.foreground, padding: 18 }}>
          {t("Rozhovor je ukončený.", "Konverzace je ukončená.", "This conversation has ended.")}
        </Text>
      ) : !chatUnlocked ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            padding: 16,
            paddingBottom: 16 + insets.bottom,
            flexGrow: 1,
            justifyContent: question?.voice_required ? "center" : "flex-start",
          }}
        >
          {sharedQuestion}
        </ScrollView>
      ) : (
        <View style={{ flex: 1, backgroundColor: palette.surface }}>
          {history.failed && (
            <View style={{ padding: 12, gap: 5 }}>
              <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                {t(
                  "Rozhovor sa nepodarilo načítať.",
                  "Konverzaci se nepodařilo načíst.",
                  "Couldn't load the conversation.",
                )}
              </Text>
              <ThreadAction label={t("Skúsiť znova", "Zkusit znovu", "Try again")} onPress={history.refresh} />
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
              style={{ marginBottom: composerHeight }}
              renderScrollComponent={ChatScrollComponent}
              inverted
              data={messagesNewestFirst}
              extraData={renderMessage}
              keyExtractor={(m) => m.id}
              getItemType={(item) => item.media?.kind ?? "text"}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              maintainVisibleContentPosition={atLatest ? keepLatestOffset : undefined}
              onScrollBeginDrag={handleScrollBeginDrag}
              onEndReachedThreshold={0.35}
              onEndReached={history.olderCursor && !history.olderFailed ? handleThreadStart : undefined}
              contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 8 }}
            ListFooterComponent={
              (question && !question.skipped) || status.is_unlocked || history.olderCursor ? (
                <View style={{ gap: 12, marginBottom: messages.length > 0 ? 12 : 4 }}>
                  {question && !question.skipped ? sharedQuestion : null}
                  {status.is_unlocked && (
                    <View
                      style={{
                        backgroundColor: palette.surface,
                        borderRadius: Radius.xl,
                        borderCurve: "continuous",
                        padding: 14,
                        gap: 10,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <Eye size={16} color={palette.accentInk} />
                        <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>
                          {t("Zdieľané videá z profilu", "Sdílená videa z profilu", "Shared profile videos")}
                        </Text>
                      </View>
                      {videosQuery.isLoading ? (
                        <ActivityIndicator color={palette.accent} />
                      ) : videosQuery.isError ? (
                        <>
                          <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                            {t(
                              "Videá sa nepodarilo načítať.",
                              "Videa se nepodařilo načíst.",
                              "Couldn't load videos.",
                            )}
                          </Text>
                          <ThreadAction
                            label={t("Skúsiť znova", "Zkusit znovu", "Try again")}
                            onPress={() => void videosQuery.refetch()}
                          />
                        </>
                      ) : videosQuery.data?.length ? (
                        showInlineVideos ? (
                          <StoryMomentsCard
                            videos={videosQuery.data}
                            name={partner?.name}
                            age={partner?.age}
                            prompt={reflection}
                            paused={profileModalOpen || !isFocused}
                            onPressCard={openPartnerProfile}
                          />
                        ) : (
                          <ThreadAction
                            label={t("Zobraziť videá", "Zobrazit videa", "Show videos")}
                            onPress={() => setShowInlineVideos(true)}
                          />
                        )
                      ) : (
                        <Text style={{ color: palette.mutedForeground }}>
                          {t(
                            "Profil nemá dostupné videá.",
                            "Profil nemá dostupná videa.",
                            "This profile has no videos available.",
                          )}
                        </Text>
                      )}
                    </View>
                  )}
                  {history.olderCursor && (
                    <View style={{ alignItems: "center", gap: 6 }}>
                      <ThreadAction
                        label={
                          history.olderFailed
                            ? t("Skúsiť znova", "Zkusit znovu", "Try again")
                            : t("Načítať staršie správy", "Načíst starší zprávy", "Load older messages")
                        }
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
                          {t(
                            "Staršie správy sa nepodarilo načítať. Skús to znova.",
                            "Starší zprávy se nepodařilo načíst. Zkus to znovu.",
                            "Couldn't load older messages. Try again.",
                          )}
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
                    borderRadius: Radius.lg,
                    padding: 16,
                    gap: 8,
                  }}
                >
                  <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>
                    {reflection
                      ? t("Zdieľaná odpoveď", "Sdílená odpověď", "Shared answer")
                      : t("Otázka na úvod", "Úvodní otázka", "Icebreaker")}
                  </Text>
                  <Text selectable style={{ color: palette.foreground }}>
                    {introduction.text}
                  </Text>
                  {reflection && (
                    <ThreadAction
                      label={t("Nadviazať", "Navázat", "Reply")}
                      icon={<Reply size={16} color={palette.foreground} />}
                      onPress={() => {
                        if (sendLock.current) return;
                        setReply({ text: reflection });
                      }}
                    />
                  )}
                </View>
              ) : null
            }
              ListHeaderComponent={(() => {
                const gameQuiet =
                  !partnerActivity &&
                  (!messages.length || Date.now() - messages[messages.length - 1].ts >= 180000);
                const gameProposal =
                  gameControls.game?.phase === "idle" ||
                  (gameControls.game?.phase === "done" && gameSeen);
                const showGameNotice = Boolean(
                  gameControls.game && (!gameProposal || (gameControls.game.suggest && gameQuiet)),
                );
                const showConsentPrompt = !showGameNotice && !status.is_unlocked;
                const showFeedbackPrompt =
                  !showGameNotice &&
                  !showConsentPrompt &&
                  pilotFeedbackQuery.data === false &&
                  !feedbackSkipped;
                return (
                <>
                  {showGameNotice && (
                    <GameNotice
                      controls={gameControls}
                      seen={gameSeen}
                      quiet={gameQuiet}
                      open={() => openThreadTool("game")}
                    />
                  )}
                  {partnerActivity || showConsentPrompt || showFeedbackPrompt ? (
                    <View style={{ gap: 10, marginTop: messages.length > 0 ? 6 : 12 }}>
                      {partnerActivity && <PartnerTypingBubble kind={partnerActivity} />}
                      {showConsentPrompt && (
                        <View
                          style={{
                            backgroundColor: palette.surface,
                            borderRadius: Radius.lg,
                            borderCurve: "continuous",
                            padding: 15,
                            gap: 8,
                          }}
                        >
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                            <Eye size={16} color={palette.accentInk} />
                            <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>
                              {t("Zdieľanie videí z profilu", "Sdílení videí z profilu", "Profile video sharing")}
                            </Text>
                          </View>
                          <Text style={{ color: palette.mutedForeground }}>
                            {status.consent_pending
                              ? t(
                                  "Súhlas uložený. Čakáme na rozhodnutie druhej osoby.",
                                  "Souhlas uložen. Čekáme na rozhodnutí druhé osoby.",
                                  "Consent saved. Waiting for the other person's decision.",
                                )
                              : t(
                                  "Videá sa sprístupnia, keď s tým budete obaja súhlasiť.",
                                  "Videa se zpřístupní, až s tím budete oba souhlasit.",
                                  "Videos unlock once you both agree to share them.",
                                )}
                          </Text>
                          <ThreadAction
                            label={
                              status.consent_pending
                                ? t("Odvolať súhlas", "Odvolat souhlas", "Withdraw consent")
                                : t(
                                    "Súhlasím so zdieľaním videí",
                                    "Souhlasím se sdílením videí",
                                    "Agree to share videos",
                                  )
                            }
                            primary={!status.consent_pending}
                            disabled={choicePending}
                            onPress={() =>
                              void handleChoice(status.consent_pending ? "withdraw" : "share")
                            }
                          />
                          {choiceFailed && !optionPanel && (
                            <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                              {t(
                                "Voľbu sa nepodarilo uložiť. Skús to znova.",
                                "Volbu se nepodařilo uložit. Zkus to znovu.",
                                "Couldn't save your choice. Try again.",
                              )}
                            </Text>
                          )}
                        </View>
                      )}
                      {showFeedbackPrompt && (
                        <View
                          style={{
                            backgroundColor: palette.surface,
                            borderRadius: Radius.lg,
                            padding: 15,
                            gap: 8,
                          }}
                        >
                          <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>
                            {t(
                              "Chcel/a by si v tomto rozhovore pokračovať?",
                              "Chtěl/a bys v této konverzaci pokračovat?",
                              "Would you like to continue this conversation?",
                            )}
                          </Text>
                          <Text style={{ color: palette.mutedForeground }}>
                            {t(
                              "Odpoveď je dobrovoľná. Druhá osoba ju neuvidí.",
                              "Odpověď je dobrovolná. Druhá osoba ji neuvidí.",
                              "Optional. The other person won't see your answer.",
                            )}
                          </Text>
                          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                            <ThreadAction
                              disabled={feedbackPending}
                              label={t("Áno", "Ano", "Yes")}
                              onPress={() => void submitFeedback(true)}
                            />
                            <ThreadAction
                              disabled={feedbackPending}
                              label={t("Nie", "Ne", "No")}
                              onPress={() => void submitFeedback(false)}
                            />
                            <ThreadAction
                              disabled={feedbackPending}
                              label={t("Preskočiť", "Přeskočit", "Skip")}
                              onPress={() => {
                                kv.set(feedbackKey, "1");
                                setFeedbackSkipped(true);
                              }}
                            />
                          </View>
                          {feedbackFailed && (
                            <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                              {t(
                                "Odpoveď sa nepodarilo uložiť. Skús to znova.",
                                "Odpověď se nepodařilo uložit. Zkus to znovu.",
                                "Couldn't save your answer. Try again.",
                              )}
                            </Text>
                          )}
                        </View>
                      )}
                    </View>
                  ) : null}
                </>
                );
              })()}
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
                  label={t("Na koniec", "Na konec", "Jump to latest")}
                  onPress={jumpToLatest}
                  icon={<ArrowDown size={16} color={palette.foreground} />}
                />
              </Animated.View>
            )}
            <ThreadComposer
              ref={composerRef}
              userId={userId}
              matchId={matchId}
              reply={reply}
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
              onVoiceRecorderVisibility={handleVoiceRecorderVisibility}
              onBroadcastActivity={broadcastActivity}
              onHeightChange={handleComposerHeight}
            />
          </KeyboardStickyView>
        </View>
      )}

      {active && optionPanel && (
        <ThreadModal
          compact={optionPanel !== "report" && optionPanel !== "game"}
          title={
            {
              menu: t("Možnosti rozhovoru", "Možnosti konverzace", "Conversation options"),
              topics: t("Konverzačný pomocník", "Konverzační pomocník", "Conversation helper"),
              game: t("Odhadni ma", "Odhadni mě", "Guess me"),
              questions: topic.title,
              pause: pause.status.data
                ? t("Objavovanie je pozastavené", "Objevování je pozastavené", "Discovery is paused")
                : t(
                    "Daj priestor jednému spojeniu",
                    "Dej prostor jednomu spojení",
                    "Give one connection space",
                  ),
              confirm: t("Ukončiť tento rozhovor?", "Ukončit tuto konverzaci?", "End this conversation?"),
              report: t("Nahlásiť a ukončiť", "Nahlásit a ukončit", "Report and end"),
            }[optionPanel]
          }
          onBack={
            optionPanel === "menu" || optionPanel === "topics" || optionPanel === "pause" || optionPanel === "game"
              ? undefined
              : () => {
                  setChoiceFailed(false);
                  setOptionPanel(optionPanel === "questions" ? "topics" : "menu");
                }
          }
          onClose={closePanel}
        >
          {optionPanel === "game" && chatUnlocked && (
            <GamePanel
              key={gameControls.game?.round}
              controls={gameControls}
              name={partner?.name ?? t("Druhá osoba", "Druhá osoba", "The other person")}
              me={profile?.name ?? t("Ty", "Ty", "You")}
              seen={gameSeen}
              myId={userId}
              partnerId={partner?.id ?? matchId}
              close={closePanel}
            />
          )}
          {optionPanel === "menu" && (
            <>
              <ThreadAction
                row
                icon={<MessageCircleOff size={20} color={palette.foreground} />}
                label={t("Ukončiť rozhovor", "Ukončit konverzaci", "End conversation")}
                onPress={() => setOptionPanel("confirm")}
              />
              <ThreadAction
                row
                icon={<Flag size={20} color={palette.destructive} />}
                label={t("Nahlásiť a ukončiť", "Nahlásit a ukončit", "Report and end")}
                destructive
                onPress={() => setOptionPanel("report")}
              />
            </>
          )}
          {optionPanel === "topics" && chatUnlocked && (
            <>
              <ThreadAction
                label={t("Odhadni ma", "Odhadni mě", "Guess me")}
                row
                onPress={() => openThreadTool("game")}
              />
              {showToolIntro && (
                <Text style={{ color: palette.mutedForeground }}>
                  {t(
                    "Vyber tému a pridaj otázku do rozpísanej správy. Pred odoslaním ju môžeš upraviť.",
                    "Vyber téma a přidej otázku do rozepsané zprávy. Před odesláním ji můžeš upravit.",
                    "Pick a topic and add a question to your draft. You can edit it before sending.",
                  )}
                </Text>
              )}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {topics.map((item, idx) => (
                  <ThreadAction
                    key={item.title}
                    label={item.title}
                    onPress={() => {
                      setTopicIndex(idx);
                      setOptionPanel("questions");
                    }}
                  />
                ))}
              </View>
            </>
          )}
          {optionPanel === "questions" && chatUnlocked && (
            <>
              {questionTooLong && (
                <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                  {t(
                    "S otázkou by správa presiahla 2 000 znakov. Najprv skráť rozpísanú správu.",
                    "S otázkou by zpráva přesáhla 2 000 znaků. Nejprve zkrať rozepsanou zprávu.",
                    "Adding this question would exceed 2,000 characters. Shorten your draft first.",
                  )}
                </Text>
              )}
              {topic.questions.map((question) => {
                const used = messages.some((message) => message.text.includes(question));
                return (
                  <MotionPressable
                    key={question}
                    accessibilityRole="button"
                    style={{
                      backgroundColor: palette.surface,
                      padding: 16,
                      borderRadius: Radius.lg,
                      gap: 6,
                    }}
                    onPress={() => {
                      if (!composerRef.current?.addQuestion(question)) {
                        setQuestionTooLong(true);
                        return;
                      }
                      setOptionPanel(null);
                      setTimeout(() => composerRef.current?.focusInput(), 80);
                    }}
                  >
                    <Text style={{ color: palette.foreground, fontSize: 16, lineHeight: 23 }}>
                      {question}
                    </Text>
                    {used && (
                      <Text style={{ color: palette.mutedForeground }}>
                        {t("Už zaznela v rozhovore", "Už zazněla v konverzaci", "Already asked in this chat")}
                      </Text>
                    )}
                  </MotionPressable>
                );
              })}
            </>
          )}
          {optionPanel === "pause" && chatUnlocked && pause.status.isPending && (
            <ActivityIndicator
              accessibilityLabel={t(
                "Načítavam stav objavovania",
                "Načítám stav objevování",
                "Loading discovery status",
              )}
              color={palette.accent}
            />
          )}
          {optionPanel === "pause" && chatUnlocked && pause.status.isError && (
            <>
              <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                {t(
                  "Stav objavovania sa nepodarilo načítať.",
                  "Stav objevování se nepodařilo načíst.",
                  "Couldn't load discovery status.",
                )}
              </Text>
              <ThreadAction
                label={t("Skúsiť znova", "Zkusit znovu", "Try again")}
                onPress={() => void pause.status.refetch()}
              />
            </>
          )}
          {optionPanel === "pause" && chatUnlocked && pause.status.isSuccess && pause.status.data && (
            <Text style={{ color: palette.mutedForeground }}>
              {t(
                "Objavovanie obnovíš v Spojeniach.",
                "Objevování obnovíš ve Spojeních.",
                "Resume discovery in Connections.",
              )}
            </Text>
          )}
          {optionPanel === "pause" && chatUnlocked && pause.status.isSuccess && !pause.status.data && (
            <>
              {showToolIntro && (
                <Text style={{ color: palette.mutedForeground }}>
                  {t(
                    "Skryješ svoj profil z odporúčaní a prestaneš dostávať nové návrhy. Rozhovory zostanú. Objavovanie obnovíš v Spojeniach.",
                    "Skryješ svůj profil z doporučení a přestaneš dostávat nové návrhy. Konverzace zůstanou. Objevování obnovíš ve Spojeních.",
                    "You'll hide your profile from recommendations and stop getting new suggestions. Conversations stay open. Resume discovery in Connections.",
                  )}
                </Text>
              )}
              <Text style={{ color: palette.mutedForeground }}>
                {t(
                  "Aj po obnovení objavovania pošleme do tohto chatu správu.",
                  "I po obnovení objevování pošleme do tohoto chatu zprávu.",
                  "We'll also send a message to this chat when you resume discovery.",
                )}
              </Text>
              <Text style={{ color: palette.mutedForeground }}>
                {t(
                  `${partner?.name ?? "Druhá osoba"} teraz dostane túto správu.`,
                  `${partner?.name ?? "Druhá osoba"} teď dostane tuto zprávu.`,
                  `${partner?.name ?? "The other person"} will receive this message now.`,
                )}
              </Text>
              <Text
                style={{
                  color: palette.foreground,
                  backgroundColor: palette.muted,
                  padding: 16,
                  borderRadius: Radius.lg,
                  fontSize: 17,
                  lineHeight: 24,
                }}
              >
                {t(`„${localizedPauseNotice}“`, `„${localizedPauseNotice}“`, `"${localizedPauseNotice}"`)}
              </Text>
              <ThreadAction
                primary
                label={
                  pause.change.isPending
                    ? t("Odosielam…", "Odesílám…", "Sending…")
                    : t("Pozastaviť a oznámiť", "Pozastavit a oznámit", "Pause and notify")
                }
                disabled={pause.change.isPending}
                onPress={() =>
                  pause.change.mutate(matchId, {
                    onSuccess: () => {
                      setOptionPanel(null);
                      history.refresh();
                    },
                  })
                }
              />
              {pause.change.isError && (
                <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                  {(pause.change.error as { code?: string }).code === "PT429"
                    ? t(
                        "Ďalšiu pauzu môžeš oznámiť po minúte.",
                        "Další pauzu můžeš oznámit po minutě.",
                        "You can announce another pause after a minute.",
                      )
                    : t(
                        "Pauzu sa nepodarilo potvrdiť. Skontroluj Spojenia.",
                        "Pauzu se nepodařilo potvrdit. Zkontroluj Spojení.",
                        "Couldn't confirm the pause. Check Connections.",
                      )}
                </Text>
              )}
            </>
          )}
          {optionPanel === "confirm" && (
            <>
              <Text style={{ color: palette.mutedForeground }}>
                {t(
                  "Po ukončení si už v tomto rozhovore nebudete môcť písať.",
                  "Po ukončení si už v této konverzaci nebudete moct psát.",
                  "Once ended, you won't be able to message each other in this conversation.",
                )}
              </Text>
              <ThreadAction
                label={t("Potvrdiť ukončenie", "Potvrdit ukončení", "Confirm ending")}
                disabled={choicePending}
                destructive
                onPress={() => void handleChoice("close")}
              />
              <ThreadAction
                label={t("Pokračovať v rozhovore", "Pokračovat v konverzaci", "Keep chatting")}
                disabled={choicePending}
                onPress={() => setOptionPanel(null)}
              />
            </>
          )}
          {optionPanel === "report" &&
            Object.entries(reportReasons).map(([reason, label]) => (
              <ThreadAction
                key={reason}
                label={label}
                disabled={choicePending}
                onPress={() => void handleChoice(reason as ConversationChoice)}
              />
            ))}
          {choiceFailed && (
            <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
              {t(
                "Voľbu sa nepodarilo uložiť. Skús to znova.",
                "Volbu se nepodařilo uložit. Zkus to znovu.",
                "Couldn't save your choice. Try again.",
              )}
            </Text>
          )}
        </ThreadModal>
      )}
      {active && (
        <ThreadMessageOverlay
          message={actionState?.message ?? null}
          photo={actionState?.photo}
          anchorRect={actionState?.rect ?? null}
          onClose={() => setActionState(null)}
          onToggleReaction={(message, emoji) => void toggleReaction(message, emoji)}
          onReply={handleReplyFromOverlay}
          onPreviewImage={setPreviewPhoto}
        />
      )}
      {active && (
        <PartnerProfileModal
          visible={profileModalOpen}
          origin={profileOrigin ?? undefined}
          partner={partner}
          videos={status.is_unlocked ? (videosQuery.data ?? []) : []}
          viewerTopPriority={profile?.topPriority}
          sharedQuestionText={
            question && !question.skipped ? localizeSharedQuestion(question.question, locale) : null
          }
          onClose={() => setProfileOrigin(undefined)}
          onMessagePress={handleMessageFromProfile}
        />
      )}
      {active && (
        <ImageLightbox source={previewPhoto} onClose={() => setPreviewPhoto(null)} />
      )}
    </View>
  );
}
