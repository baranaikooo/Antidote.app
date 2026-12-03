import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, Reply } from "lucide-react";
import { DisclosureSummary } from "@/components/ui/disclosure-summary";
import {
  respondToSharedQuestion,
  signQuestionVoice,
  withdrawQuestionVoice,
  type SharedQuestion,
} from "@/lib/shared-question";
import { buildDeterministicWaveform, decodeAudioWaveform } from "@/lib/voice-waveform";
import { VoiceWaveformScrubber } from "./VoiceWaveformScrubber";

export function SharedVoiceQuestion({
  matchId,
  name,
  question,
  onChange,
}: {
  matchId: string;
  name: string;
  question: SharedQuestion;
  onChange: (question: SharedQuestion) => void;
}) {
  const [withdrawing, setWithdrawing] = useState(false);
  const [error, setError] = useState(false);
  const own = question.own_voice_path;
  const partner = question.partner_voice_path;

  async function withdraw() {
    if (!own || withdrawing) return;
    setWithdrawing(true);
    setError(false);
    try {
      onChange(await withdrawQuestionVoice(matchId, own));
    } catch {
      setError(true);
    } finally {
      setWithdrawing(false);
    }
  }

  if (!own) {
    return (
      <section className="shared-voice-start" aria-label="Spoločná otázka">
        <h2>{question.question}</h2>
      </section>
    );
  }

  return (
    <section className="grid gap-2" aria-label="Spoločná otázka">
      {partner ? (
        <dl>
          <QuestionVoicePlayer key={partner} label={name} path={partner} primary />
        </dl>
      ) : (
        <div className="shared-voice-start">
          <h2>Čakáš na odpoveď</h2>
          <p role="status" className="mt-2 text-muted-foreground">
            Tvoja nahrávka je uložená.
          </p>
        </div>
      )}
      <details key={partner ? "revealed" : "waiting"}>
        <DisclosureSummary>{partner ? "Spoločná otázka" : "Tvoja nahrávka"}</DisclosureSummary>
        {partner && (
          <p className="mb-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{question.question}</p>
        )}
        <dl>
          <QuestionVoicePlayer key={own} label="Tvoja odpoveď" path={own} />
        </dl>
        {!partner && (
          <button
            type="button"
            className="personal-action mt-2"
            disabled={withdrawing}
            onClick={() => void withdraw()}
          >
            Vziať odpoveď späť
          </button>
        )}
      </details>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          Odpoveď sa nepodarilo stiahnuť. Skús to znova.
        </p>
      )}
    </section>
  );
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const safe = Math.round(seconds);
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

function QuestionVoicePlayer({
  label,
  path,
  primary = false,
}: {
  label: string;
  path: string;
  primary?: boolean;
}) {
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [decodedPeaks, setDecodedPeaks] = useState<number[] | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let active = true;
    setPlaying(false);
    setDuration(0);
    setCurrentTime(0);
    setDecodedPeaks(null);
    signQuestionVoice(path)
      .then((signedUrl) => {
        if (active) setUrl(signedUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [path, attempt]);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    void decodeAudioWaveform(url, 22, controller.signal).then((result) => {
      if (controller.signal.aborted || !result) return;
      setDecodedPeaks(result.peaks);
      if (result.duration > 0) {
        setDuration((current) => (current > 0 ? current : result.duration));
      }
    });
    return () => controller.abort();
  }, [url]);

  function togglePlayback() {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      if (audio.ended) audio.currentTime = 0;
      void audio
        .play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false));
    }
  }

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const fallbackPeaks = useMemo(() => buildDeterministicWaveform(path, 22), [path]);
  const peaks = decodedPeaks ?? fallbackPeaks;

  function handleSeek(ratio: number) {
    const audio = audioRef.current;
    const total =
      audio && audio.duration && Number.isFinite(audio.duration) ? audio.duration : duration;
    if (audio && total > 0) {
      audio.currentTime = ratio * total;
      setCurrentTime(audio.currentTime);
    }
    if (!playing) togglePlayback();
  }

  return (
    <div className="min-w-0 rounded-xl bg-muted px-3.5 py-3">
      <dt className="break-words text-sm font-semibold">{label}</dt>
      <dd className="mt-1.5">
        {failed ? (
          <button
            type="button"
            className="personal-action"
            onClick={() => {
              setFailed(false);
              setUrl(undefined);
              setAttempt((previous) => previous + 1);
            }}
          >
            Načítať nahrávku znova
          </button>
        ) : url ? (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={togglePlayback}
              aria-label={
                primary
                  ? playing
                    ? "Pozastaviť odpoveď"
                    : "Vypočuť odpoveď"
                  : playing
                    ? `Pozastaviť odpoveď: ${label}`
                    : `Prehrať odpoveď: ${label}`
              }
              className={`grid size-11 shrink-0 place-items-center rounded-full transition-transform active:scale-95 cursor-pointer ${
                playing ? "bg-coral text-coral-foreground" : "bg-accent text-accent-foreground"
              }`}
            >
              {playing ? (
                <Pause className="size-4" aria-hidden="true" />
              ) : (
                <Play className="size-4 translate-x-[1px]" aria-hidden="true" />
              )}
            </button>
            <VoiceWaveformScrubber
              peaks={peaks}
              progress={progress}
              tone={playing ? "coral" : "accent"}
              label={`Priebeh odpovede: ${label}`}
              onSeek={handleSeek}
            />
            <span className="shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">
              {playing || currentTime > 0 ? formatDuration(currentTime) : formatDuration(duration)}
            </span>
            <audio
              ref={audioRef}
              aria-label={label}
              preload="metadata"
              playsInline
              src={url}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onLoadedMetadata={(event) => {
                const dur = event.currentTarget.duration;
                if (Number.isFinite(dur) && dur > 0) setDuration(dur);
              }}
              onDurationChange={(event) => {
                const dur = event.currentTarget.duration;
                if (Number.isFinite(dur) && dur > 0) setDuration(dur);
              }}
              onTimeUpdate={(event) => {
                setCurrentTime(event.currentTarget.currentTime);
              }}
              onEnded={() => {
                setPlaying(false);
                setCurrentTime(0);
              }}
              onError={() => {
                setPlaying(false);
                setFailed(true);
              }}
            />
          </div>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            Načítavam nahrávku…
          </p>
        )}
      </dd>
    </div>
  );
}

export function SharedConversationQuestion({
  matchId,
  name,
  question,
  selected,
  sending,
  onChange,
  onReply,
}: {
  matchId: string;
  name: string;
  question: SharedQuestion;
  selected: boolean;
  sending: boolean;
  onChange: (question: SharedQuestion) => void;
  onReply: (answer: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [answer, setAnswer] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const answerField = useRef<HTMLTextAreaElement>(null);
  const lock = useRef(false);

  useEffect(() => {
    if (editing) answerField.current?.focus();
  }, [editing]);

  async function respond(value: string | null) {
    if (lock.current) return;
    lock.current = true;
    setSaving(true);
    setError(false);
    try {
      const updated = await respondToSharedQuestion(matchId, value);
      setAnswer("");
      setEditing(false);
      onChange(updated);
    } catch {
      setError(true);
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  if (question.skipped) return null;
  const partnerAnswer = question.partner_answer;
  const showEditor = question.required || editing;
  return (
    <section className="conversation-intro" aria-labelledby="shared-question-heading">
      <h2 id="shared-question-heading" className="font-semibold">
        Spoločná otázka
      </h2>
      <p className="mt-2 font-medium">{question.question}</p>
      {question.own_answer ? (
        <>
          <dl className={partnerAnswer ? "mt-3 grid grid-cols-2 gap-2" : "mt-3"}>
            <div className="min-w-0 rounded-2xl bg-muted p-3">
              <dt className="text-sm font-semibold">Ty</dt>
              <dd className="mt-1 whitespace-pre-wrap break-words text-sm">
                {question.own_answer}
              </dd>
            </div>
            {partnerAnswer && (
              <div className="min-w-0 rounded-2xl bg-muted p-3">
                <dt className="break-words text-sm font-semibold">{name}</dt>
                <dd className="mt-1 whitespace-pre-wrap break-words text-sm">{partnerAnswer}</dd>
              </div>
            )}
          </dl>
          {partnerAnswer && !question.required && (
            <button
              type="button"
              className="personal-action conversation-follow-up"
              aria-pressed={selected}
              disabled={sending}
              onClick={() => onReply(partnerAnswer)}
            >
              <Reply className="size-4" aria-hidden="true" />
              Nadviazať na odpoveď
            </button>
          )}
          {!partnerAnswer && (
            <p role="status" className="mt-3 text-sm text-muted-foreground">
              {question.required
                ? "Odpoveď je uložená. Chat sa otvorí, keď odpovie aj druhý človek."
                : "Odpoveď je uložená. Obaja ich uvidíte, keď odpovie aj druhý človek."}
            </p>
          )}
        </>
      ) : (
        <p id="shared-question-privacy" className="mt-2 text-sm text-muted-foreground">
          {question.required
            ? "Keď odpoviete obaja, uvidíte svoje odpovede a otvorí sa chat."
            : "Odpovede sa zobrazia, keď odpoviete obaja."}
        </p>
      )}
      {!partnerAnswer && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (showEditor && answer.trim()) void respond(answer.trim());
          }}
        >
          {showEditor && !question.own_answer && (
            <label className="mt-3 grid gap-1 text-sm font-semibold">
              Tvoja odpoveď
              <textarea
                ref={answerField}
                className="conversation-input w-full font-normal"
                value={answer}
                rows={2}
                maxLength={400}
                aria-describedby="shared-question-privacy"
                disabled={saving}
                onChange={(event) => setAnswer(event.target.value)}
              />
            </label>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {!question.own_answer &&
              (showEditor ? (
                <button
                  type="submit"
                  className="personal-action"
                  disabled={saving || !answer.trim()}
                >
                  Odoslať odpoveď
                </button>
              ) : (
                <button
                  type="button"
                  className="personal-action"
                  disabled={saving}
                  onClick={() => setEditing(true)}
                >
                  Odpovedať
                </button>
              ))}
            {(!question.required || question.own_answer) && (
              <button
                type="button"
                className="personal-action"
                disabled={saving}
                onClick={() => void respond(null)}
              >
                {question.own_answer ? "Stiahnuť odpoveď" : "Preskočiť"}
              </button>
            )}
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          Zmenu sa nepodarilo uložiť. Skús to znova.
        </p>
      )}
    </section>
  );
}
