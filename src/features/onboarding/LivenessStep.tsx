import { useCallback, useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";

import { useHaptic } from "@/hooks/use-haptics";
import {
  attachStreamToVideo,
  createMediaRecorder,
  openCamera,
  pickVideoMime,
  stopStream,
} from "@/lib/media";

const TFJS_URL = "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.20.0/dist/tf.min.js";
const TFJS_SRI = "sha384-xc4sZTUOM2obsQR75Be0zGbt7Gb6mOVFJN4yBm30Xn0YQLDWIY+yrtFmLmIank6w";
const BLAZEFACE_URL =
  "https://cdn.jsdelivr.net/npm/@tensorflow-models/blazeface@0.0.7/dist/blazeface.min.js";
const BLAZEFACE_SRI = "sha384-pmFVRqTsqHmtuLJVyzlEVoLnr2CAevVBYX7slpnjib4g66wM8zJV8i/0EL6U2PIk";

const loadedScripts = new Map<string, Promise<void>>();

function loadScript(src: string, integrity: string): Promise<void> {
  const existingPromise = loadedScripts.get(src);
  if (existingPromise) return existingPromise;

  const promise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.integrity = integrity;
    script.crossOrigin = "anonymous";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = (err) => {
      loadedScripts.delete(src);
      script.remove();
      reject(err);
    };
    document.head.appendChild(script);
  });

  loadedScripts.set(src, promise);
  return promise;
}

type FaceModel = {
  estimateFaces(
    video: HTMLVideoElement,
    returnTensors: false,
  ): Promise<{ landmarks: [number, number][] }[]>;
};

export type LivenessCapture = {
  videoUrl: string;
  blob: Blob;
  challengeSteps: string[];
  durationMs: number;
};

export function LivenessStep({
  busy = false,
  onDone,
}: {
  busy?: boolean;
  onDone: (capture: LivenessCapture) => void;
}) {
  const haptic = useHaptic();
  const videoRef = useRef<HTMLVideoElement>(null);
  const previewRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const stableFramesRef = useRef(0);
  const challengeStepRef = useRef<"center" | "turn_right" | "turn_left" | "done" | "idle">("idle");
  const completedStepsRef = useRef<string[]>([]);
  const scanStartedAtRef = useRef(0);
  const mountedRef = useRef(true);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [phase, setPhase] = useState<
    "idle" | "countdown" | "recording" | "verifying" | "ready" | "error"
  >("idle");
  const [countdown, setCountdown] = useState(3);
  const [recordedCapture, setRecordedCapture] = useState<LivenessCapture | null>(null);
  const [errMsg, setErrMsg] = useState("");
  const [faceModel, setFaceModel] = useState<FaceModel | null>(null);
  const [modelLoading, setModelLoading] = useState(true);
  const [modelLoadFailed, setModelLoadFailed] = useState(false);
  const [modelAttempt, setModelAttempt] = useState(0);
  const [challengeStep, setChallengeStep] = useState<
    "center" | "turn_right" | "turn_left" | "done" | "idle"
  >("idle");

  const updateChallengeStep = useCallback(
    (val: "center" | "turn_right" | "turn_left" | "done" | "idle") => {
      challengeStepRef.current = val;
      setChallengeStep(val);
    },
    [],
  );

  useEffect(() => {
    let active = true;
    setModelLoading(true);
    setModelLoadFailed(false);

    async function initModel() {
      try {
        await loadScript(TFJS_URL, TFJS_SRI);
        await loadScript(BLAZEFACE_URL, BLAZEFACE_SRI);

        const blazeFace = (window as Window & { blazeface?: { load(): Promise<FaceModel> } })
          .blazeface;
        if (!blazeFace) throw new Error("BlazeFace SDK was not loaded.");
        const model = await blazeFace.load();
        if (active) {
          setFaceModel(model);
          setModelLoading(false);
          setModelLoadFailed(false);
          console.info("[liveness] BlazeFace neural network initialized.");
        }
      } catch (err) {
        console.error("[liveness] Failed to load BlazeFace from CDN:", err);
        if (active) {
          setFaceModel(null);
          setModelLoading(false);
          setModelLoadFailed(true);
          setErrMsg("Overovací model sa nepodarilo načítať. Skontroluj pripojenie a skús znova.");
        }
      }
    }
    void initModel();
    return () => {
      active = false;
    };
  }, [modelAttempt]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (streamRef.current) {
        stopStream(streamRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const url = recordedCapture?.videoUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [recordedCapture?.videoUrl]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !stream || phase === "ready") return;
    attachStreamToVideo(el, stream);
  }, [stream, phase]);

  useEffect(() => {
    if (phase !== "ready" || !recordedCapture?.videoUrl) return;
    const el = previewRef.current;
    if (!el) return;
    el.load();
    el.play().catch(() => {
      /* autoplay policy */
    });
  }, [phase, recordedCapture?.videoUrl]);

  async function runScan() {
    if (!faceModel) {
      setModelAttempt((attempt) => attempt + 1);
      return;
    }
    haptic("tap");
    setErrMsg("");
    setPhase("countdown");
    updateChallengeStep("center");
    completedStepsRef.current = [];
    stableFramesRef.current = 0;

    try {
      const s = await openCamera({
        video: { facingMode: "user" },
        audio: false,
      });
      if (!mountedRef.current) {
        stopStream(s);
        return;
      }
      streamRef.current = s;
      setStream(s);
      await new Promise((r) => setTimeout(r, 150));

      for (let n = 3; n >= 1; n--) {
        if (!mountedRef.current) {
          stopStream(s);
          return;
        }
        setCountdown(n);
        await new Promise((r) => setTimeout(r, 800));
        if (!mountedRef.current) {
          stopStream(s);
          return;
        }
        haptic("tap");
      }

      setPhase("recording");
      scanStartedAtRef.current = performance.now();

      const preferred = pickVideoMime();
      const mediaRecorder = createMediaRecorder(s, preferred, "video");
      const chunks: Blob[] = [];
      let scanning = true;
      let frameId = 0;
      let clearScanTimeout = () => {};

      mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };
      mediaRecorder.onerror = () => {
        if (!mountedRef.current || !scanning) return;
        scanning = false;
        cancelAnimationFrame(frameId);
        clearScanTimeout();
        if (streamRef.current) stopStream(streamRef.current);
        streamRef.current = null;
        setStream(null);
        setErrMsg("Nahrávanie videa sa prerušilo. Skús to znova.");
        setPhase("error");
        updateChallengeStep("idle");
      };
      mediaRecorderRef.current = mediaRecorder;
      mediaRecorder.start(250);

      const checkFrame = async () => {
        if (!scanning) return;

        if (videoRef.current && videoRef.current.readyState >= 2) {
          try {
            const predictions = await faceModel.estimateFaces(videoRef.current, false);
            if (!scanning) return;
            if (predictions.length === 1) {
              const landmarks = predictions[0].landmarks;
              const rightEar = landmarks[4];
              const leftEar = landmarks[5];
              const nose = landmarks[2];

              if (rightEar && leftEar && nose) {
                const noseToRight = Math.abs(nose[0] - rightEar[0]);
                const noseToLeft = Math.abs(nose[0] - leftEar[0]);
                const ratio = noseToRight / (noseToLeft + 1e-5);

                const step = challengeStepRef.current;
                if (step === "center") {
                  if (ratio > 0.65 && ratio < 1.55) {
                    stableFramesRef.current++;
                    if (stableFramesRef.current >= 8) {
                      haptic("tap");
                      stableFramesRef.current = 0;
                      completedStepsRef.current.push("center");
                      updateChallengeStep("turn_right");
                    }
                  } else {
                    stableFramesRef.current = Math.max(0, stableFramesRef.current - 1);
                  }
                } else if (step === "turn_right") {
                  if (ratio < 0.45) {
                    stableFramesRef.current++;
                    if (stableFramesRef.current >= 4) {
                      haptic("tap");
                      stableFramesRef.current = 0;
                      completedStepsRef.current.push("turn_right");
                      updateChallengeStep("turn_left");
                    }
                  }
                } else if (step === "turn_left") {
                  if (ratio > 2.2) {
                    stableFramesRef.current++;
                    if (stableFramesRef.current >= 4) {
                      haptic("success");
                      stableFramesRef.current = 0;
                      completedStepsRef.current.push("turn_left");
                      updateChallengeStep("done");
                      scanning = false;
                      finishRecording();
                    }
                  }
                }
              }
            }
          } catch (err) {
            console.warn("[liveness] frame analysis skipped:", err);
          }
        }

        if (scanning) {
          frameId = requestAnimationFrame(checkFrame);
        }
      };

      frameId = requestAnimationFrame(checkFrame);

      const timeoutId = setTimeout(() => {
        if (scanning) {
          scanning = false;
          cancelAnimationFrame(frameId);
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
            mediaRecorderRef.current.stop();
          }
          if (streamRef.current) stopStream(streamRef.current);
          streamRef.current = null;
          setStream(null);
          setErrMsg("Časový limit vypršal. Skús znova a pomaly otoč hlavu podľa pokynov.");
          setPhase("error");
          updateChallengeStep("idle");
        }
      }, 25000);
      clearScanTimeout = () => clearTimeout(timeoutId);

      function finishRecording() {
        clearScanTimeout();
        cancelAnimationFrame(frameId);
        const durationMs = Math.max(1000, Math.round(performance.now() - scanStartedAtRef.current));

        setPhase("verifying");
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
          mediaRecorderRef.current.onstop = () => {
            const mimeType = mediaRecorderRef.current?.mimeType || "video/webm";
            const blob = chunks.length
              ? new Blob(chunks, { type: mimeType })
              : new Blob([], { type: mimeType });

            if (blob.size > 1024) {
              const videoUrl = URL.createObjectURL(blob);
              setRecordedCapture({
                videoUrl,
                blob,
                challengeSteps: [...completedStepsRef.current],
                durationMs,
              });
              setPhase("ready");
            } else {
              setErrMsg("Chyba: Záznam videa je prázdny. Skús znovu.");
              setPhase("error");
            }

            if (streamRef.current) stopStream(streamRef.current);
            streamRef.current = null;
            setStream(null);
          };
          mediaRecorderRef.current.stop();
        } else {
          if (streamRef.current) stopStream(streamRef.current);
          streamRef.current = null;
          setStream(null);
          setPhase("error");
        }
      }
    } catch {
      if (streamRef.current) stopStream(streamRef.current);
      setErrMsg("Nahrávanie sa nepodarilo. Skús znova.");
      setPhase("error");
    }
  }

  function retake() {
    if (recordedCapture?.videoUrl) URL.revokeObjectURL(recordedCapture.videoUrl);
    setRecordedCapture(null);
    setErrMsg("");
    setPhase("idle");
    updateChallengeStep("idle");
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    stopStream(streamRef.current);
    streamRef.current = null;
    setStream(null);
  }

  return (
    <div className="onboarding-panel mx-auto flex w-full max-w-md flex-col items-center text-center animate-fade-up">
      <h2 className="font-display text-2xl font-bold tracking-tight text-foreground mb-2">
        Najprv krátke overenie
      </h2>
      <p className="text-sm text-foreground/75 leading-relaxed mb-4">
        Kameru použijeme na krátke overenie, že si skutočná osoba. Profilové video pridáš samostatne
        v ďalšom kroku.
      </p>

      <div className="relative my-4 grid place-items-center">
        <div className="relative w-44 max-w-full aspect-[3/4] overflow-hidden rounded-2xl border border-foreground/15 bg-background">
          {phase !== "ready" && stream && (
            <div className="relative w-full h-full">
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
                style={{ transform: "scaleX(-1)" }}
              />
              <div className="absolute inset-0 flex flex-col justify-center items-center pointer-events-none">
                <svg className="w-[85%] h-[80%] text-white/45" viewBox="0 0 100 100">
                  <ellipse
                    cx="50"
                    cy="50"
                    rx="38"
                    ry="45"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeDasharray="4 3"
                    className={`transition-colors duration-300 ${
                      challengeStep === "center" ? "text-emerald-400" : "text-white/45"
                    }`}
                  />
                </svg>
              </div>

              <div className="absolute inset-x-1.5 bottom-1.5 rounded-xl border border-white/15 bg-black/75 px-2.5 py-1.5 text-center text-xs leading-tight backdrop-blur-sm">
                <div className="mb-1 font-semibold text-white">Pohyb hlavy</div>
                <div className="flex flex-col gap-0.5 text-left text-white">
                  <div
                    className={
                      challengeStep === "center"
                        ? "font-semibold text-emerald-300"
                        : "text-white/75"
                    }
                  >
                    {challengeStep === "center" ? "● " : "○ "}1. Pozri do kamery
                  </div>
                  <div
                    className={
                      challengeStep === "turn_right"
                        ? "font-semibold text-emerald-300"
                        : "text-white/75"
                    }
                  >
                    {challengeStep === "turn_right" ? "● " : "○ "}2. Otoč hlavu doprava
                  </div>
                  <div
                    className={
                      challengeStep === "turn_left"
                        ? "font-semibold text-emerald-300"
                        : "text-white/75"
                    }
                  >
                    {challengeStep === "turn_left" ? "● " : "○ "}3. Otoč hlavu doľava
                  </div>
                </div>
              </div>
            </div>
          )}
          {phase !== "ready" && !stream && (
            <div className="absolute inset-0 grid place-items-center bg-muted text-muted-foreground">
              {modelLoading ? (
                <div className="flex flex-col items-center gap-3 px-3">
                  <div className="size-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
                  <span className="text-xs font-medium text-muted-foreground">
                    Pripravujem overenie…
                  </span>
                </div>
              ) : (
                <Camera className="size-12 text-muted-foreground" aria-hidden="true" />
              )}
            </div>
          )}
          {phase === "ready" && recordedCapture?.videoUrl && (
            <video
              ref={previewRef}
              src={recordedCapture.videoUrl}
              autoPlay
              loop
              muted
              playsInline
              className="w-full h-full object-contain bg-black"
              style={{ transform: "scaleX(-1)" }}
            />
          )}
          {phase === "countdown" && (
            <div className="absolute inset-0 grid place-items-center bg-background/50 backdrop-blur-sm">
              <span className="font-display text-4xl font-bold text-foreground tabular-nums">
                {countdown}
              </span>
            </div>
          )}
          {phase === "recording" && challengeStep === "done" && (
            <div className="absolute inset-x-0 top-2.5 mx-auto flex w-fit items-center gap-1.5 rounded-full bg-destructive px-2.5 py-1 text-xs font-semibold text-white">
              <span className="size-1.5 animate-pulse rounded-full bg-white" />
              Nahráva sa
            </div>
          )}
          {phase === "verifying" && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center bg-background/55 backdrop-blur-sm">
              <span className="rounded-full bg-card px-3 py-1 text-xs font-semibold text-foreground">
                Overujem…
              </span>
            </div>
          )}
        </div>
      </div>

      <p role="status" className="mb-3 text-base text-muted-foreground">
        {phase === "countdown" && "Priprav sa"}
        {phase === "recording" &&
          (challengeStep === "done" ? "Nahrávam video…" : "Postupuj podľa pokynov pri kamere.")}
        {phase === "verifying" && "Overujem video…"}
        {phase === "ready" && "Video je pripravené"}
        {phase === "error" && "Overenie sa nepodarilo"}
      </p>

      {(phase === "error" || modelLoadFailed) && errMsg && (
        <p role="alert" className="text-sm text-destructive mb-4 leading-relaxed">
          {errMsg}
        </p>
      )}

      <div className="w-full space-y-2">
        {(phase === "idle" || phase === "error") && (
          <button
            type="button"
            disabled={modelLoading}
            onClick={() => {
              if (modelLoadFailed) {
                setErrMsg("");
                setModelAttempt((attempt) => attempt + 1);
                return;
              }
              if (phase === "error") retake();
              void runScan();
            }}
            className="priority-primary cursor-pointer"
          >
            <Camera className="size-4" aria-hidden="true" />
            {modelLoading
              ? "Pripravujem overenie…"
              : modelLoadFailed || phase === "error"
                ? "Skúsiť znova"
                : "Otvoriť kameru"}
          </button>
        )}
        {phase === "ready" && recordedCapture && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => onDone(recordedCapture)}
              className="priority-primary cursor-pointer"
            >
              {busy ? "Overujem…" : "Pokračovať"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={retake}
              className="personal-action w-full rounded-xl cursor-pointer"
            >
              Nahrať znova
            </button>
          </>
        )}
      </div>
    </div>
  );
}
