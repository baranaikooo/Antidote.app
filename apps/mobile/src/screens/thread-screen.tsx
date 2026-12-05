import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import {
  ArrowDown,
  ArrowLeft,
  ChevronRight,
  Eye,
  Image as ImageIcon,
  Mic,
  MoreVertical,
  Reply,
  Send,
  X,
} from "lucide-react-native";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  FEATURED_GIFS,
  REPORT_REASONS,
  isKlipyGif,
  matchFeaturedGifs,
  type ChatGif,
  type ChatMessage,
} from "@antidote/shared";
import { introductionFor } from "@antidote/shared/match-intro";
import { MotionPressable } from "@/components/motion-pressable";
import { SheetModal } from "@/components/sheet-modal";
import { VoiceRecorderBox } from "@/components/voice-recorder-box";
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
import { deleteLocalVoiceDraft, kv, readLocalVoiceDraft, saveLocalVoiceDraft } from "@/lib/storage";
import { saveChatMessage, supabase, uploadVoiceMessageFile } from "@/lib/supabase";
import { useAppTheme } from "@/lib/theme-context";
import { mergeThreadMessages, useThreadMessages } from "@/lib/thread-messages";
import { createUuid } from "@/lib/uuid";

const visibleContent = { startRenderingFromBottom: true, autoscrollToBottomThreshold: 0.1 };
type SendAttempt = { id: string; text: string; gif?: ChatGif; reply?: string };
type OptionPanel = "menu" | "confirm" | "report" | "privacy";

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

function SharedVideoTile({ url }: { url: string }) {
  const player = useVideoPlayer(url);
  return (
    <View
      style={{
        aspectRatio: 3 / 4,
        borderRadius: 20,
        borderCurve: "continuous",
        overflow: "hidden",
        backgroundColor: "#000",
      }}
    >
      <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls />
    </View>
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
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const sendLock = useRef(false);
  const choiceLock = useRef(false);
  const lastReadId = useRef<string | null>(null);
  const [savedMsgDraft, setSavedMsgDraft] = useState(() =>
    readLocalVoiceDraft(userId, matchId, "message"),
  );
  const voiceId = useRef<string | null>(savedMsgDraft?.id ?? null);
  const [sentMessages, setSentMessages] = useState<ChatMessage[]>([]);
  const [atLatest, setAtLatest] = useState(true);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [failedSend, setFailedSend] = useState<SendAttempt | null>(null);
  const [voiceFailed, setVoiceFailed] = useState(false);
  const [showVoiceRecorder, setShowVoiceRecorder] = useState(() => Boolean(voiceId.current));
  const [showGifs, setShowGifs] = useState(false);
  const [gifQuery, setGifQuery] = useState("");
  const [gifSearch, setGifSearch] = useState("");
  const [showVideos, setShowVideos] = useState(false);
  const [showQuestion, setShowQuestion] = useState(false);
  const [optionPanel, setOptionPanel] = useState<OptionPanel | null>(null);
  const [choicePending, setChoicePending] = useState(false);
  const [choiceFailed, setChoiceFailed] = useState(false);
  const [feedbackPending, setFeedbackPending] = useState(false);
  const [feedbackFailed, setFeedbackFailed] = useState(false);
  const feedbackKey = "reson:pilot-feedback-skipped:" + userId + ":" + matchId;
  const [feedbackSkipped, setFeedbackSkipped] = useState(() => Boolean(kv.get(feedbackKey)));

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
  });
  const questionQuery = useQuery({
    queryKey: ["shared-question", matchId, userId],
    queryFn: () => readSharedQuestion(matchId),
    refetchInterval: isFocused ? 8000 : false,
  });
  const status = statusQuery.data;
  const active = status?.status === "active";
  const history = useThreadMessages(matchId, userId, active);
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
    setShowVoiceRecorder(false);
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
    enabled: Boolean(showVideos && status?.is_unlocked && partner?.id),
    queryFn: () => fetchSharedProfileVideos(partner!.id),
  });

  useEffect(() => {
    if (
      !isFocused ||
      !atLatest ||
      showQuestion ||
      showVideos ||
      optionPanel ||
      !latestIncomingId ||
      !active
    )
      return;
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
  }, [
    active,
    atLatest,
    isFocused,
    latestIncomingId,
    matchId,
    optionPanel,
    queryClient,
    showQuestion,
    showVideos,
    userId,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => setGifSearch(gifQuery.trim()), 250);
    return () => clearTimeout(timer);
  }, [gifQuery]);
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

  const jumpToLatest = () => {
    listRef.current?.scrollToEnd({ animated: true });
    setAtLatest(true);
  };

  const sendTextOrGif = async (gif?: ChatGif, retry?: SendAttempt) => {
    if (!chatUnlocked || sendLock.current) return;
    const text = gif ? "" : input.trim();
    const context = gif ? undefined : (replyTo ?? undefined);
    if (!text && !gif && !retry) return;
    const attempt =
      retry ??
      (failedSend?.text === text &&
      failedSend?.gif?.url === gif?.url &&
      failedSend?.reply === context
        ? failedSend
        : { id: createUuid(), text, gif, reply: context });
    sendLock.current = true;
    setSending(true);
    setFailedSend(null);
    try {
      const row = await saveChatMessage(
        matchId,
        userId,
        attempt.text,
        attempt.gif?.url,
        attempt.id,
        attempt.reply,
      );
      jumpToLatest();
      setSentMessages((previous) =>
        mergeThreadMessages(previous, [
          {
            id: row.id,
            from: "me",
            text: attempt.text,
            replyContext: row.reply_context ?? undefined,
            ts: Date.parse(row.created_at),
            createdAt: row.created_at,
            media: attempt.gif
              ? { kind: "gif", url: attempt.gif.url, label: attempt.gif.label }
              : undefined,
          },
        ]),
      );
      if (!attempt.gif) {
        setInput((value) => (value.trim() === attempt.text ? "" : value));
        setReplyTo(null);
      }
      setShowGifs(false);
      history.refresh();
      void queryClient.invalidateQueries({ queryKey: ["inbox", userId] });
      haptic("success");
    } catch {
      setFailedSend(attempt);
      haptic("warning");
    } finally {
      sendLock.current = false;
      setSending(false);
    }
  };

  const sendVoice = async (uri: string, duration: number) => {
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
      setShowVoiceRecorder(false);
      try {
        deleteLocalVoiceDraft(userId, matchId, "message");
      } catch {
        // The server already saved the draft under its original ID.
      }
      jumpToLatest();
      history.refresh();
      void queryClient.invalidateQueries({ queryKey: ["inbox", userId] });
      haptic("success");
    } catch {
      setVoiceFailed(true);
      haptic("warning");
    } finally {
      sendLock.current = false;
      setSending(false);
    }
  };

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
        setOptionPanel(null);
        backToInbox();
      }
    } catch {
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
    (history.failed && messages.length === 0) ||
    (!chatUnlocked && questionQuery.isError);
  const loading =
    statusQuery.isLoading || (!messages.length && (questionQuery.isLoading || history.loading));
  const sharedQuestion = question && (
    <ThreadSharedQuestion
      matchId={matchId}
      userId={userId}
      question={question}
      name={partner?.name ?? "Druhá osoba"}
      playingId={playingId}
      onPlay={setPlayingId}
      onReply={(answer) => {
        setReplyTo(answer);
        setFailedSend(null);
        setShowQuestion(false);
        requestAnimationFrame(() => inputRef.current?.focus());
      }}
    />
  );

  return (
    <KeyboardAvoidingView
      behavior={process.env.EXPO_OS === "ios" ? "padding" : "height"}
      style={{ flex: 1, backgroundColor: palette.background }}
    >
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

        <View style={{ flex: 1 }}>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={{ color: palette.foreground, fontSize: 18, fontWeight: "800" }}
          >
            {partner?.name ?? "Rozhovor"}
          </Text>
          {partner?.city && !(question?.voice_required && !chatUnlocked) ? (
            <Text numberOfLines={1} style={{ color: palette.mutedForeground, fontSize: 12 }}>
              {partner.city}
            </Text>
          ) : null}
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
          {question && !question.skipped && (
            <MotionPressable
              accessibilityRole="button"
              onPress={() => {
                setPlayingId(null);
                setShowQuestion(true);
              }}
              style={{
                minHeight: 44,
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: 16,
                paddingVertical: 8,
                borderBottomWidth: 1,
                borderColor: palette.glassBorder,
                backgroundColor: palette.glassBg,
              }}
            >
              <Text style={{ flex: 1, color: palette.foreground, fontWeight: "700" }}>
                Spoločná otázka
              </Text>
              <ChevronRight size={18} color={palette.mutedForeground} />
            </MotionPressable>
          )}
          {history.failed && (
            <View style={{ padding: 12, gap: 5 }}>
              <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                Rozhovor sa nepodarilo načítať.
              </Text>
              <ThreadAction label="Skúsiť znova" onPress={history.refresh} />
            </View>
          )}
          {/* Messages */}
          <FlashList
            ref={listRef}
            data={messages}
            extraData={showQuestion || !isFocused ? null : playingId}
            keyExtractor={(m) => m.id}
            getItemType={(item) => item.media?.kind ?? "text"}
            keyboardShouldPersistTaps="handled"
            maintainVisibleContentPosition={visibleContent}
            scrollEventThrottle={32}
            onScroll={({ nativeEvent }) => {
              const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
              setAtLatest(contentSize.height - contentOffset.y - layoutMeasurement.height <= 72);
            }}
            contentContainerStyle={{ padding: 14 }}
            ListHeaderComponent={
              history.olderCursor ? (
                <View style={{ alignItems: "center", paddingBottom: 10, gap: 6 }}>
                  <ThreadAction
                    label={
                      history.loadingOlder ? "Načítavam staršie správy…" : "Načítať staršie správy"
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
                        setFailedSend(null);
                        inputRef.current?.focus();
                      }}
                    />
                  )}
                </View>
              ) : null
            }
            ListFooterComponent={
              pilotFeedbackQuery.data === false && !feedbackSkipped ? (
                <View
                  style={{
                    backgroundColor: palette.surface,
                    borderRadius: 20,
                    padding: 15,
                    marginTop: 6,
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
              ) : null
            }
            renderItem={({ item, target }) => {
              const mine = item.from === "me";
              const audio = item.media?.kind === "audio";
              const accentBubble = mine && !audio;
              return (
                <View
                  style={{
                    alignSelf: mine ? "flex-end" : "flex-start",
                    width: audio ? "88%" : undefined,
                    maxWidth: "88%",
                    marginBottom: 10,
                    backgroundColor: accentBubble
                      ? palette.accent
                      : mine
                        ? palette.secondary
                        : palette.surface,
                    borderWidth: 1.5,
                    borderColor: palette.inkBorder,
                    borderRadius: 20,
                    borderBottomRightRadius: mine ? 4 : 20,
                    borderBottomLeftRadius: mine ? 20 : 4,
                    borderCurve: "continuous",
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    gap: 6,
                  }}
                >
                  {item.replyContext && (
                    <Text
                      selectable
                      accessibilityLabel={"Reakcia na zdieľanú odpoveď. " + item.replyContext}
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

                  {(item.media?.kind === "gif" || item.media?.kind === "image") && (
                    <Image
                      accessibilityLabel={item.media.label ?? "GIF"}
                      source={{ uri: item.media.url }}
                      style={{ width: 180, height: 140, borderRadius: 12 }}
                      contentFit="contain"
                    />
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
                        label={mine ? "Tvoja odpoveď" : "Hlasová správa"}
                        received={!mine}
                        active={isFocused && !showQuestion && playingId === item.id}
                        onActivate={setPlayingId}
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
                </View>
              );
            }}
          />
          {!atLatest && messages.length > 0 && (
            <View style={{ alignItems: "center", paddingBottom: 5 }}>
              <ThreadAction
                label="Na koniec"
                onPress={jumpToLatest}
                icon={<ArrowDown size={16} color={palette.foreground} />}
              />
            </View>
          )}

          {/* Composer */}
          <View
            style={{
              backgroundColor: palette.glassBgStrong,
              borderTopWidth: 1,
              borderTopColor: palette.border,
              paddingHorizontal: 12,
              paddingTop: 10,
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
                      Reaguješ na zdieľanú odpoveď
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={{ color: palette.mutedForeground, fontSize: 12 }}
                    >
                      {replyTo}
                    </Text>
                  </View>
                </View>
                <MotionPressable
                  accessibilityRole="button"
                  accessibilityLabel="Odstrániť zdieľanú odpoveď zo správy"
                  hitSlop={12}
                  disabled={sending}
                  onPress={() => {
                    setReplyTo(null);
                    setFailedSend(null);
                  }}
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
                {(failedSend.gif ||
                  (failedSend.text === input.trim() && (failedSend.reply ?? null) === replyTo)) && (
                  <ThreadAction
                    label="Skúsiť znova"
                    disabled={sending}
                    onPress={() => void sendTextOrGif(failedSend.gif, failedSend)}
                  />
                )}
              </View>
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
                submitLabel={voiceFailed ? "Skúsiť znova" : "Odoslať hlasovku"}
                onCancel={() => setShowVoiceRecorder(false)}
                onDraftChange={(d) => {
                  const id = d ? createUuid() : null;
                  voiceId.current = id;
                  setVoiceFailed(false);
                  if (d && id) {
                    setSavedMsgDraft(
                      saveLocalVoiceDraft({
                        userId,
                        matchId,
                        kind: "message",
                        id,
                        sourceUri: d.uri,
                        duration: d.duration,
                        updatedAt: Date.now(),
                      }),
                    );
                  } else {
                    deleteLocalVoiceDraft(userId, matchId, "message");
                    setSavedMsgDraft(null);
                  }
                  void queryClient.invalidateQueries({ queryKey: ["inbox", userId] });
                }}
                onSubmit={sendVoice}
              />
            ) : (
              <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 6 }}>
                <MotionPressable
                  accessibilityRole="button"
                  accessibilityLabel="Nahrať hlasovú správu"
                  disabled={sending}
                  onPress={() => {
                    haptic("tap");
                    setPlayingId(null);
                    setShowGifs(false);
                    setShowVoiceRecorder(true);
                  }}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 22,
                    backgroundColor: palette.muted,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Mic size={20} color={palette.accentInk} />
                </MotionPressable>
                <MotionPressable
                  accessibilityRole="button"
                  accessibilityLabel="GIFy"
                  onPress={() => {
                    haptic("tap");
                    setShowGifs((v) => !v);
                  }}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 999,
                    backgroundColor: showGifs ? palette.accent : palette.muted,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <ImageIcon
                    size={18}
                    color={showGifs ? palette.accentForeground : palette.foreground}
                  />
                </MotionPressable>

                <TextInput
                  ref={inputRef}
                  accessibilityLabel="Správa"
                  value={input}
                  onChangeText={setInput}
                  multiline
                  maxLength={2000}
                  placeholder={replyTo ? "Napíš, čo ťa zaujalo…" : "Napíš správu…"}
                  placeholderTextColor={palette.mutedForeground}
                  style={{
                    flex: 1,
                    maxHeight: 110,
                    minHeight: 44,
                    backgroundColor: palette.muted,
                    borderRadius: 20,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    fontSize: 15,
                    color: palette.foreground,
                  }}
                />

                <MotionPressable
                  accessibilityRole="button"
                  accessibilityLabel="Odoslať správu"
                  onPress={() => void sendTextOrGif()}
                  disabled={sending || !input.trim()}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 999,
                    backgroundColor: palette.accent,
                    opacity: input.trim() ? 1 : 0.55,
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
              </View>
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
                      onPress={() => void sendTextOrGif(gif)}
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
        </View>
      )}

      {active && showQuestion && sharedQuestion && (
        <ThreadModal
          title="Spoločná otázka"
          onClose={() => {
            setPlayingId(null);
            setShowQuestion(false);
          }}
        >
          {sharedQuestion}
        </ThreadModal>
      )}
      {active && optionPanel && (
        <ThreadModal
          title={
            {
              menu: "Možnosti rozhovoru",
              confirm: "Ukončiť tento rozhovor?",
              report: "Nahlásiť a ukončiť",
              privacy: "Zdieľanie videí z profilu",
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
              {chatUnlocked && question && !question.skipped && (
                <ThreadAction
                  label="Spoločná otázka"
                  onPress={() => {
                    setOptionPanel(null);
                    setShowQuestion(true);
                  }}
                />
              )}
              {messages.length > 0 && (
                <ThreadAction
                  label="Zdieľanie videí z profilu"
                  onPress={() => setOptionPanel("privacy")}
                  icon={<Eye size={16} color={palette.foreground} />}
                />
              )}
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
          {optionPanel === "privacy" && (
            <>
              <Text style={{ color: palette.mutedForeground }}>
                {status.is_unlocked
                  ? "Obaja ste súhlasili so zdieľaním profilových videí."
                  : "Videá sa sprístupnia, keď s tým budete obaja súhlasiť."}
              </Text>
              {status.is_unlocked ? (
                <ThreadAction
                  label="Zobraziť videá"
                  onPress={() => {
                    setOptionPanel(null);
                    setShowVideos(true);
                  }}
                />
              ) : (
                <>
                  {status.consent_pending && (
                    <Text style={{ color: palette.foreground }}>
                      Súhlas uložený. Čakáme na rozhodnutie druhej osoby.
                    </Text>
                  )}
                  <ThreadAction
                    label={
                      status.consent_pending ? "Odvolať súhlas" : "Súhlasím so zdieľaním videí"
                    }
                    disabled={choicePending}
                    onPress={() => void handleChoice(status.consent_pending ? "withdraw" : "share")}
                  />
                </>
              )}
            </>
          )}
          {choiceFailed && (
            <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
              Voľbu sa nepodarilo uložiť. Skús to znova.
            </Text>
          )}
        </ThreadModal>
      )}
      {active && showVideos && (
        <ThreadModal title="Zdieľanie videí z profilu" onClose={() => setShowVideos(false)}>
          {!status.is_unlocked ? (
            <Text style={{ color: palette.foreground }}>
              Videá sa sprístupnia, keď s tým budete obaja súhlasiť.
            </Text>
          ) : videosQuery.isLoading ? (
            <ActivityIndicator color={palette.accent} />
          ) : videosQuery.isError ? (
            <>
              <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                Videá sa nepodarilo načítať.
              </Text>
              <ThreadAction label="Skúsiť znova" onPress={() => void videosQuery.refetch()} />
            </>
          ) : videosQuery.data?.length ? (
            videosQuery.data.map((url) => <SharedVideoTile key={url} url={url} />)
          ) : (
            <Text style={{ color: palette.mutedForeground }}>Profil nemá dostupné videá.</Text>
          )}
        </ThreadModal>
      )}
    </KeyboardAvoidingView>
  );
}
