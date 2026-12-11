import {
  getRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from "expo-audio";
import { useQuery } from "@tanstack/react-query";
import { Check, Pause, Play } from "lucide-react-native";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Platform, Pressable, Text, View } from "react-native";
import { kv } from "@/lib/storage";
import { signChatVoice } from "@/lib/supabase";
import { useAppTheme } from "@/lib/theme-context";

const WAVEFORM_BAR_COUNT = 28;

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
  onReload?: () => void;
};

export function ThreadHistoryVoice({
  userId,
  path,
  url,
  ...props
}: Omit<Props, "onReload"> & { userId: string; path?: string }) {
  const { palette } = useAppTheme();
  const signedUrl = useQuery({
    queryKey: ["thread-voice", userId, path],
    queryFn: () => signChatVoice(path!),
    enabled: Boolean(path),
    staleTime: 50 * 60_000,
    retry: false,
  });
  const source = signedUrl.data ?? url;
  if (source) {
    return <ThreadVoicePlayer {...props} url={source} onReload={path ? () => void signedUrl.refetch() : undefined} />;
  }
  return (
    <Pressable
      accessibilityRole={signedUrl.isError ? "button" : undefined}
      disabled={!signedUrl.isError || signedUrl.isFetching}
      onPress={() => void signedUrl.refetch()}
      style={{ minHeight: 66, justifyContent: "center" }}
    >
      <Text style={{ color: palette.mutedForeground, fontSize: 13 }}>
        {signedUrl.isError ? "Načítať hlasovku znova" : "Načítavam hlasovku…"}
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
  const [source, setSource] = useState(url);
  const player = useAudioPlayer(source, { updateInterval: 50 });
  const status = useAudioPlayerStatus(player);
  const [speed, setSpeed] = useState<1 | 1.25 | 1.5>(1);
  const [failed, setFailed] = useState(false);
  const [listened, setListened] = useState(
    () => kv.get(`antidote:voice-listened:${id}`) === "true",
  );
  const [scrub, setScrub] = useState<number | null>(null);
  const baseWaveform = useMemo(() => seededWaveform(id), [id]);
  const [sampledBars, setSampledBars] = useState<number[]>(baseWaveform);
  const [smoothTime, setSmoothTime] = useState(0);
  const syncRef = useRef({ time: 0, at: Date.now() });
  const width = useRef(0);
  const total = status.duration || duration;
  const currentTime = status.playing ? smoothTime : status.currentTime;
  const position = total > 0 ? Math.min(1, Math.max(0, currentTime / total)) : 0;
  const ratio = scrub ?? position;
  const hasSavedPeaks = Boolean(peaks?.length);
  const bars = hasSavedPeaks ? peaks! : sampledBars;

  useEffect(() => {
    if (status.error && source !== url) setSource(url);
  }, [source, status.error, url]);

  useEffect(() => {
    setSampledBars(baseWaveform);
  }, [baseWaveform]);

  useEffect(() => {
    syncRef.current = { time: status.currentTime, at: Date.now() };
    setSmoothTime(status.currentTime);
  }, [status.currentTime]);

  useEffect(() => {
    if (!status.playing || total <= 0) return;
    let frame = 0;
    const tick = () => {
      const elapsedSec = ((Date.now() - syncRef.current.at) / 1000) * speed;
      setSmoothTime(Math.min(total, syncRef.current.time + elapsedSec));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [speed, status.playing, total]);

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

  async function playAt(seconds?: number) {
    if (onActivate(id) === false) return;
    setFailed(false);
    try {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      if (seconds !== undefined) await player.seekTo(seconds);
      if (player.currentTime >= total - 0.05 && total > 0) {
        await player.seekTo(0);
      }
      if (speed !== 1) player.setPlaybackRate(speed);
      player.play();
    } catch {
      setFailed(true);
    }
  }

  function seek(next: number) {
    if (total <= 0) return;
    const seconds = next * Math.max(0, total - 0.1);
    if (preview) void player.seekTo(seconds).catch(() => setFailed(true));
    else void playAt(seconds);
  }

  const ratioAt = (x: number) => Math.min(1, Math.max(0, x / Math.max(1, width.current)));
  const pan = PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) =>
      total > 0 && Math.abs(gesture.dx) > 6 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderGrant: (event) => setScrub(ratioAt(event.nativeEvent.locationX)),
    onPanResponderMove: (event) => setScrub(ratioAt(event.nativeEvent.locationX)),
    onPanResponderRelease: (event) => {
      setScrub(null);
      seek(ratioAt(event.nativeEvent.locationX));
    },
    onPanResponderTerminate: () => setScrub(null),
  });

  const playing = status.playing;
  const progressColor = playing ? palette.accentInk : palette.accent;
  return (
    <View style={{ width: "100%", gap: 5 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playing ? `Pozastaviť · ${label}` : `Prehrať · ${label}`}
          onPress={() => {
            if (playing) player.pause();
            else {
              if (status.error) {
                if (onReload) {
                  onReload();
                  return;
                }
                player.replace(url);
              }
              void playAt();
            }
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
            accessibilityLabel={`Priebeh · ${label}`}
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
            onLayout={(event) => {
              width.current = event.nativeEvent.layout.width;
            }}
            onPress={(event) => seek(ratioAt(event.nativeEvent.locationX))}
            style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 2 }}
          >
            {bars.map((bar, index) => {
              const barPos = (index + 0.5) / bars.length;
              const filled = barPos <= ratio;
              const activeBar = playing && Math.abs(barPos - ratio) <= 0.5 / bars.length;
              return (
                <View
                  key={index}
                  pointerEvents="none"
                  style={{
                    flex: 1,
                    height: 6 + bar * 22 + (activeBar ? 3 : 0),
                    borderRadius: 6,
                    backgroundColor: filled ? progressColor : palette.mutedForeground,
                    opacity: filled ? 1 : 0.32,
                  }}
                />
              );
            })}
            {ratio > 0 && (
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: `${Math.min(99, ratio * 100)}%`,
                  height: 31,
                  width: 2,
                  borderRadius: 1,
                  backgroundColor: progressColor,
                }}
              />
            )}
          </Pressable>
        </View>
        {!preview && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Rýchlosť prehrávania · ${speed}×`}
            onPress={() => {
              const next: 1 | 1.25 | 1.5 = speed === 1 ? 1.25 : speed === 1.25 ? 1.5 : 1;
              player.setPlaybackRate(next);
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
            <Text style={{ color: palette.foreground, fontSize: 12, fontWeight: "700" }}>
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
            <Check size={11} color={palette.accentInk} /> vypočuté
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
          Hlasovú správu sa nepodarilo prehrať. Skús to znova.
        </Text>
      )}
    </View>
  );
}
