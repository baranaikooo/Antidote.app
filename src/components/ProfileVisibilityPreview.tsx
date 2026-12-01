import { DisclosureSummary } from "@/components/ui/disclosure-summary";
import { Skeleton } from "@/components/ui/skeleton";
import { useEffect, useState } from "react";
import { MatchCardIdentity } from "./MatchCardIdentity";
import { fetchSharedProfileVideos } from "@/lib/conversations";
import type { UserProfile } from "@/lib/resonance";

export function ProfileVisibilityPreview({
  user,
}: {
  user: Pick<UserProfile, "id" | "name" | "age" | "city" | "videoUrls">;
}) {
  const [showConsented, setShowConsented] = useState(false);

  return (
    <details className="personal-section settings-disclosure group">
      <DisclosureSummary className="personal-summary">
        <h2 className="personal-heading">Takto ťa uvidia ostatní</h2>
      </DisclosureSummary>
      <div className="grid gap-3 pt-3">
        <div className="personal-segments" role="group" aria-label="Viditeľnosť profilu">
          <button
            type="button"
            className="personal-segment"
            aria-pressed={!showConsented}
            onClick={() => setShowConsented(false)}
          >
            Karta v Spojeniach
          </button>
          <button
            type="button"
            className="personal-segment"
            aria-pressed={showConsented}
            onClick={() => setShowConsented(true)}
          >
            Po vzájomnom súhlase
          </button>
        </div>

        {showConsented ? (
          <section className="match-card" aria-label="Profilové videá v rozhovore">
            <p className="personal-status">
              Tvoje videá sa v rozhovore zobrazia, keď so zdieľaním súhlasíte obaja.
            </p>
            {user.id ? (
              <ConsentedVideos key={user.id} ownerId={user.id} savedVideos={user.videoUrls} />
            ) : (
              <p>Na profile zatiaľ nemáš žiadne videá.</p>
            )}
          </section>
        ) : (
          <article className="match-card" aria-label="Náhľad karty v Spojeniach">
            <MatchCardIdentity name={user.name} age={user.age} city={user.city} heading="h3" />
          </article>
        )}
      </div>
    </details>
  );
}

export function ConsentedVideos({
  ownerId,
  savedVideos,
}: {
  ownerId: string;
  savedVideos?: string[];
}) {
  const [result, setResult] = useState<{ savedVideos?: string[]; videos: string[] | "error" }>();

  useEffect(() => {
    let active = true;
    void fetchSharedProfileVideos(ownerId).then(
      (videos) => {
        if (active) setResult({ savedVideos, videos });
      },
      () => {
        if (active) setResult({ savedVideos, videos: "error" });
      },
    );
    return () => {
      active = false;
    };
  }, [ownerId, savedVideos]);

  const videos = result?.savedVideos === savedVideos ? result?.videos : undefined;
  if (!videos)
    return (
      <div className="grid grid-cols-2 gap-2" role="status" aria-label="Načítavam videá">
        <Skeleton className="aspect-[3/4] w-full rounded-2xl" />
        <Skeleton className="aspect-[3/4] w-full rounded-2xl" />
      </div>
    );
  if (videos === "error") return <p role="alert">Náhľad videí sa nepodarilo načítať.</p>;
  return <ProfileVideoGrid videos={videos} />;
}

export function ProfileVideoGrid({ videos }: { videos: string[] }) {
  if (!videos.length) return <p>Na profile zatiaľ nemáš žiadne videá.</p>;
  return (
    <div className="grid grid-cols-2 gap-2">
      {videos.map((url, index) => (
        <video
          key={url}
          src={url}
          controls
          playsInline
          preload="metadata"
          aria-label={`Profilové video ${index + 1}`}
          className="w-full rounded-2xl bg-black"
        />
      ))}
    </div>
  );
}
