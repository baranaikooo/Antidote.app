import {
  getRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from "expo-audio";
import { useQuery } from "@tanstack/react-query";
import { Check, Pause, Play } from "lucide-react-native";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Platform, Pressable, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { useAppLocale } from "@/lib/locale-context";
import { kv } from "@/lib/storage";
import { signChatVoice } from "@/lib/supabase";
import { useAppTheme } from "@/lib/theme-context";
import { useHaptic } from "@/lib/haptics";
import { typography } from "@/typography";

const WAVEFORM_BAR_COUNT = 28;
const STATUS_INTERVAL_MS = 100;
const clampRatio = (ratio: number) => Math.min(1, Math.max(0, ratio));

function seededWaveform(seed: string, count = WAVEFORM_BAR_COUNT) {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Array.from({ length: count }, (_, index) => {
    hash ^= index + 1;
    hash = Math.imul(hash, 16777619);
    const normalized = ((hash >>> 0) % 1000) / 1000;
    const contour = 0.25 + 0.5 * Math.sin(((index + 0.5) / count) * Math.PI);
    return Math.min(1, Math.max(0.18, contour * 0.55 + normalized * 0.55));
  });
}

function clock(seconds: number) {
  const safe = Math.max(0, Math.round(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

type Props = {
  id: string;
  url: string;
  label: string;
  duration?: number;
  peaks?: number[];
  received?: boolean;
  preview?: boolean;
  active: boolean;
  onActivate: (id: string) => void | false;
  onReload?: () => Promise<string | undefined>;
};

export function ThreadHistoryVoice({
  id,
  userId,
  path,
  url,
  ...props
}: Omit<Props, "onReload"> & { userId: string; path?: string }) {
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
  const signedUrl = useQuery({
    queryKey: ["thread-voice", userId, path],
    queryFn: () => signChatVoice(path!),
    enabled: Boolean(path),
    staleTime: 50 * 60_000,
    retry: false,
  });
  const source = signedUrl.data ?? url;
  if (source) {
    return (
      <ThreadVoicePlayer
        {...props}
        id={id}
        url={source}
        onReload={path ? async () => (await signedUrl.refetch({ throwOnError: true })).data : undefined}
      />
    );
  }
  return (
    <Pressable
      accessibilityRole={signedUrl.isError ? "button" : undefined}
      accessibilityState={{ busy: signedUrl.isFetching }}
      disabled={!signedUrl.isError || signedUrl.isFetching}
      onPress={() => void signedUrl.refetch()}
      style={{ minHeight: 66, justifyContent: "center", gap: 5 }}
    >
      <ThreadVoiceWaveformPreview id={id} color={palette.mutedForeground} />
      <Text style={{ color: palette.mutedForeground, fontSize: 12 }}>
        {signedUrl.isError
          ? t("Načítať hlasovku znova", "Načíst hlasovku znovu", "Reload voice note")
          : path
            ? t("Načítavam hlasovku…", "Načítám hlasovku…", "Loading voice note…")
            : t("Hlasovka nie je dostupná", "Hlasovka není dostupná", "Voice note unavailable")}
      </Text>
    </Pressable>
  );
}

export function ThreadVoicePlayer({
  id,
  url,
  label,
  duration = 0,
  peaks,
  received = false,
  preview = false,
  active,
  onActivate,
  onReload,
}: Props) {
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
  const haptic = useHaptic();
  const [initialSource] = useState(url);
  const loadedSource = useRef(initialSource);
  const player = useAudioPlayer(initialSource, { updateInterval: STATUS_INTERVAL_MS });
  const status = useAudioPlayerStatus(player);
  const [speed, setSpeed] = useState<1 | 1.25 | 1.5>(1);
  const [failed, setFailed] = useState(false);
  const [listened, setListened] = useState(
    () => kv.get(`antidote:voice-listened:${id}`) === "true",
  );
  const [scrub, setScrub] = useState<number | null>(null);
  const baseWaveform = useMemo(() => seededWaveform(id), [id]);
  const [sampledBars, setSampledBars] = useState<number[]>(baseWaveform);
  const [width, setWidth] = useState(0);
  const waveformOrigin = useRef(0);
  const pendingPlay = useRef<object | null>(null);
  const total = status.duration || duration;
  const currentTime = status.currentTime;
  const position = total > 0 ? clampRatio(currentTime / total) : 0;
  const ratio = scrub ?? position;
  const playing = status.playing;
  const advancing = playing && !status.isBuffering && active && total > 0 && scrub === null;
  const fill = useSharedValue(ratio);
  const lastTime = useRef(currentTime);
  const hasSavedPeaks = Boolean(peaks?.length);
  const bars = hasSavedPeaks ? peaks! : sampledBars;

  useEffect(() => {
    setSampledBars(baseWaveform);
  }, [baseWaveform]);

  useEffect(() => {
    const elapsed = currentTime - lastTime.current;
    lastTime.current = currentTime;
    if (!advancing || elapsed < 0 || elapsed > 0.35) fill.set(ratio);
    if (advancing) {
      const next = clampRatio((currentTime + (STATUS_INTERVAL_MS / 1000) * speed) / total);
      fill.set(withTiming(next, { duration: STATUS_INTERVAL_MS, easing: Easing.linear }));
    }
  }, [advancing, currentTime, fill, ratio, speed, total]);

  const fillStyle = useAnimatedStyle(() => ({ width: fill.get() * width }));

  useEffect(() => {
    if (
      !active ||
      !status.playing ||
      hasSavedPeaks ||
      total <= 0 ||
      !player.isAudioSamplingSupported
    )
      return;
    let activeSampling = true;
    let sampling = false;
    const subscription = player.addListener("audioSampleUpdate", ({ channels, timestamp }) => {
      if (!Number.isFinite(timestamp) || timestamp < 0) return;
      const index = Math.min(
        WAVEFORM_BAR_COUNT - 1,
        Math.floor((timestamp / total) * WAVEFORM_BAR_COUNT),
      );
      let max = 0;
      for (const { frames } of channels) {
        for (const frame of frames) max = Math.max(max, Math.abs(frame));
      }
      const height = Math.max(0.18, Math.min(1, Math.sqrt(max)));
      setSampledBars((previous) => {
        if (Math.abs(height - previous[index]) < 0.04) return previous;
        const next = [...previous];
        next[index] = height;
        return next;
      });
    });
    const enable = async () => {
      // Android needs the existing microphone permission to read playback samples.
      if (Platform.OS === "android" && !(await getRecordingPermissionsAsync()).granted) return;
      if (!activeSampling) return;
      player.setAudioSamplingEnabled(true);
      sampling = true;
    };
    void enable().catch(() => {});
    return () => {
      activeSampling = false;
      subscription.remove();
      if (sampling) player.setAudioSamplingEnabled(false);
    };
  }, [active, hasSavedPeaks, player, status.playing, total]);

  useEffect(() => {
    if (!active && status.playing) player.pause();
  }, [active, player, status.playing]);

  useEffect(() => {
    if (!received) return;
    const subscription = player.addListener("playbackStatusUpdate", (update) => {
      if (!update.didJustFinish) return;
      kv.set(`antidote:voice-listened:${id}`, "true");
      setListened(true);
    });
    return () => subscription.remove();
  }, [id, player, received]);

  useEffect(() => {
    if (!active) pendingPlay.current = null;
  }, [active]);

  useEffect(() => () => {
    pendingPlay.current = null;
  }, []);

  async function playAt(seconds?: number) {
    if (pendingPlay.current || onActivate(id) === false) return;
    if (seconds === undefined) haptic("tap");
    const request = {};
    pendingPlay.current = request;
    setFailed(false);
    try {
      if (status.error) {
        const freshSource = loadedSource.current === url && onReload ? await onReload() : url;
        if (pendingPlay.current !== request) return;
        if (!freshSource) throw new Error("Missing voice URL");
        player.replace(freshSource);
        loadedSource.current = freshSource;
      }
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      if (pendingPlay.current !== request) return;
      if (seconds !== undefined) {
        await player.seekTo(seconds);
      } else if (!status.error && total > 0 && player.currentTime >= total - 0.05) {
        await player.seekTo(0);
      }
      if (pendingPlay.current !== request) return;
      if (speed !== 1) player.setPlaybackRate(speed);
      player.play();
    } catch {
      if (pendingPlay.current === request) {
        haptic("error");
        setFailed(true);
      }
    } finally {
      if (pendingPlay.current === request) pendingPlay.current = null;
    }
  }

  function seek(next: number) {
    if (total <= 0) return;
    const seconds = next * Math.max(0, total - 0.1);
    if (preview) void player.seekTo(seconds).catch(() => setFailed(true));
    else void playAt(seconds);
  }

  const ratioAt = (x: number) => clampRatio(x / Math.max(1, width));
  const gestureValues = useRef({ ratioAt, seek, total });
  useLayoutEffect(() => {
    gestureValues.current = { ratioAt, seek, total };
  });
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) =>
      gestureValues.current.total > 0 && Math.abs(gesture.dx) > 6 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderGrant: ({ nativeEvent }) => {
      waveformOrigin.current = nativeEvent.pageX - nativeEvent.locationX;
      setScrub(gestureValues.current.ratioAt(nativeEvent.locationX));
    },
    onPanResponderMove: (_event, gesture) => {
      setScrub(gestureValues.current.ratioAt(gesture.moveX - waveformOrigin.current));
    },
    onPanResponderRelease: ({ nativeEvent }) => {
      setScrub(null);
      const { ratioAt, seek } = gestureValues.current;
      seek(ratioAt(nativeEvent.pageX - waveformOrigin.current));
    },
    onPanResponderTerminate: () => setScrub(null),
  }), []);

  const progressColor = playing ? palette.accentInk : palette.accent;
  return (
    <View style={{ width: "100%", gap: 5 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            playing
              ? t(`Pozastaviť · ${label}`, `Pozastavit · ${label}`, `Pause · ${label}`)
              : t(`Prehrať · ${label}`, `Přehrát · ${label}`, `Play · ${label}`)
          }
          onPress={() => {
            if (playing) {
              haptic("tap");
              player.pause();
            } else void playAt();
          }}
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: playing ? palette.accent : palette.muted,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {playing ? (
            <Pause size={17} color={palette.accentForeground} />
          ) : (
            <Play size={17} color={palette.foreground} />
          )}
        </Pressable>
        <View {...pan.panHandlers} style={{ flex: 1 }}>
          <Pressable
            accessibilityRole="adjustable"
            accessibilityLabel={t(`Priebeh · ${label}`, `Průběh · ${label}`, `Progress · ${label}`)}
            accessibilityValue={{ min: 0, max: 100, now: Math.round(ratio * 100) }}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onAccessibilityAction={(event) =>
              seek(
                Math.min(
                  1,
                  Math.max(
                    0,
                    ratio + (event.nativeEvent.actionName === "increment" ? 0.05 : -0.05),
                  ),
                ),
              )
            }
            onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
            onPress={(event) => seek(ratioAt(event.nativeEvent.locationX))}
            style={{ minHeight: 44, justifyContent: "center" }}
          >
            <WaveformBars bars={bars} color={palette.mutedForeground} dimmed />
            <Animated.View
              pointerEvents="none"
              style={[{ position: "absolute", overflow: "hidden" }, fillStyle]}
            >
              <WaveformBars bars={bars} color={progressColor} width={width} />
            </Animated.View>
          </Pressable>
        </View>
        {!preview && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(
              `Rýchlosť prehrávania · ${speed}×`,
              `Rychlost přehrávání · ${speed}×`,
              `Playback speed · ${speed}×`,
            )}
            onPress={() => {
              const next: 1 | 1.25 | 1.5 = speed === 1 ? 1.25 : speed === 1.25 ? 1.5 : 1;
              player.setPlaybackRate(next);
              haptic("tick");
              setSpeed(next);
            }}
            style={{
              minWidth: 48,
              minHeight: 44,
              borderRadius: 22,
              paddingHorizontal: 7,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: palette.muted,
            }}
          >
            <Text style={{ color: palette.foreground, fontSize: 12, fontFamily: typography.strong }}>
              {speed}×
            </Text>
          </Pressable>
        )}
      </View>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          gap: 6,
          alignItems: "center",
        }}
      >
        <Text style={{ color: palette.mutedForeground, flex: 1, fontSize: 12 }}>{label}</Text>
        {received && (listened || status.didJustFinish) && (
          <Text style={{ color: palette.accentInk, fontSize: 11 }}>
            <Check size={11} color={palette.accentInk} />{" "}
            {t("vypočuté", "poslechnuto", "listened")}
          </Text>
        )}
        <Text
          style={{ color: palette.mutedForeground, fontSize: 12, fontVariant: ["tabular-nums"] }}
        >
          {playing || currentTime > 0 ? `${clock(ratio * total)} / ` : ""}
          {clock(total)}
        </Text>
      </View>
      {(failed || status.error) && (
        <Text accessibilityRole="alert" style={{ color: palette.destructive, fontSize: 12 }}>
          {t(
            "Hlasovú správu sa nepodarilo prehrať. Skús to znova.",
            "Hlasovou zprávu se nepodařilo přehrát. Zkus to znovu.",
            "Could not play voice message. Try again.",
          )}
        </Text>
      )}
    </View>
  );
}

export function ThreadVoiceWaveformPreview({ id, color }: { id: string; color: string }) {
  const bars = useMemo(() => seededWaveform(id), [id]);
  return <WaveformBars bars={bars} color={color} dimmed />;
}

function ribbonPath(bars: number[]): string {
  const count = Math.max(2, bars.length);
  const w = 100;
  const mid = 16;
  const upper: { x: number; y: number }[] = [];
  const lower: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i += 1) {
    const x = (i / (count - 1)) * w;
    const amp = 1.6 + Math.min(1, Math.max(0.08, bars[i] ?? 0.2)) * 12.4;
    upper.push({ x, y: mid - amp });
    lower.push({ x, y: mid + amp });
  }
  const smooth = (pts: { x: number; y: number }[]) => {
    let seg = "";
    for (let i = 1; i < pts.length; i += 1) {
      const prev = pts[i - 1]!;
      const curr = pts[i]!;
      const cx = (prev.x + curr.x) / 2;
      seg += ` Q ${prev.x.toFixed(2)} ${prev.y.toFixed(2)} ${cx.toFixed(2)} ${((prev.y + curr.y) / 2).toFixed(2)}`;
    }
    const last = pts[pts.length - 1]!;
    return `${seg} L ${last.x.toFixed(2)} ${last.y.toFixed(2)}`;
  };
  const revLower = [...lower].reverse();
  const start = upper[0]!;
  const turn = revLower[0]!;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)}${smooth(upper)} L ${turn.x.toFixed(2)} ${turn.y.toFixed(2)}${smooth(revLower)} Z`;
}

const WaveformBars = React.memo(function WaveformBars({
  bars,
  color,
  dimmed = false,
  width,
}: {
  bars: number[];
  color: string;
  dimmed?: boolean;
  width?: number;
}) {
  const path = useMemo(() => ribbonPath(bars), [bars]);
  return (
    <View
      pointerEvents="none"
      style={{ width: width ?? "100%", height: 32, justifyContent: "center" }}
    >
      <Svg
        width="100%"
        height={32}
        viewBox="0 0 100 32"
        preserveAspectRatio="none"
        accessible={false}
      >
        <Path d={path} fill={color} opacity={dimmed ? 0.32 : 1} />
      </Svg>
    </View>
  );
});
