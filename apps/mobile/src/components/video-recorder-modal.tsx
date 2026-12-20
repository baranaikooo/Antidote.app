import { CameraView, useCameraPermissions, useMicrophonePermissions } from "expo-camera";
import { File } from "expo-file-system";
import { useVideoPlayer, VideoView } from "expo-video";
import { Check, RotateCcw, SwitchCamera, Video, X } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Linking, Modal, Platform, Pressable, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHaptic } from "@/lib/haptics";
import { useAppLocale } from "@/lib/locale-context";
import { getSnippetSizeMessage, SNIPPET_MAX_BYTES, SNIPPET_SECONDS } from "@/lib/snippet-video-limits";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";
import { Radius } from "@/theme";

type Props = {
  slotIndex: number | null;
  title?: string;
  onCapture: (slotIndex: number, uri: string) => Promise<void> | void;
  onClose: () => void;
};

function RecordedClipPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.play();
  });

  return (
    <VideoView
      player={player}
      style={{ flex: 1 }}
      contentFit="cover"
      surfaceType="textureView"
      nativeControls={false}
    />
  );
}

const RecordingBadge = React.memo(function RecordingBadge({ color }: { color: string }) {
  const { t } = useAppLocale();
  const [secondsLeft, setSecondsLeft] = useState(SNIPPET_SECONDS);

  useEffect(() => {
    const interval = setInterval(() => {
      setSecondsLeft((prev) => Math.max(1, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <View
      style={{
        position: "absolute",
        top: 16,
        alignSelf: "center",
        backgroundColor: color,
        paddingHorizontal: 14,
        paddingVertical: 6,
        borderRadius: Radius.pill,
      }}
    >
      <Text style={{ color: "#ffffff", fontFamily: typography.title, fontSize: 14 }}>
        {t(`Nahrávam · ${secondsLeft}s`, `Nahrávám · ${secondsLeft}s`, `Recording · ${secondsLeft}s`)}
      </Text>
    </View>
  );
});

export function VideoRecorderModal({
  slotIndex,
  title,
  onCapture,
  onClose,
}: Props) {
  const { palette } = useAppTheme();
  const { locale, t } = useAppLocale();
  const resolvedTitle = title ?? t("Moment do profilu", "Moment do profilu", "Profile moment");
  const haptic = useHaptic();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [cameraPerm, requestCameraPerm, getCameraPerm] = useCameraPermissions();
  const [micPerm, requestMicPerm, getMicPerm] = useMicrophonePermissions();
  const cameraRef = useRef<CameraView>(null);

  const [facing, setFacing] = useState<"front" | "back">("front");
  const [phase, setPhase] = useState<"preview" | "recording" | "review" | "saving">("preview");
  const [recordedUri, setRecordedUri] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [settingsBlocked, setSettingsBlocked] = useState(false);

  useEffect(() => {
    if (slotIndex === null) {
      setPhase("preview");
      setRecordedUri(null);
      setErrorMsg(null);
      setSettingsBlocked(false);
    }
  }, [slotIndex]);

  const hasPermissions = Boolean(cameraPerm?.granted && micPerm?.granted);
  const permissionBlocked =
    Boolean(cameraPerm && !cameraPerm.granted && cameraPerm.canAskAgain === false) ||
    Boolean(micPerm && !micPerm.granted && micPerm.canAskAgain === false) ||
    settingsBlocked;

  useEffect(() => {
    if (slotIndex === null || hasPermissions || typeof AppState?.addEventListener !== "function") return;
    let active = true;
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") return;
      void Promise.all([
        getCameraPerm ? getCameraPerm() : Promise.resolve(undefined),
        getMicPerm ? getMicPerm() : Promise.resolve(undefined),
      ])
        .then(([cam, mic]) => {
          if (!active) return;
          const stillBlocked =
            Boolean(cam && !cam.granted && cam.canAskAgain === false) ||
            Boolean(mic && !mic.granted && mic.canAskAgain === false);
          if (!stillBlocked) {
            setSettingsBlocked(false);
            setErrorMsg(null);
          }
        })
        .catch(() => {});
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [getCameraPerm, getMicPerm, hasPermissions, slotIndex]);

  const askPermissions = async () => {
    haptic("tap");
    if (permissionBlocked) {
      try {
        await Linking.openSettings();
      } catch {
        setErrorMsg(
          t(
            "Otvor nastavenia telefónu a povoľ aplikácii Antidote kameru a mikrofón.",
            "Otevři nastavení telefonu a povol aplikaci Antidote kameru a mikrofon.",
            "Open your phone settings and allow Antidote camera and microphone access.",
          ),
        );
      }
      return;
    }
    const cam = cameraPerm?.granted ? cameraPerm : await requestCameraPerm();
    const mic = micPerm?.granted ? micPerm : await requestMicPerm();
    if (!cam.granted || !mic.granted) {
      const permanentlyDenied = cam.canAskAgain === false || mic.canAskAgain === false;
      setSettingsBlocked(permanentlyDenied);
      setErrorMsg(
        permanentlyDenied
          ? t(
              "V nastaveniach aplikácie povoľ prístup ku kamere a mikrofónu.",
              "V nastavení aplikace povol přístup ke kameře a mikrofonu.",
              "Allow camera and microphone access in app settings.",
            )
          : t(
              "Na nahranie 3-sekundového videa je potrebný prístup ku kamere aj mikrofónu.",
              "Pro nahrání 3sekundového videa je potřeba přístup ke kameře i mikrofonu.",
              "Camera and microphone access are required to record a 3-second video.",
            ),
      );
    } else {
      setSettingsBlocked(false);
      setErrorMsg(null);
    }
  };

  const startRecording = async () => {
    if (!cameraRef.current || phase !== "preview") return;
    haptic("medium");
    setErrorMsg(null);
    setPhase("recording");
    try {
      const result = await cameraRef.current.recordAsync({
        maxDuration: SNIPPET_SECONDS,
        ...(Platform.OS === "ios" && { codec: "avc1" as const }),
      });
      if (result?.uri) {
        const recording = new File(result.uri);
        if (recording.size > SNIPPET_MAX_BYTES) {
          recording.delete();
          setPhase("preview");
          setErrorMsg(getSnippetSizeMessage(locale));
          return;
        }
        setRecordedUri(result.uri);
        setPhase("review");
      } else {
        setPhase("preview");
      }
    } catch {
      setPhase("preview");
      setErrorMsg(
        t(
          "Nepodarilo sa nahrať video. Skús to znova.",
          "Nepodařilo se nahrát video. Zkus to znovu.",
          "Could not record video. Try again.",
        ),
      );
    }
  };

  const stopRecording = () => {
    if (phase !== "recording") return;
    cameraRef.current?.stopRecording();
    haptic("tap");
  };

  const acceptClip = async () => {
    if (slotIndex === null || !recordedUri || phase === "saving") return;
    setPhase("saving");
    setErrorMsg(null);
    try {
      await onCapture(slotIndex, recordedUri);
      haptic("success");
      onClose();
    } catch (err) {
      haptic("error");
      setPhase("review");
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t("Video sa nepodarilo uložiť.", "Video se nepodařilo uložit.", "Could not save video."),
      );
    }
  };

  return (
    <Modal
      visible={slotIndex !== null}
      animationType={reduceMotion ? "none" : "slide"}
      onRequestClose={onClose}
    >
      <View style={{ flex: 1, backgroundColor: "#0c0a0b" }}>
        <View
          style={{
            paddingTop: insets.top + 12,
            paddingHorizontal: 18,
            paddingBottom: 12,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            zIndex: 10,
          }}
        >
          <Pressable
            onPress={onClose}
            style={{
              width: 40,
              height: 40,
              borderRadius: Radius.pill,
              backgroundColor: "rgba(255,255,255,0.14)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <X size={20} color="#ffffff" />
          </Pressable>
          <Text style={{ color: "#ffffff", fontSize: 16, fontFamily: typography.strong }}>{resolvedTitle}</Text>
          {phase === "preview" ? (
            <Pressable
              onPress={() => {
                haptic("tap");
                setFacing((f) => (f === "front" ? "back" : "front"));
              }}
              style={{
                width: 40,
                height: 40,
                borderRadius: Radius.pill,
                backgroundColor: "rgba(255,255,255,0.14)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <SwitchCamera size={20} color="#ffffff" />
            </Pressable>
          ) : (
            <View style={{ width: 40 }} />
          )}
        </View>

        <View style={{ flex: 1, paddingHorizontal: 16, justifyContent: "center" }}>
          {!hasPermissions ? (
            <View
              style={{
                backgroundColor: palette.surface,
                borderRadius: 24,
                borderCurve: "continuous",
                padding: 24,
                gap: 16,
                alignItems: "center",
              }}
            >
              <Video size={32} color={palette.accent} />
              <Text
                style={{
                  color: palette.foreground,
                  fontSize: 18,
                  fontFamily: typography.strong,
                  textAlign: "center",
                }}
              >
                {t("Povoliť kameru a mikrofón", "Povolit kameru a mikrofon", "Allow camera and microphone")}
              </Text>
              <Text
                style={{
                  color: palette.mutedForeground,
                  fontSize: 14,
                  lineHeight: 20,
                  textAlign: "center",
                }}
              >
                {t(
                  "Videomomenty majú dĺžku najviac 3 sekundy a zobrazujú sa len po vzájomnom súhlase v rozhovore.",
                  "Videomomenty mají délku nejvýše 3 sekundy a zobrazují se jen po vzájemném souhlasu v rozhovoru.",
                  "Video moments are up to 3 seconds long and only appear after mutual consent in chat.",
                )}
              </Text>
              {errorMsg && (
                <Text style={{ color: palette.destructive, fontSize: 13, textAlign: "center" }}>
                  {errorMsg}
                </Text>
              )}
              <Pressable
                accessibilityRole="button"
                onPress={() => void askPermissions()}
                style={{
                  backgroundColor: palette.accent,
                  borderRadius: Radius.pill,
                  paddingVertical: 14,
                  paddingHorizontal: 24,
                }}
              >
                <Text style={{ color: "#ffffff", fontFamily: typography.strong, fontSize: 15 }}>
                  {permissionBlocked
                    ? t("Otvoriť nastavenia", "Otevřít nastavení", "Open settings")
                    : t("Povoliť prístup", "Povolit přístup", "Allow access")}
                </Text>
              </Pressable>
            </View>
          ) : slotIndex !== null ? (
            <View
              style={{
                flex: 1,
                // Clipping a live camera surface forces an extra GPU pass per frame on Android.
                ...(Platform.OS === "android"
                  ? {}
                  : { borderRadius: 28, borderCurve: "continuous" as const, overflow: "hidden" as const }),
                backgroundColor: "#000",
              }}
            >
              {(phase === "review" || phase === "saving") && recordedUri ? (
                <RecordedClipPreview uri={recordedUri} />
              ) : (
                <CameraView
                  ref={cameraRef}
                  style={{ flex: 1 }}
                  mode="video"
                  facing={facing}
                  mirror={facing === "front"}
                  // CameraX uses this resolution for Preview even in video mode.
                  pictureSize={Platform.OS === "android" ? "1280x720" : undefined}
                  videoQuality="1080p"
                  videoBitrate={Platform.OS === "android" ? 8_000_000 : undefined}
                  videoStabilizationMode={Platform.OS === "android" ? "off" : "auto"}
                  onMountError={() => {
                    setErrorMsg(
                      t(
                        "Kameru sa nepodarilo spustiť. Skús ju zavrieť a otvoriť znova.",
                        "Kameru se nepodařilo spustit. Zkus ji zavřít a otevřít znovu.",
                        "Could not start camera. Try closing and reopening it.",
                      ),
                    );
                  }}
                />
              )}

              {phase === "recording" && <RecordingBadge color={palette.accent} />}
            </View>
          ) : null}
        </View>

        {errorMsg && hasPermissions && (
          <Text
            style={{
              color: "#ff8187",
              textAlign: "center",
              paddingHorizontal: 20,
              paddingTop: 10,
              fontSize: 13,
            }}
          >
            {errorMsg}
          </Text>
        )}

        <View
          style={{
            paddingTop: 18,
            paddingBottom: insets.bottom + 20,
            paddingHorizontal: 24,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 20,
          }}
        >
          {hasPermissions && phase === "preview" && (
            <Pressable
              onPress={() => void startRecording()}
              accessibilityLabel={t("Spustiť nahrávanie", "Spustit nahrávání", "Start recording")}
              style={{
                width: 76,
                height: 76,
                borderRadius: Radius.pill,
                borderWidth: 4,
                borderColor: "#ffffff",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <View
                style={{
                  width: 58,
                  height: 58,
                  borderRadius: Radius.pill,
                  backgroundColor: palette.accent,
                }}
              />
            </Pressable>
          )}

          {hasPermissions && phase === "recording" && (
            <Pressable
              onPress={stopRecording}
              accessibilityLabel={t("Zastaviť nahrávanie", "Zastavit nahrávání", "Stop recording")}
              style={{
                width: 76,
                height: 76,
                borderRadius: Radius.pill,
                borderWidth: 4,
                borderColor: palette.accent,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 6,
                  backgroundColor: palette.accent,
                }}
              />
            </Pressable>
          )}

          {(phase === "review" || phase === "saving") && (
            <>
              <Pressable
                onPress={() => {
                  haptic("tap");
                  setRecordedUri(null);
                  setPhase("preview");
                }}
                disabled={phase === "saving"}
                style={{
                  flex: 1,
                  minHeight: 50,
                  borderRadius: Radius.pill,
                  backgroundColor: "rgba(255,255,255,0.14)",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                <RotateCcw size={18} color="#ffffff" />
                <Text style={{ color: "#ffffff", fontFamily: typography.strong, fontSize: 15 }}>
                  {t("Znova", "Znovu", "Retake")}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => void acceptClip()}
                disabled={phase === "saving"}
                style={{
                  flex: 1,
                  minHeight: 50,
                  borderRadius: Radius.pill,
                  backgroundColor: palette.accent,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                {phase === "saving" ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <>
                    <Check size={18} color="#ffffff" />
                    <Text style={{ color: "#ffffff", fontFamily: typography.strong, fontSize: 15 }}>
                      {t("Použiť", "Použít", "Use")}
                    </Text>
                  </>
                )}
              </Pressable>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}
