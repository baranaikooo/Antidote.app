import { DisclosureSummary } from "@/components/ui/disclosure-summary";
import { Skeleton } from "@/components/ui/skeleton";
import { StoryMomentsCard } from "@/components/StoryMomentsCard";
import { useEffect, useState } from "react";
import { MatchCardIdentity } from "./MatchCardIdentity";
import { fetchSharedProfileVideos } from "@/lib/conversations";
import { useHaptic } from "@/hooks/use-haptics";
import type { UserProfile } from "@/lib/resonance";

export function ProfileVisibilityPreview({
  user,
}: {
  user: Pick<UserProfile, "id" | "name" | "age" | "city" | "videoUrls" | "sharedReflection">;
}) {
  const haptic = useHaptic();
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
            onClick={() => {
              haptic("tap");
              setShowConsented(false);
            }}
          >
            Karta v Spojeniach
          </button>
          <button
            type="button"
            className="personal-segment"
            aria-pressed={showConsented}
            onClick={() => {
              haptic("tap");
              setShowConsented(true);
            }}
          >
            Po vzájomnom súhlase
          </button>
        </div>

        {showConsented ? (
          <section className="grid gap-3" aria-label="Profilové videá v rozhovore">
            <p className="personal-status">
              Tvoje videá sa v rozhovore zobrazia, keď so zdieľaním súhlasíte obaja.
            </p>
            {user.id ? (
              <ConsentedVideos
                key={user.id}
                ownerId={user.id}
                savedVideos={user.videoUrls}
                name={user.name}
                age={user.age}
                prompt={user.sharedReflection}
              />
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
  name,
  age,
  prompt,
}: {
  ownerId: string;
  savedVideos?: string[];
  name?: string | null;
  age?: number | null;
  prompt?: string | null;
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
      <div className="mx-auto w-full max-w-sm" role="status" aria-label="Načítavam videá">
        <Skeleton className="aspect-[4/5] w-full rounded-3xl" />
      </div>
    );
  if (videos === "error") return <p role="alert">Náhľad videí sa nepodarilo načítať.</p>;
  return <ProfileVideoGrid videos={videos} name={name} age={age} prompt={prompt} />;
}

export function ProfileVideoGrid({
  videos,
  name,
  age,
  prompt,
}: {
  videos: string[];
  name?: string | null;
  age?: number | null;
  prompt?: string | null;
}) {
  if (!videos.length) return <p>Na profile zatiaľ nemáš žiadne videá.</p>;
  return <StoryMomentsCard videos={videos} name={name} age={age} prompt={prompt} />;
}
