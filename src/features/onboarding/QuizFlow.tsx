import { lazy, Suspense, useEffect } from "react";
import { ChevronRight } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import type { Archetype, orbSeedFor } from "@/lib/resonance";

const LazyNebulaOrb = lazy(() =>
  import("@/components/NebulaOrb").then((m) => ({ default: m.NebulaOrb })),
);

export function Briefing({ onBegin }: { onBegin: () => void }) {
  return (
    <main className="onboarding-panel mx-auto max-w-md animate-fade-up">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-foreground/15 bg-butter/35 px-3 py-1 text-xs font-bold text-foreground">
        Približne 2 minúty · bez fotiek
      </span>
      <h1 className="mb-2 mt-4 max-w-sm font-display text-[clamp(2.1rem,9vw,3rem)] font-bold leading-[1.04] tracking-[-0.025em]">
        Poďme sa trochu spoznať.
      </h1>
      <div className="mt-5 text-muted-foreground">
        <p className="max-w-sm text-base leading-relaxed">
          Prvé otázky sa týkajú toho, ako sa rozhoduješ vo vzťahoch.
        </p>
        <p className="mt-2.5 text-sm leading-relaxed">
          Žiadne správne odpovede — iba to, čo je ti blízke.
        </p>
      </div>
      <button
        type="button"
        onClick={onBegin}
        className="match-card-action mt-6"
      >
        <span>Začať</span>
        <ChevronRight className="size-5" aria-hidden="true" />
      </button>
    </main>
  );
}

export function Processing({
  seed,
  archetype,
  onDone,
}: {
  seed: ReturnType<typeof orbSeedFor>;
  archetype: Archetype;
  onDone: () => void;
}) {
  useEffect(() => {
    const t = setTimeout(onDone, 4200);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    <div className="onboarding-panel mx-auto max-w-md text-center animate-fade-up">
      <p className="editorial-kicker text-accent-ink">Tvoj profil je hotový</p>
      <h2 className="mt-2 font-display text-[clamp(2rem,8vw,2.85rem)] font-extrabold leading-[1.02] tracking-[-0.04em]">
        {archetype.label}
      </h2>
      <div className="my-6 grid place-items-center">
        <div className="rounded-full border-2 border-foreground/15 bg-butter/20 p-3">
          <Suspense fallback={<Skeleton className="size-[168px] rounded-full" />}>
            <LazyNebulaOrb seed={seed} size={168} />
          </Suspense>
        </div>
      </div>
      <div
        className="mx-auto h-2 max-w-48 overflow-hidden rounded-full border border-foreground/15 bg-muted"
        role="progressbar"
        aria-label="Pripravujem tvoje spojenia"
      >
        <div className="h-full w-full origin-left bg-coral animate-[camera-progress_4.2s_linear_both]" />
      </div>
      <p className="mt-4 text-sm text-muted-foreground">
        Hľadáme spojenia podľa tvojich odpovedí.
      </p>
      <button type="button" onClick={onDone} className="priority-primary mt-5">
        Pokračovať do Spojení
        <ChevronRight className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
