import {
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { Mic, RotateCcw, Square, Trash2 } from "lucide-react-native";
import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { formatMediaTime, VoiceIntroPlayer } from "@/components/profile-card-details";
import { ProfileAction, ProfileSheet } from "@/components/profile-sheet";
import { useMicrophonePermission } from "@/lib/use-microphone-permission";
import { useHaptic } from "@/lib/haptics";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";

const MAX_INTRO_SECONDS = 10;
const OPTIONS = { ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true };

export function VoiceIntroDrawer({
  hasExisting,
  visible,
  onClose,
  onClosed,
  onSave,
  onRemove,
}: {
  hasExisting: boolean;
  visible: boolean;
  onClose: () => void;
  onClosed: () => void;
  onSave: (uri: string, duration: number) => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const { palette } = useAppTheme();
  const haptic = useHaptic();
  const microphone = useMicrophonePermission();
  const [state, setState] = useState<"ready" | "preparing" | "recording" | "stopping">("ready");
  const [draft, setDraft] = useState<{ uri: string; duration: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const capture = useRef<{ started: number; duration?: number } | null>(null);

  const recorder = useAudioRecorder(OPTIONS, (status) => {
    if ((!status.isFinished && !status.hasError) || !capture.current) return;
    const { started, duration } = capture.current;
    capture.current = null;
    void setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    setState("ready");
    const seconds = duration ?? (Date.now() - started) / 1000;
    if (status.hasError) {
      setError("Nahrávanie sa prerušilo. Skús to znova.");
    } else if (seconds < 1) {
      setError("Nahrávka je príliš krátka (aspoň 1 sekundu).");
    } else if (!status.url) {
      setError("V nahrávke nie je zvuk. Skús ju nahrať znova.");
    } else {
      setDraft({ uri: status.url, duration: Math.min(MAX_INTRO_SECONDS, Math.round(seconds)) });
    }
  });
  const meter = useAudioRecorderState(recorder, 120);
  const elapsed = Math.min(MAX_INTRO_SECONDS, meter.durationMillis / 1000);
  const recording = state === "recording" || state === "stopping";

  const start = async () => {
    if (state !== "ready" || busy) return;
    if (microphone.blocked) return microphone.openSettings();
    setState("preparing");
    setError("");
    try {
      const granted = await microphone.request();
      if (!granted) {
        setState("ready");
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      capture.current = { started: Date.now() };
      recorder.record({ forDuration: MAX_INTRO_SECONDS });
      setDraft(null);
      setState("recording");
      haptic("medium");
    } catch {
      capture.current = null;
      void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      setError("Nepodarilo sa spustiť mikrofón.");
      setState("ready");
    }
  };

  const stop = async () => {
    if (state !== "recording" || !capture.current) return;
    setState("stopping");
    capture.current.duration = recorder.getStatus().durationMillis / 1000;
    haptic("tap");
    try {
      await recorder.stop();
    } catch {
      capture.current = null;
      void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      setState("ready");
      setError("Nahrávanie sa prerušilo. Skús to znova.");
    }
  };

  const save = async (remove: boolean) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (remove) await onRemove();
      else if (draft) await onSave(draft.uri, draft.duration);
      onClose();
    } catch {
      setError(
        remove
          ? "Hlasovú vizitku sa nepodarilo odstrániť."
          : "Hlasovú vizitku sa nepodarilo uložiť. Skús to znova.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <ProfileSheet
      title="Hlasová vizitka (do 10 s)"
      visible={visible}
      onClose={onClose}
      onClosed={onClosed}
      closeDisabled={busy || state !== "ready"}
    >
      <Text style={{ color: palette.mutedForeground }}>
        Krátky pozdrav alebo myšlienka, ktorú si ostatní vypočujú priamo na tvojej karte v
        Spojeniach.
      </Text>
      {!!(error || microphone.error) && (
        <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
          {error || microphone.error}
        </Text>
      )}
      {draft ? (
        <View style={{ gap: 8 }}>
          <VoiceIntroPlayer url={draft.uri} duration={draft.duration} title="Tvoja nová vizitka" />
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              justifyContent: "space-between",
              gap: 6,
            }}
          >
            <ProfileAction
              label={microphone.blocked ? "Otvoriť nastavenia" : "Nahrať znova"}
              disabled={busy || state !== "ready"}
              onPress={() => void start()}
            >
              <RotateCcw size={16} color={palette.foreground} />
            </ProfileAction>
            <ProfileAction
              label={busy ? "Ukladám…" : "Uložiť vizitku"}
              primary
              disabled={busy || state !== "ready"}
              onPress={() => void save(false)}
            />
          </View>
        </View>
      ) : (
        <View
          style={{
            borderRadius: 16,
            backgroundColor: palette.muted,
            padding: 14,
            gap: 10,
            alignItems: "center",
          }}
        >
          <Text
            style={{
              color: palette.foreground,
              fontSize: 24,
              fontFamily: typography.title,
              fontVariant: ["tabular-nums"],
            }}
          >
            {formatMediaTime(recording ? elapsed : 0)}{" "}
            <Text style={{ fontSize: 14, fontFamily: typography.body, color: palette.mutedForeground }}>
              / 0:10
            </Text>
          </Text>
          <View
            style={{
              width: "100%",
              height: 7,
              borderRadius: 5,
              backgroundColor: palette.background,
              overflow: "hidden",
            }}
          >
            <View
              style={{
                width: `${recording ? Math.max(8, elapsed * 10) : 0}%`,
                height: "100%",
                backgroundColor: palette.accent,
                opacity:
                  meter.metering === undefined ? 1 : Math.max(0.5, (meter.metering + 60) / 60),
              }}
            />
          </View>
          <ProfileAction
            primary
            label={
              recording
                ? "Zastaviť nahrávanie"
                : state === "preparing"
                  ? "Pripájam mikrofón…"
                  : microphone.blocked
                    ? "Otvoriť nastavenia"
                    : "Spustiť nahrávanie"
            }
            disabled={busy || state === "preparing" || state === "stopping"}
            onPress={() => void (recording ? stop() : start())}
          >
            {recording ? (
              <Square size={16} color={palette.accentForeground} />
            ) : (
              <Mic size={16} color={palette.accentForeground} />
            )}
          </ProfileAction>
        </View>
      )}
      {hasExisting && state === "ready" && !draft && (
        <ProfileAction
          label="Odstrániť hlasovú vizitku"
          danger
          disabled={busy}
          onPress={() => void save(true)}
        >
          <Trash2 size={16} color={palette.destructive} />
        </ProfileAction>
      )}
      <ProfileAction label="Zavrieť" disabled={busy || state !== "ready"} onPress={onClose} />
    </ProfileSheet>
  );
}
