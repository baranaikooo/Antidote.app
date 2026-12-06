import { Disc3, ExternalLink, Pause, Play, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { VoiceIntroPlayer } from "@/components/VoiceIntroPlayer";
import { DisclosureSummary } from "@/components/ui/disclosure-summary";
import { useHaptic } from "@/hooks/use-haptics";
import type { FavoriteSong } from "@/lib/favorite-song";
import type { MatchCompatibility } from "@/lib/match-compatibility";
import { profilePromptQuestion } from "@/lib/profile-customization";

export function ProfileCardDetails({
  answer,
  prompt,
  compatibility,
  favoriteSong,
  voiceIntroUrl,
  voiceIntroDuration,
  voiceIntroLoading = false,
  opener,
}: {
  answer?: string | null;
  prompt?: string | null;
  compatibility?: MatchCompatibility | null;
  favoriteSong?: FavoriteSong | null;
  voiceIntroUrl?: string | null;
  voiceIntroDuration?: number | null;
  voiceIntroLoading?: boolean;
  opener?: ReactNode;
}) {
  const haptic = useHaptic();
  const [expanded, setExpanded] = useState(false);
  const [songPlaying, setSongPlaying] = useState(false);
  const songAudioRef = useRef<HTMLAudioElement | null>(null);
  const pauseVoiceRef = useRef<(() => void) | null>(null);

  const reflection = answer?.trim();
  const excerpt = reflection && Array.from(reflection).slice(0, 112).join("");
  const canExpand = Boolean(reflection && excerpt !== reflection);
  const question = profilePromptQuestion(prompt);

  useEffect(() => {
    setSongPlaying(false);
    const el = songAudioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
  }, [favoriteSong?.previewUrl]);

  useEffect(() => {
    const audioEl = songAudioRef.current;
    return () => {
      audioEl?.pause();
    };
  }, []);

  async function toggleSongPreview() {
    const el = songAudioRef.current;
    if (!el || !favoriteSong?.previewUrl) return;
    haptic("tap");
    if (songPlaying) {
      el.pause();
      return;
    }
    pauseVoiceRef.current?.();
    try {
      await el.play();
    } catch {
      setSongPlaying(false);
    }
  }

  const reflectionBlock = reflection ? (
    <div className="match-card-reflection">
      {question && <p className="mb-1.5 text-sm font-medium text-muted-foreground">{question}</p>}
      <blockquote className="[overflow-wrap:anywhere]">
        „{expanded || !canExpand ? reflection : `${excerpt}…`}“
      </blockquote>
      {canExpand && (
        <button
          type="button"
          className="match-card-more"
          aria-expanded={expanded}
          onClick={() => {
            haptic("tap");
            setExpanded((open) => !open);
          }}
        >
          {expanded ? "Zobraziť menej" : "Čítať ďalej"}
        </button>
      )}
    </div>
  ) : null;

  const secondaryDetails = (
    <>
      {compatibility && (
        <section className="match-card-compat" aria-label="Spoločná kompatibilita">
          <div className="flex flex-wrap items-center gap-1.5">
            {compatibility.overlapPct !== null && (
              <span className="match-card-compat-badge">
                <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
                Zhoda hodnôt {compatibility.overlapPct} %
              </span>
            )}
            {compatibility.sharedPriorities.map((label) => (
              <span key={`shared-${label}`} className="match-card-compat-chip" data-shared="true">
                Obaja: {label}
              </span>
            ))}
            {compatibility.candidateTopHighlights.map((label) => (
              <span key={`cand-${label}`} className="match-card-compat-chip">
                {label}
              </span>
            ))}
            {compatibility.sameTrack ? (
              <span className="match-card-compat-chip" data-shared="true">
                Rovnaká hymna
              </span>
            ) : (
              compatibility.sameArtist &&
              compatibility.sharedArtistName && (
                <span className="match-card-compat-chip" data-shared="true">
                  Obaja počúvate: {compatibility.sharedArtistName}
                </span>
              )
            )}
          </div>
        </section>
      )}

      {favoriteSong && (
        <section className="match-card-song" aria-label="Obľúbená skladba">
          {favoriteSong.previewUrl && (
            <audio
              ref={songAudioRef}
              src={favoriteSong.previewUrl}
              preload="none"
              onPlay={() => setSongPlaying(true)}
              onPause={() => setSongPlaying(false)}
              onEnded={() => setSongPlaying(false)}
              onError={() => setSongPlaying(false)}
            />
          )}
          <div className="match-card-song-cover">
            {favoriteSong.artworkUrl ? (
              <img
                src={favoriteSong.artworkUrl}
                alt={`${favoriteSong.title} – ${favoriteSong.artist}`}
                className="size-full object-cover"
              />
            ) : (
              <Disc3 className="size-5 text-muted-foreground" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-sm font-bold text-foreground">
              {favoriteSong.title}
            </p>
            <p className="truncate text-xs text-muted-foreground">{favoriteSong.artist}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {favoriteSong.previewUrl && (
              <button
                type="button"
                onClick={() => void toggleSongPreview()}
                aria-label={
                  songPlaying
                    ? `Pozastaviť ukážku ${favoriteSong.title}`
                    : `Prehrať ukážku ${favoriteSong.title}`
                }
                aria-pressed={songPlaying}
                className="profile-bento-play-btn"
                data-playing={songPlaying}
              >
                {songPlaying ? (
                  <Pause className="size-4" aria-hidden="true" />
                ) : (
                  <Play className="size-4" aria-hidden="true" />
                )}
              </button>
            )}
            <a
              href={favoriteSong.spotifyUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Otvoriť ${favoriteSong.title} v Spotify`}
              className="profile-bento-open-spotify"
            >
              <ExternalLink className="size-4" aria-hidden="true" />
            </a>
          </div>
        </section>
      )}
    </>
  );

  return (
    <>
      {(voiceIntroUrl || voiceIntroLoading) && (
        <VoiceIntroPlayer
          url={voiceIntroUrl}
          duration={voiceIntroDuration}
          loading={voiceIntroLoading}
          compact
          onBeforePlay={() => songAudioRef.current?.pause()}
          registerPause={(fn) => {
            pauseVoiceRef.current = fn;
          }}
        />
      )}
      {reflectionBlock}
      {opener}
      {opener
        ? (compatibility || favoriteSong) && (
            <details
              className="match-card-detail"
              onToggle={(event) => {
                if (!event.currentTarget.open) songAudioRef.current?.pause();
              }}
            >
              <DisclosureSummary>Viac o profile</DisclosureSummary>
              <div className="grid gap-3">{secondaryDetails}</div>
            </details>
          )
        : secondaryDetails}
    </>
  );
}
