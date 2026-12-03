import { Loader2, Mic, RotateCcw, Square, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { VoiceIntroPlayer } from "@/components/VoiceIntroPlayer";
import { createMediaRecorder, pickAudioMime, stopStream } from "@/lib/media";

const MAX_INTRO_SECONDS = 10;

export function VoiceIntroDrawer({
  open,
  onOpenChange,
  hasExisting,
  onSave,
  onRemove,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hasExisting: boolean;
  onSave: (blob: Blob, duration: number) => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const [recording, setRecording] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [liveLevel, setLiveLevel] = useState(0);
  const [draft, setDraft] = useState<{ blob: Blob; url: string; duration: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtRef = useRef(0);
  const cancelledRef = useRef(false);
  const draftUrlRef = useRef<string | null>(null);

  const stopMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setLiveLevel(0);
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  const cleanupCapture = useCallback(
    (cancelPending: boolean) => {
      cancelledRef.current = cancelPending;
      if (tickRef.current) {
        clearInterval(tickRef.current);
        tickRef.current = null;
      }
      stopMeter();
      const rec = mediaRecRef.current;
      if (rec && rec.state !== "inactive") {
        try {
          rec.stop();
        } catch {
          /* ignore */
        }
      }
      mediaRecRef.current = null;
      if (streamRef.current) {
        stopStream(streamRef.current);
        streamRef.current = null;
      }
      setRecording(false);
      setPreparing(false);
    },
    [stopMeter],
  );

  const clearDraft = useCallback(() => {
    if (draftUrlRef.current) {
      URL.revokeObjectURL(draftUrlRef.current);
      draftUrlRef.current = null;
    }
    setDraft(null);
  }, []);

  useEffect(() => {
    if (!open) {
      cleanupCapture(true);
      clearDraft();
      setElapsed(0);
      setError(null);
    }
    return () => {
      cleanupCapture(true);
      clearDraft();
    };
  }, [open, cleanupCapture, clearDraft]);

  async function startRecording() {
    if (recording || preparing || busy) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Toto zariadenie nepodporuje nahrávanie zvuku.");
      return;
    }

    setError(null);
    clearDraft();
    setElapsed(0);
    setPreparing(true);
    cancelledRef.current = false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (cancelledRef.current) {
        stopStream(stream);
        return;
      }
      streamRef.current = stream;

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          void ctx.resume().catch(() => {});
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const data = new Uint8Array(analyser.fftSize);
          const sample = () => {
            if (!audioCtxRef.current) return;
            analyser.getByteTimeDomainData(data);
            let peak = 0;
            for (let i = 0; i < data.length; i++) {
              const amp = Math.abs(data[i] - 128) / 128;
              if (amp > peak) peak = amp;
            }
            setLiveLevel(Math.min(1, peak * 2.2));
            rafRef.current = requestAnimationFrame(sample);
          };
          rafRef.current = requestAnimationFrame(sample);
        }
      } catch {
        /* meter optional */
      }

      const mime = pickAudioMime();
      const rec = createMediaRecorder(stream, mime);
      mediaRecRef.current = rec;
      const chunks: Blob[] = [];

      rec.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunks.push(event.data);
      };

      rec.onerror = () => {
        cancelledRef.current = true;
        setError("Nahrávanie sa prerušilo. Skús to znova.");
      };

      rec.onstop = () => {
        stopMeter();
        if (tickRef.current) {
          clearInterval(tickRef.current);
          tickRef.current = null;
        }
        if (streamRef.current) {
          stopStream(streamRef.current);
          streamRef.current = null;
        }
        mediaRecRef.current = null;
        setRecording(false);

        if (cancelledRef.current) return;

        const lengthSec = (performance.now() - startedAtRef.current) / 1000;
        if (lengthSec < 1) {
          setError("Nahrávka je príliš krátka (aspoň 1 sekundu).");
          return;
        }

        const blob = chunks.length
          ? new Blob(chunks, { type: rec.mimeType || mime || "audio/webm" })
          : null;
        if (!blob || blob.size === 0) {
          setError("V nahrávke nie je zvuk. Skús ju nahrať znova.");
          return;
        }

        const clamped = Math.max(1, Math.min(MAX_INTRO_SECONDS, Math.round(lengthSec)));
        const url = URL.createObjectURL(blob);
        draftUrlRef.current = url;
        setDraft({ blob, url, duration: clamped });
      };

      rec.start(100);
      startedAtRef.current = performance.now();
      setRecording(true);
      (stream.getAudioTracks?.() ?? stream.getTracks?.() ?? []).forEach((track) => {
        track.addEventListener?.(
          "ended",
          () => {
            if (mediaRecRef.current?.state === "recording") stopRecording();
          },
          { once: true },
        );
      });
      tickRef.current = setInterval(() => {
        const sec = (performance.now() - startedAtRef.current) / 1000;
        setElapsed(Math.min(MAX_INTRO_SECONDS, sec));
        if (sec >= MAX_INTRO_SECONDS) {
          stopRecording();
        }
      }, 150);
    } catch (err) {
      cleanupCapture(true);
      const name = (err as Error)?.name;
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setError("Prístup k mikrofónu bol zamietnutý. Povoľ mikrofón v nastaveniach.");
      } else {
        setError("Nepodarilo sa spustiť mikrofón.");
      }
    } finally {
      setPreparing(false);
    }
  }

  function stopRecording() {
    const rec = mediaRecRef.current;
    if (!rec || rec.state === "inactive") return;
    cancelledRef.current = false;
    try {
      rec.stop();
    } catch {
      cleanupCapture(true);
    }
  }

  async function handleSave() {
    if (!draft || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSave(draft.blob, draft.duration);
      onOpenChange(false);
    } catch {
      setError("Hlasovú vizitku sa nepodarilo uložiť. Skús to znova.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onRemove();
      onOpenChange(false);
    } catch {
      setError("Hlasovú vizitku sa nepodarilo odstrániť.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer open={open} dismissible={!busy && !recording} onOpenChange={onOpenChange}>
      <DrawerContent className="mx-auto max-w-md rounded-t-[1.75rem] border-border bg-card text-foreground">
        <DrawerHeader>
          <DrawerTitle className="font-display text-xl">Hlasová vizitka (do 10 s)</DrawerTitle>
          <DrawerDescription>
            Krátky pozdrav alebo myšlienka, ktorú si ostatní vypočujú priamo na tvojej karte v
            Spojeniach.
          </DrawerDescription>
        </DrawerHeader>

        <div className="space-y-4 px-4 pb-2">
          {error && (
            <p
              role="alert"
              className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          )}

          {draft ? (
            <div className="space-y-3">
              <VoiceIntroPlayer
                url={draft.url}
                duration={draft.duration}
                title="Tvoja nová vizitka"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void startRecording()}
                  className="personal-action flex-1 justify-center"
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                  Nahrať znova
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSave()}
                  className="match-card-action flex-1 justify-center"
                >
                  {busy ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      Ukladám…
                    </>
                  ) : (
                    "Uložiť vizitku"
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-muted/60 p-5 text-center">
              <div className="text-2xl font-bold tabular-nums text-foreground">
                0:{Math.round(elapsed).toString().padStart(2, "0")}{" "}
                <span className="text-sm font-normal text-muted-foreground">/ 0:10</span>
              </div>
              <div
                className="h-2 w-full overflow-hidden rounded-full bg-background"
                aria-hidden="true"
              >
                <div
                  className="h-full rounded-full bg-coral transition-[width] duration-150"
                  style={{
                    width: `${recording ? Math.max(8, (elapsed / MAX_INTRO_SECONDS) * 100) : 0}%`,
                    opacity: recording ? 0.5 + liveLevel * 0.5 : 0.4,
                  }}
                />
              </div>

              {recording ? (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="match-card-action justify-center"
                >
                  <Square className="size-4 fill-current" aria-hidden="true" />
                  Zastaviť nahrávanie
                </button>
              ) : (
                <button
                  type="button"
                  disabled={preparing || busy}
                  onClick={() => void startRecording()}
                  className="match-card-action justify-center"
                >
                  {preparing ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      Pripájam mikrofón…
                    </>
                  ) : (
                    <>
                      <Mic className="size-4" aria-hidden="true" />
                      Spustiť nahrávanie
                    </>
                  )}
                </button>
              )}
            </div>
          )}

          {hasExisting && !recording && !draft && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRemove()}
              className="settings-danger-row w-full justify-center"
            >
              <Trash2 className="size-4" aria-hidden="true" />
              <span>Odstrániť hlasovú vizitku</span>
            </button>
          )}
        </div>

        <DrawerFooter>
          <DrawerClose asChild>
            <button
              type="button"
              disabled={busy || recording}
              className="personal-action w-full justify-center"
            >
              Zavrieť
            </button>
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
