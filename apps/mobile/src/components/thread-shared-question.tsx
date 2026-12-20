import { VoicePair } from "@/components/voice-pair";
import { typography } from "@/typography";
import { localizeSharedQuestion, QUESTION_VOICE_MAX_SECONDS } from "@antidote/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Mic, Reply } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { ThreadVoicePlayer } from "@/components/thread-voice-player";
import { VoiceRecorderBox } from "@/components/voice-recorder-box";
import { useHaptic } from "@/lib/haptics";
import { useAppLocale } from "@/lib/locale-context";
import {
  respondToSharedQuestion,
  signQuestionVoice,
  withdrawQuestionVoice,
  type SharedQuestion,
} from "@/lib/shared-question";
import { deleteLocalVoiceDraft, readLocalVoiceDraft, saveLocalVoiceDraft } from "@/lib/storage";
import { submitQuestionVoiceFile } from "@/lib/supabase";
import { useAppTheme } from "@/lib/theme-context";
import { createUuid } from "@/lib/uuid";
import { Radius } from "@/theme";

export function ThreadAction({
  label,
  onPress,
  disabled,
  primary,
  fullWidth,
  destructive,
  icon,
  row,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
  fullWidth?: boolean;
  destructive?: boolean;
  icon?: React.ReactNode;
  row?: boolean;
}) {
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: fullWidth ? 56 : row ? 50 : 44,
        alignSelf: row || fullWidth ? "stretch" : "flex-start",
        alignItems: "center",
        justifyContent: row ? "flex-start" : "center",
        flexDirection: "row",
        gap: 7,
        paddingHorizontal: 15,
        paddingVertical: 8,
        borderRadius: Radius.pill,
        backgroundColor: primary ? palette.accent : palette.muted,
        opacity: disabled ? 0.6 : 1,
      }}
    >
      {icon}
      <Text
        style={{
          flexShrink: 1,
          color: primary
            ? palette.accentForeground
            : destructive
              ? palette.destructive
              : palette.foreground,
          fontFamily: typography.strong,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function QuestionRecording({
  path,
  userId,
  label,
  playingId,
  onPlay,
}: {
  path: string;
  userId: string;
  label: string;
  playingId: string | null;
  onPlay: (id: string) => void;
}) {
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
  const url = useQuery({
    queryKey: ["question-recording", userId, path],
    queryFn: () => signQuestionVoice(path),
    staleTime: 8 * 60_000,
    refetchInterval: 8 * 60_000,
    gcTime: 8 * 60_000,
  });
  if (url.isError && !url.data) {
    return (
      <ThreadAction
        label={t("Načítať nahrávku znova", "Načíst nahrávku znovu", "Reload recording")}
        onPress={() => void url.refetch()}
      />
    );
  }
  if (!url.data)
    return (
      <ActivityIndicator
        accessibilityLabel={t("Načítavam nahrávku…", "Načítám nahrávku…", "Loading recording…")}
        color={palette.accent}
      />
    );
  return (
    <ThreadVoicePlayer
      id={path}
      url={url.data}
      label={label}
      active={playingId === path}
      onActivate={onPlay}
      onReload={async () => (await url.refetch({ throwOnError: true })).data}
    />
  );
}

export function ThreadSharedQuestion({
  question,
  matchId,
  userId,
  name,
  playingId,
  onPlay,
  onReply,
  onRecordingChange,
  onRecorderVisibility,
}: {
  question: SharedQuestion;
  matchId: string;
  userId: string;
  name: string;
  playingId: string | null;
  onPlay: (id: string) => void;
  onReply: (answer: string) => void;
  onRecordingChange?: (recording: boolean) => void;
  onRecorderVisibility?: (open: boolean) => void;
}) {
  const { palette } = useAppTheme();
  const { locale, t } = useAppLocale();
  const haptic = useHaptic();
  const client = useQueryClient();
  const [draft, setDraft] = useState(() => readLocalVoiceDraft(userId, matchId, "answer"));
  const [recording, setRecording] = useState(() => Boolean(draft));
  const [showOwn, setShowOwn] = useState(false);
  const [editing, setEditing] = useState(false);
  const [answer, setAnswer] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingRef = useRef(false);
  const answerId = useRef<string | null>(draft?.id ?? null);
  const own = question.own_voice_path;
  const partner = question.partner_voice_path;
  const prompt = question.voice_required && !own;
  const legacyPartnerAnswer = question.partner_answer;
  const showEditor = question.required || editing;
  const recorderVisible =
    recording && question.voice_required === true && !question.skipped && !own;

  useEffect(() => {
    onRecorderVisibility?.(recorderVisible);
    return () => onRecorderVisibility?.(false);
  }, [onRecorderVisibility, recorderVisible]);

  useEffect(() => {
    if (!own || !draft) return;
    try {
      deleteLocalVoiceDraft(userId, matchId, "answer");
    } catch {
      // The already submitted answer is available from the conversation.
    }
    answerId.current = null;
    setDraft(null);
    setRecording(false);
    void client.invalidateQueries({ queryKey: ["inbox", userId] });
  }, [client, draft, matchId, own, userId]);

  async function save(change: () => Promise<SharedQuestion>, fallback: string) {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    try {
      const next = await change();
      const key = ["shared-question", matchId, userId] as const;
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, next);
      void client.invalidateQueries({ queryKey: ["inbox", userId] });
      haptic("success");
    } catch {
      setError(fallback);
      haptic("error");
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  const respond = (value: string | null) =>
    save(async () => {
      const next = await respondToSharedQuestion(matchId, value);
      setEditing(false);
      setAnswer("");
      return next;
    },
      t(
        "Zmenu sa nepodarilo uložiť. Skús to znova.",
        "Změnu se nepodařilo uložit. Zkus to znovu.",
        "Could not save change. Try again.",
      ),
    );

  if (question.skipped && !question.voice_required) return null;

  return (
    <View
      style={
        prompt
          ? {
              width: "100%",
              maxWidth: 420,
              alignSelf: "center",
              paddingHorizontal: 8,
              gap: 20,
            }
          : {
              backgroundColor: palette.surface,
              borderRadius: Radius.lg,
              borderCurve: "continuous",
              borderWidth: 1,
              borderColor: palette.border,
              padding: 18,
              gap: 12,
            }
      }
    >
      {prompt && !recording && (
        <View style={{ alignSelf: "center" }}>
          <VoicePair width={132} />
        </View>
      )}
      <Text
        style={{
          color: palette.accentInk,
          fontSize: 14,
          fontFamily: typography.strong,
          textAlign: prompt ? "center" : "left",
        }}
      >
        {t("Spoločná otázka", "Společná otázka", "Shared question")}
      </Text>
      <Text
        accessibilityRole="header"
        selectable
        style={{
          color: palette.foreground,
          fontSize: prompt ? 32 : 24,
          fontFamily: typography.title,
          lineHeight: prompt ? 38 : 29,
          textAlign: prompt ? "center" : "left",
        }}
      >
        {localizeSharedQuestion(question.question, locale)}
      </Text>
      {question.voice_required ? (
        own ? (
          <>
            {partner ? (
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <View
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: Radius.pill,
                      backgroundColor: palette.sage,
                    }}
                  />
                  <Text
                    style={{
                      color: palette.sage,
                      fontSize: 12,
                      fontFamily: typography.strong,
                    }}
                  >
                    {t("Odomknuté hlasy", "Odemčené hlasy", "Voices unlocked")}
                  </Text>
                </View>
                <QuestionRecording
                  key={partner}
                  path={partner}
                  userId={userId}
                  label={name}
                  playingId={playingId}
                  onPlay={onPlay}
                />
              </View>
            ) : (
              <>
                <Text
                  accessibilityRole="header"
                  style={{ color: palette.foreground, fontSize: 17, fontFamily: typography.strong }}
                >
                  {t("Čakáš na odpoveď", "Čekáš na odpověď", "Waiting for their reply")}
                </Text>
                <Text style={{ color: palette.mutedForeground }}>
                  {t(
                    "Tvoja nahrávka je uložená.",
                    "Tvá nahrávka je uložená.",
                    "Your recording is saved.",
                  )}
                </Text>
              </>
            )}
            {partner && (
              <ThreadAction
                label={t("Tvoja nahrávka", "Tvá nahrávka", "Your recording")}
                onPress={() => setShowOwn(!showOwn)}
                icon={<ChevronDown size={16} color={palette.foreground} />}
              />
            )}
            {(!partner || showOwn) && (
              <>
                <QuestionRecording
                  key={own}
                  path={own}
                  userId={userId}
                  label={t("Tvoja odpoveď", "Tvá odpověď", "Your answer")}
                  playingId={playingId}
                  onPlay={onPlay}
                />
                {!partner && (
                  <ThreadAction
                    label={t("Vziať odpoveď späť", "Vzít odpověď zpět", "Withdraw answer")}
                    disabled={pending}
                    onPress={() =>
                      void save(
                        () => withdrawQuestionVoice(matchId, own),
                        t(
                          "Odpoveď sa nepodarilo vziať späť. Skús to znova.",
                          "Odpověď se nepodařilo vzít zpět. Zkus to znovu.",
                          "Could not withdraw answer. Try again.",
                        ),
                      )
                    }
                  />
                )}
              </>
            )}
          </>
        ) : recording ? (
          <VoiceRecorderBox
            questionMode
            maxSeconds={QUESTION_VOICE_MAX_SECONDS}
            initialUri={draft ? draft.uri : undefined}
            initialDuration={draft ? draft.duration : undefined}
            sending={pending}
            autoStart={!draft}
            previewLabel={t("Tvoja odpoveď", "Tvá odpověď", "Your answer")}
            submitLabel={
              error
                ? t("Skúsiť znova", "Zkusit znovu", "Try again")
                : t("Odoslať odpoveď", "Odeslat odpověď", "Send answer")
            }
            onRecordingChange={onRecordingChange}
            onCancel={() => {
              onRecordingChange?.(false);
              setRecording(false);
            }}
            onDraftChange={(value) => {
              const id = value ? createUuid() : null;
              answerId.current = id;
              setError(null);
              if (!value || !id) {
                deleteLocalVoiceDraft(userId, matchId, "answer");
                setDraft(null);
                void client.invalidateQueries({ queryKey: ["inbox", userId] });
                return;
              }
              setDraft(
                saveLocalVoiceDraft({
                  userId,
                  matchId,
                  kind: "answer",
                  id,
                  sourceUri: value.uri,
                  duration: value.duration,
                  updatedAt: Date.now(),
                }),
              );
              void client.invalidateQueries({ queryKey: ["inbox", userId] });
            }}
            onSubmit={(uri) =>
              save(async () => {
                const id = (answerId.current ??= createUuid());
                const next = await submitQuestionVoiceFile(
                  matchId,
                  userId,
                  id,
                  draft?.id === id ? draft.uri : uri,
                );
                answerId.current = null;
                setDraft(null);
                setRecording(false);
                try {
                  deleteLocalVoiceDraft(userId, matchId, "answer");
                } catch {
                  // The response is already saved on the server.
                }
                return next;
              },
                t(
                  "Odpoveď sa nepodarilo odoslať. Skús to znova.",
                  "Odpověď se nepodařilo odeslat. Zkus to znovu.",
                  "Could not send answer. Try again.",
                ),
              )
            }
          />
        ) : (
          <>
            <View
              style={{
                backgroundColor: palette.surface,
                borderRadius: Radius.lg,
                borderCurve: "continuous",
                borderWidth: 1,
                borderColor: palette.border,
                padding: 14,
                gap: 12,
              }}
            >
              {[
                {
                  step: "1",
                  title: draft
                    ? t("Dokonči uloženú nahrávku", "Dokonči uloženou nahrávku", "Finish your saved recording")
                    : t(
                        `Nahraj odpoveď · do ${QUESTION_VOICE_MAX_SECONDS} s`,
                        `Nahraj odpověď · do ${QUESTION_VOICE_MAX_SECONDS} s`,
                        `Record your answer · up to ${QUESTION_VOICE_MAX_SECONDS} s`,
                      ),
                  active: true,
                },
                {
                  step: "2",
                  title: t(
                    "Chat a nahrávky sa sprístupnia, keď odpoviete obaja",
                    "Chat a nahrávky se zpřístupní, až odpovíte oba",
                    "Chat and recordings unlock once both of you answer",
                  ),
                  active: false,
                },
              ].map(({ step, title, active }) => (
                <View key={step} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <View
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: Radius.pill,
                      backgroundColor: active ? palette.accent : palette.muted,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text
                      style={{
                        color: active ? palette.accentForeground : palette.mutedForeground,
                        fontFamily: typography.strong,
                        fontSize: 12,
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {step}
                    </Text>
                  </View>
                  <Text
                    style={{
                      flex: 1,
                      color: active ? palette.foreground : palette.mutedForeground,
                      fontFamily: active ? typography.emphasis : typography.body,
                      fontSize: 14,
                      lineHeight: 20,
                    }}
                  >
                    {title}
                  </Text>
                </View>
              ))}
            </View>
            <ThreadAction
              label={
                draft
                  ? t("Pokračovať v odpovedi", "Pokračovat v odpovědi", "Continue answer")
                  : t("Nahrať odpoveď", "Nahrát odpověď", "Record answer")
              }
              fullWidth
              primary
              onPress={() => {
                onRecorderVisibility?.(true);
                setRecording(true);
              }}
              icon={<Mic size={21} color={palette.accentForeground} />}
            />
          </>
        )
      ) : (
        <>
          {question.own_answer && (
            <View style={{ backgroundColor: palette.muted, borderRadius: Radius.md, padding: 12, gap: 4 }}>
              <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>
                {t("Ty", "Ty", "You")}
              </Text>
              <Text selectable style={{ color: palette.foreground }}>
                {question.own_answer}
              </Text>
            </View>
          )}
          {legacyPartnerAnswer ? (
            <>
              <View
                style={{ backgroundColor: palette.muted, borderRadius: Radius.md, padding: 12, gap: 4 }}
              >
                <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>{name}</Text>
                <Text selectable style={{ color: palette.foreground }}>
                  {legacyPartnerAnswer}
                </Text>
              </View>
              <ThreadAction
                label={t("Nadviazať na odpoveď", "Navázat na odpověď", "Reply to answer")}
                onPress={() => onReply(legacyPartnerAnswer)}
                icon={<Reply size={17} color={palette.foreground} />}
              />
            </>
          ) : (
            <>
              <Text style={{ color: palette.mutedForeground }}>
                {question.own_answer
                  ? question.required
                    ? t(
                        "Odpoveď je uložená. Chat sa otvorí, keď odpovie aj druhý človek.",
                        "Odpověď je uložená. Chat se otevře, až odpoví i druhý člověk.",
                        "Answer saved. Chat opens once they reply too.",
                      )
                    : t(
                        "Odpoveď je uložená. Obaja ich uvidíte, keď odpovie aj druhý človek.",
                        "Odpověď je uložená. Oba je uvidíte, až odpoví i druhý člověk.",
                        "Answer saved. You'll both see them once they reply too.",
                      )
                  : question.required
                    ? t(
                        "Keď odpoviete obaja, uvidíte svoje odpovede a otvorí sa chat.",
                        "Až odpovíte oba, uvidíte své odpovědi a otevře se chat.",
                        "Once both of you reply, answers reveal and chat opens.",
                      )
                    : t(
                        "Odpovede sa zobrazia, keď odpoviete obaja.",
                        "Odpovědi se zobrazí, až odpovíte oba.",
                        "Answers reveal once both of you reply.",
                      )}
              </Text>
              {!question.own_answer && showEditor && (
                <TextInput
                  accessibilityLabel={t("Tvoja odpoveď", "Tvá odpověď", "Your answer")}
                  placeholder={t("Tvoja odpoveď", "Tvá odpověď", "Your answer")}
                  placeholderTextColor={palette.mutedForeground}
                  editable={!pending}
                  multiline
                  maxLength={400}
                  value={answer}
                  onChangeText={setAnswer}
                  style={{
                    color: palette.foreground,
                    minHeight: 64,
                    backgroundColor: palette.muted,
                    borderRadius: Radius.md,
                    padding: 12,
                  }}
                />
              )}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {!question.own_answer && (
                  <ThreadAction
                    label={
                      showEditor
                        ? t("Odoslať odpoveď", "Odeslat odpověď", "Send answer")
                        : t("Odpovedať", "Odpovědět", "Answer")
                    }
                    disabled={pending || (showEditor && !answer.trim())}
                    onPress={() => (showEditor ? void respond(answer.trim()) : setEditing(true))}
                  />
                )}
                {(!question.required || question.own_answer) && (
                  <ThreadAction
                    label={
                      question.own_answer
                        ? t("Stiahnuť odpoveď", "Stáhnout odpověď", "Withdraw answer")
                        : t("Preskočiť", "Přeskočit", "Skip")
                    }
                    disabled={pending}
                    onPress={() => void respond(null)}
                  />
                )}
              </View>
            </>
          )}
        </>
      )}
      {error && (
        <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
          {error}
        </Text>
      )}
    </View>
  );
}
