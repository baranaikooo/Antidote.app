import {
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { AudioLines, Mic, Send, Square, Trash2, X } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { ThreadVoicePlayer } from "@/components/thread-voice-player";
import { useMicrophonePermission } from "@/lib/use-microphone-permission";
import { useHaptic } from "@/lib/haptics";
import { useAppLocale } from "@/lib/locale-context";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";
import { Radius } from "@/theme";

type Props = {
  questionMode?: boolean;
  maxSeconds?: number;
  initialUri?: string | null;
  initialDuration?: number;
  sending?: boolean;
  submitLabel?: string;
  recordingLabel?: string;
  previewLabel?: string;
  autoStart?: boolean;
  onRecordingChange?: (recording: boolean) => void;
  onDraftChange?: (draft: { uri: string; duration: number } | null) => void;
  onSubmit: (uri: string, durationSeconds: number) => Promise<void> | void;
  onCancel?: () => void;
};

const recorderOptions = { ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true };
const playbackMode = { allowsRecording: false, playsInSilentMode: true };

function peakLevels(levels: number[]) {
  if (levels.length === 0) return undefined;
  const maxLevel = Math.max(0.08, ...levels);
  return Array.from({ length: 24 }, (_, index) => {
    const start = Math.floor((index * levels.length) / 24);
    const end = Math.max(start + 1, Math.floor(((index + 1) * levels.length) / 24));
    return Math.max(0.16, Math.max(...levels.slice(start, end)) / maxLevel);
  });
}

function formatTime(seconds: number) {
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

export function VoiceRecorderBox({
  questionMode = false,
  maxSeconds = 20,
  initialUri = null,
  initialDuration = 0,
  sending = false,
  submitLabel,
  recordingLabel,
  previewLabel,
  autoStart = false,
  onRecordingChange,
  onDraftChange,
  onSubmit,
  onCancel,
}: Props) {
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
  const resolvedSubmitLabel = submitLabel ?? t("Odoslať", "Odeslat", "Send");
  const resolvedRecordingLabel = recordingLabel ?? t("Nahrávam", "Nahrávám", "Recording");
  const resolvedPreviewLabel = previewLabel ?? t("Hlasovka", "Hlasovka", "Voice note");
  const haptic = useHaptic();
  const reduceMotion = useReducedMotion();
  const microphone = useMicrophonePermission();
  const recorder = useAudioRecorder(recorderOptions);
  const state = useAudioRecorderState(recorder, 120);
  const lock = useRef(false);
  const mounted = useRef(false);
  const didAutoStart = useRef(false);
  const recordingMode = useRef(false);
  const levels = useRef<number[]>([]);
  const onRecordingChangeRef = useRef(onRecordingChange);
  onRecordingChangeRef.current = onRecordingChange;
  const [recordingSetup, setRecordingSetup] = useState(false);
  const [uri, setUri] = useState(initialUri);
  const [duration, setDuration] = useState(initialDuration);
  const [peaks, setPeaks] = useState<number[]>();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const elapsed = Math.min(maxSeconds, Math.floor(state.durationMillis / 1000));
  const liveLevel = Number.isFinite(state.metering) ? Math.pow(10, (state.metering ?? 0) / 40) : 0;

  useEffect(() => {
    mounted.current = true;
    if (autoStart && !initialUri && !didAutoStart.current) {
      didAutoStart.current = true;
      void startRecording();
    }
    return () => {
      mounted.current = false;
      if (recordingMode.current) {
        void setAudioModeAsync(playbackMode).catch(() => {});
      }
    };
    // Auto-start runs once on mount when opening a fresh recorder.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const notify = onRecordingChangeRef.current;
    if (!notify) return;
    if (!state.isRecording) {
      notify(false);
      return;
    }
    notify(true);
    const id = setInterval(() => onRecordingChangeRef.current?.(true), 2000);
    return () => {
      clearInterval(id);
      onRecordingChangeRef.current?.(false);
    };
  }, [state.isRecording]);

  async function startRecording() {
    if (lock.current) return;
    lock.current = true;
    setRecordingSetup(true);
    setErrorMsg(null);
    try {
      const granted = await microphone.request();
      if (!mounted.current) return;
      if (!granted) {
        haptic("warning");
        return;
      }
      haptic("medium");
      levels.current = [];
      recordingMode.current = true;
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      if (!mounted.current) {
        await setAudioModeAsync(playbackMode).catch(() => {});
        return;
      }
      await recorder.prepareToRecordAsync();
      if (mounted.current) recorder.record();
    } catch {
      haptic("error");
      setErrorMsg(
        t(
          "Nahrávanie sa nepodarilo spustiť. Skús to znova.",
          "Nahrávání se nepodařilo spustit. Zkus to znovu.",
          "Could not start recording. Try again.",
        ),
      );
      await setAudioModeAsync(playbackMode).catch(() => {});
      recordingMode.current = false;
    } finally {
      lock.current = false;
      if (mounted.current) setRecordingSetup(false);
    }
  }

  async function finishRecording(keep: boolean) {
    if (lock.current || !recorder.getStatus().isRecording) return;
    lock.current = true;
    setRecordingSetup(true);
    try {
      const length = Math.max(
        1,
        Math.min(maxSeconds, Math.round(recorder.getStatus().durationMillis / 1000)),
      );
      await recorder.stop();
      if (mounted.current) haptic(keep ? "tap" : "warning");
      if (mounted.current && keep && recorder.uri) {
        setUri(recorder.uri);
        setDuration(length);
        setPeaks(peakLevels(levels.current));
        try {
          onDraftChange?.({ uri: recorder.uri, duration: length });
        } catch {
          setErrorMsg(
            t(
              "Nahrávku sa nepodarilo uložiť do zariadenia. Môžeš ju ešte odoslať.",
              "Nahrávku se nepodařilo uložit do zařízení. Můžeš ji ještě odeslat.",
              "Could not save draft locally. You can still send it.",
            ),
          );
        }
      }
    } catch {
      haptic("error");
      setErrorMsg(
        t(
          "Nahrávanie sa prerušilo. Skús to znova.",
          "Nahrávání se přerušilo. Zkus to znovu.",
          "Recording was interrupted. Try again.",
        ),
      );
    } finally {
      await setAudioModeAsync(playbackMode).catch(() => {});
      recordingMode.current = false;
      lock.current = false;
      if (mounted.current) setRecordingSetup(false);
    }
  }

  useEffect(() => {
    if (!state.isRecording) return;
    if (Number.isFinite(state.metering)) levels.current.push(liveLevel);
    if (state.durationMillis >= maxSeconds * 1000) void finishRecording(true);
    // Keep the stop operation tied to the native recorder ticks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveLevel, maxSeconds, state.durationMillis, state.isRecording, state.metering]);

  const button = {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    borderRadius: 16,
    minHeight: questionMode ? 52 : 46,
    paddingVertical: 8,
    paddingHorizontal: 12,
  } as const;

  return (
    <View
      style={
        questionMode
          ? { gap: 16 }
          : {
              backgroundColor: palette.surface,
              borderRadius: Radius.lg,
              borderCurve: "continuous",
              borderWidth: 1,
              borderColor: palette.border,
              padding: 14,
              gap: 10,
            }
      }
    >
      {(errorMsg || microphone.error) && (
        <Text accessibilityRole="alert" style={{ color: palette.destructive, fontSize: 13 }}>
          {errorMsg || microphone.error}
        </Text>
      )}
      {uri ? (
        <>
          <ThreadVoicePlayer
            key={uri}
            id={uri}
            url={uri}
            label={resolvedPreviewLabel}
            duration={duration}
            peaks={peaks}
            active={!sending}
            onActivate={() => {}}
            preview
          />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {onCancel && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("Zavrieť", "Zavřít", "Close")}
                disabled={sending}
                onPress={onCancel}
                style={{
                  ...button,
                  width: 44,
                  paddingHorizontal: 0,
                  backgroundColor: palette.muted,
                }}
              >
                <X size={17} color={palette.foreground} />
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Zahodiť nahrávku", "Zahodit nahrávku", "Discard recording")}
              disabled={sending}
              style={{ ...button, width: 44, paddingHorizontal: 0, backgroundColor: palette.muted }}
              onPress={() => {
                haptic("warning");
                try {
                  onDraftChange?.(null);
                  setUri(null);
                  setDuration(0);
                  setErrorMsg(null);
                } catch {
                  setErrorMsg(
                    t(
                      "Nahrávku sa nepodarilo zahodiť. Skús to znova.",
                      "Nahrávku se nepodařilo zahodit. Zkus to znovu.",
                      "Could not discard recording. Try again.",
                    ),
                  );
                }
              }}
            >
              <Trash2 size={16} color={palette.foreground} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                sending
                  ? t("Odosielam…", "Odesílám…", "Sending…")
                  : resolvedSubmitLabel
              }
              disabled={sending}
              style={{ ...button, flex: 1, backgroundColor: palette.accent }}
              onPress={() => void onSubmit(uri, duration)}
            >
              {sending ? (
                <ActivityIndicator color={palette.accentForeground} />
              ) : (
                <>
                  <Text
                    style={{ color: palette.accentForeground, fontFamily: typography.strong, flexShrink: 1 }}
                  >
                    {resolvedSubmitLabel}
                  </Text>
                  <Send size={16} color={palette.accentForeground} />
                </>
              )}
            </Pressable>
          </View>
        </>
      ) : state.isRecording ? (
        <>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
              <AudioLines size={22} color={palette.accentInk} />
              <Text
                accessibilityLiveRegion="polite"
                style={{ color: palette.accentInk, fontFamily: typography.strong }}
              >
                {resolvedRecordingLabel}
              </Text>
            </View>
            <Text style={{ color: palette.foreground, fontVariant: ["tabular-nums"] }}>
              {formatTime(elapsed)} / {formatTime(maxSeconds)}
            </Text>
          </View>
          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={t("Čas nahrávania", "Čas nahrávání", "Recording time")}
            accessibilityValue={{
              min: 0,
              now: elapsed,
              max: maxSeconds,
              text: t(
                `${elapsed} z ${maxSeconds} sekúnd`,
                `${elapsed} z ${maxSeconds} sekund`,
                `${elapsed} of ${maxSeconds} seconds`,
              ),
            }}
            style={{
              height: 4,
              borderRadius: 2,
              backgroundColor: palette.muted,
              overflow: "hidden",
            }}
          >
            <View
              style={{
                height: "100%",
                width: String((elapsed / maxSeconds) * 100) + "%",
                backgroundColor: palette.accent,
              }}
            />
          </View>
          {!reduceMotion && (
            <View
              accessible={false}
              style={{
                height: questionMode ? 78 : 36,
                flexDirection: "row",
                gap: 3,
                alignItems: "center",
                borderRadius: Radius.md,
                paddingHorizontal: 10,
                backgroundColor: questionMode ? "transparent" : palette.muted,
              }}
            >
              {Array.from({ length: questionMode ? 37 : 20 }, (_, index) => {
                const distance = Math.abs(index - 18);
                const sample = distance === 0 ? liveLevel : (levels.current.at(-distance) ?? 0);
                return (
                  <View
                    key={index}
                    style={{
                      flex: 1,
                      height: questionMode
                        ? 4 + Math.min(1, sample * 1.8) * (72 - distance * 3)
                        : 5 + Math.min(25, liveLevel * (30 - Math.abs(index - 9.5) * 2)),
                      borderRadius: 5,
                      backgroundColor: palette.accentInk,
                      opacity: questionMode ? 1 - distance * 0.035 : 1,
                    }}
                  />
                );
              })}
            </View>
          )}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Zahodiť nahrávanie", "Zahodit nahrávání", "Discard recording")}
              disabled={recordingSetup}
              style={{ ...button, width: 44, paddingHorizontal: 0, backgroundColor: palette.muted }}
              onPress={() => void finishRecording(false)}
            >
              <Trash2 size={16} color={palette.foreground} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Zastaviť nahrávanie", "Zastavit nahrávání", "Stop recording")}
              disabled={recordingSetup}
              style={{ ...button, flex: 1, backgroundColor: palette.accent }}
              onPress={() => void finishRecording(true)}
            >
              <Square size={14} color={palette.accentForeground} fill={palette.accentForeground} />
              <Text style={{ color: palette.accentForeground, fontFamily: typography.strong, flexShrink: 1 }}>
                {t("Hotovo", "Hotovo", "Done")}
              </Text>
            </Pressable>
          </View>
        </>
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              microphone.blocked
                ? t("Otvoriť nastavenia", "Otevřít nastavení", "Open settings")
                : t("Nahrať hlasovku", "Nahrát hlasovku", "Record voice note")
            }
            disabled={recordingSetup}
            onPress={() => void (microphone.blocked ? microphone.openSettings() : startRecording())}
            style={{
              ...button,
              flex: 1,
              backgroundColor: palette.accent,
            }}
          >
            {recordingSetup ? (
              <ActivityIndicator color={palette.accentForeground} />
            ) : (
              <>
                <Mic size={18} color={palette.accentForeground} />
                <Text style={{ color: palette.accentForeground, fontFamily: typography.strong, flexShrink: 1 }}>
                  {microphone.blocked
                    ? t("Otvoriť nastavenia", "Otevřít nastavení", "Open settings")
                    : t("Nahrať", "Nahrát", "Record")}
                </Text>
              </>
            )}
          </Pressable>
          {onCancel && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Zavrieť", "Zavřít", "Close")}
              disabled={recordingSetup}
              onPress={onCancel}
              style={{ ...button, width: 44, paddingHorizontal: 0, backgroundColor: palette.muted }}
            >
              <X size={17} color={palette.foreground} />
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}
