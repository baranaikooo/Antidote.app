import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  MessageCircle,
  Radar,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";

import { AntidoteLogo } from "@/components/AntidoteLogo";
import { MatchCardIdentity } from "@/components/MatchCardIdentity";
import { ProfileCardDetails } from "@/components/ProfileCardDetails";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Slider } from "@/components/ui/slider";
import { useHaptic } from "@/hooks/use-haptics";
import { computeMatchCompatibility } from "@/lib/match-compatibility";
import { PRIORITY_CATEGORIES } from "@/lib/priority-categories";
import { recommendationReason } from "@/lib/recommendation-reason";
import type { RankedMatch, UserProfile } from "@/lib/resonance";
import { getSignedMediaUrl, supabase } from "@/lib/supabase";

export function MatchCard({
  match,
  myPriority,
  viewerPriorities,
  viewerSong,
  radiusKm,
  position,
  busy,
  onSelect,
}: {
  match: RankedMatch;
  myPriority?: string;
  viewerPriorities?: UserProfile["priorityDistribution"];
  viewerSong?: UserProfile["favoriteSong"];
  radiusKm?: number;
  position?: number;
  busy: boolean;
  onSelect: () => void;
}) {
  const sharedPriorityReason = recommendationReason(
    myPriority,
    match.top_priority,
    undefined,
    undefined,
  );
  const reason =
    sharedPriorityReason ??
    recommendationReason(undefined, match.top_priority, radiusKm, match.distanceKm);
  const priorityLabel = match.top_priority
    ? PRIORITY_CATEGORIES.find((category) => category.id === match.top_priority)?.label
    : undefined;
  const hideIdentityDistance = Boolean(reason && !sharedPriorityReason);
  const card = useRef<HTMLElement>(null);
  const [voiceIntroState, setVoiceIntroState] = useState<{
    path: string | null;
    url: string | null;
    loading: boolean;
  }>({ path: null, url: null, loading: false });

  useEffect(() => {
    const path = match.voiceIntroPath ?? null;
    if (!path || typeof getSignedMediaUrl !== "function") {
      setVoiceIntroState({ path: null, url: null, loading: false });
      return;
    }

    let cancelled = false;
    setVoiceIntroState({ path, url: null, loading: true });
    void getSignedMediaUrl("voice-intros", path)
      .then((url) => {
        if (!cancelled) {
          setVoiceIntroState({
            path,
            url: url && url !== path ? url : url.startsWith("http") ? url : null,
            loading: false,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setVoiceIntroState({ path, url: null, loading: false });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [match.voiceIntroPath]);

  const compatibility = computeMatchCompatibility({
    viewerPriorities,
    viewerTopPriority: myPriority,
    candidatePriorities: match.priorityDistribution,
    candidateTopPriority: match.top_priority,
    viewerSong,
    candidateSong: match.favoriteSong,
  });

  useEffect(() => {
    if (!position || !card.current || !("IntersectionObserver" in window)) return;
    let visible = false;
    let sent = false;
    function recordView() {
      if (!visible || sent || document.visibilityState !== "visible") return;
      sent = true;
      void supabase
        .rpc("record_matching_pilot_exposure", {
          p_candidate_id: match.id,
          p_position: position,
        })
        .then(({ error }) => {
          if (error) sent = false;
        });
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting && entry.intersectionRatio >= 0.25;
        recordView();
      },
      { threshold: 0.25 },
    );
    observer.observe(card.current);
    document.addEventListener("visibilitychange", recordView);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", recordView);
    };
  }, [match.id, position]);

  return (
    <article ref={card} className="match-card discover-match-card">
      <div className="match-card-person">
        <MatchCardIdentity
          name={match.name}
          age={match.age}
          city={match.city}
          distanceKm={hideIdentityDistance ? undefined : match.distanceKm}
          orbSeed={match.id}
        />
        {(reason || priorityLabel) && (
          <p className="match-card-reason">
            <Compass className="size-4" aria-hidden="true" />
            <span>{reason ?? `Najvyššia priorita: ${priorityLabel}`}</span>
          </p>
        )}
      </div>
      <div className="match-card-content">
        <ProfileCardDetails
          answer={match.shared_reflection}
          prompt={match.featured_prompt}
          compatibility={compatibility}
          favoriteSong={match.favoriteSong}
          voiceIntroUrl={voiceIntroState.path === match.voiceIntroPath ? voiceIntroState.url : null}
          voiceIntroDuration={match.voiceIntroDuration}
          voiceIntroLoading={
            voiceIntroState.path === match.voiceIntroPath && voiceIntroState.loading
          }
          opener={
            <button type="button" onClick={onSelect} disabled={busy} className="match-card-action">
              {busy ? "Otváram rozhovor…" : "Otvoriť spoločnú otázku"}
              <MessageCircle className="size-5 shrink-0" aria-hidden="true" />
            </button>
          }
        />
      </div>
    </article>
  );
}

const WORLDWIDE_RADIUS = 500;
const SEARCH_TARGETS = [
  { value: "male", label: "Mužov" },
  { value: "female", label: "Ženy" },
  { value: "all", label: "Všetkých" },
] as const;

function formatSearchRange(radius: number) {
  return radius >= WORLDWIDE_RADIUS ? "Celý svet" : `Do ${radius} km`;
}

export function Dashboard({
  profile,
  matches,
  savingFilters,
  loading,
  failed,
  onRefresh,
  onSaveFilters,
  onSelectMatch,
  openingMatch,
  openError,
  recentReply,
}: {
  profile: UserProfile;
  matches: RankedMatch[];
  savingFilters: boolean;
  loading: boolean;
  failed: boolean;
  onRefresh: () => void;
  onSaveFilters: (filters: Partial<Pick<UserProfile, "radiusKm" | "orientation">>) => Promise<void>;
  onSelectMatch: (match: RankedMatch) => void;
  openingMatch: boolean;
  openError: boolean;
  recentReply?: { name: string; onOpen: () => void };
}) {
  const haptic = useHaptic();

  const [matchIndex, setMatchIndex] = useState(0);
  const [editingFilters, setEditingFilters] = useState(false);
  const savedRadius = Math.min(profile.radiusKm ?? WORLDWIDE_RADIUS, WORLDWIDE_RADIUS);
  const [radiusChoice, setRadiusChoice] = useState(savedRadius);
  const [orientationChoice, setOrientationChoice] = useState(profile.orientation);
  const hasChanges = radiusChoice !== savedRadius || orientationChoice !== profile.orientation;
  const [filtersFailed, setFiltersFailed] = useState(false);
  const nearby = savedRadius < WORLDWIDE_RADIUS;
  const searchRange = formatSearchRange(savedRadius);
  const draftRange = formatSearchRange(radiusChoice);
  const filtersTrigger = useRef<HTMLButtonElement | null>(null);
  const swipeStart = useRef<{ x: number; y: number; axis: "x" | "y" | null } | null>(null);
  const swipeTicked = useRef(false);
  const [swipeOffset, setSwipeOffset] = useState(0);

  function closeFilters() {
    setEditingFilters(false);
    requestAnimationFrame(() => filtersTrigger.current?.focus({ preventScroll: true }));
  }

  function openFilters() {
    if (savingFilters) return;
    haptic("tap");
    setRadiusChoice(savedRadius);
    setOrientationChoice(profile.orientation);
    setFiltersFailed(false);
    setEditingFilters(true);
  }

  async function saveDiscoveryFilters() {
    if (savingFilters || !hasChanges) return;
    haptic("tap");
    setFiltersFailed(false);
    try {
      await onSaveFilters({
        ...(radiusChoice !== savedRadius && { radiusKm: radiusChoice }),
        ...(orientationChoice !== profile.orientation && { orientation: orientationChoice }),
      });
      haptic("success");
      setMatchIndex(0);
      closeFilters();
    } catch {
      haptic("error");
      setFiltersFailed(true);
    }
  }
  const availableMatches = matches;
  const activeIndex = Math.max(0, Math.min(matchIndex, availableMatches.length - 1));
  const activeMatch = availableMatches[activeIndex];

  function selectProfile(index: number) {
    if (index === activeIndex || index < 0 || index >= availableMatches.length) return;
    haptic("tap");
    setMatchIndex(index);
  }

  return (
    <div className="personal-screen discover-screen">
      <header className="discover-header">
        <div className="discover-topline">
          <AntidoteLogo markClassName="h-6" />
        </div>
        <div className="discover-title-row">
          <h1 className="personal-title">Spojenia</h1>
          <button
            ref={filtersTrigger}
            type="button"
            className="discover-filters-button"
            aria-expanded={editingFilters}
            aria-controls="discover-filters"
            aria-disabled={savingFilters}
            aria-label={`Filtre odporúčaní, aktuálne ${searchRange}`}
            onClick={openFilters}
          >
            <SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />
            <span>Filtre</span>
            <span className="font-normal text-muted-foreground">{searchRange}</span>
          </button>
        </div>
        <Drawer
          open={editingFilters}
          dismissible={!savingFilters}
          onOpenChange={(open) => {
            if (!open && !savingFilters) closeFilters();
          }}
        >
          <DrawerContent
            id="discover-filters"
            className="mx-auto max-h-[85dvh] max-w-md border-border bg-card text-foreground"
          >
            <div className="min-h-0 overflow-y-auto">
              <DrawerHeader className="text-left">
                <DrawerTitle className="font-display text-xl">Filtre odporúčaní</DrawerTitle>
                <DrawerDescription>
                  V Spojeniach uvidíš iba ľudí v nastavenej vzdialenosti.
                </DrawerDescription>
              </DrawerHeader>
              <form
                className="grid gap-3 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
                onSubmit={(event) => {
                  event.preventDefault();
                  void saveDiscoveryFilters();
                }}
              >
                <div className="rounded-xl bg-background px-4 py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span className="text-sm text-muted-foreground">Maximálna vzdialenosť</span>
                    <span className="font-semibold text-accent-ink tabular-nums">{draftRange}</span>
                  </div>
                  <Slider
                    data-vaul-no-drag
                    min={5}
                    max={WORLDWIDE_RADIUS}
                    step={5}
                    value={[radiusChoice]}
                    disabled={savingFilters}
                    onValueChange={([value]) => setRadiusChoice(value)}
                    aria-label="Maximálna vzdialenosť"
                    aria-valuetext={draftRange}
                  />
                  <div
                    className="flex justify-between gap-3 text-sm text-muted-foreground"
                    aria-hidden="true"
                  >
                    <span>5 km</span>
                    <span>Celý svet</span>
                  </div>
                </div>
                <fieldset className="min-w-0">
                  <legend className="mb-2 font-medium">Koho hľadáš</legend>
                  <div className="personal-segments discover-target-choices flex-wrap">
                    {SEARCH_TARGETS.filter(
                      ({ value }) => profile.gender !== "other" || value === "all",
                    ).map(({ value, label }) => {
                      const orientation =
                        value === "all" ? "bi" : profile.gender === value ? "homo" : "hetero";
                      return (
                        <button
                          key={value}
                          type="button"
                          className="personal-segment"
                          disabled={savingFilters}
                          aria-pressed={orientationChoice === orientation}
                          onClick={() => {
                            haptic("tap");
                            setOrientationChoice(orientation);
                          }}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
                {filtersFailed && (
                  <p role="alert" className="text-sm text-destructive">
                    Filtre sa nepodarilo uložiť. Skús to znova.
                  </p>
                )}
                <DrawerFooter className="px-0 pt-2 sm:flex-row">
                  <button
                    type="submit"
                    className="match-card-action sm:flex-1"
                    disabled={savingFilters || !hasChanges}
                  >
                    {savingFilters ? "Ukladám…" : "Použiť filtre"}
                  </button>
                  <DrawerClose asChild>
                    <button
                      type="button"
                      className="personal-action w-full justify-center sm:flex-1"
                      disabled={savingFilters}
                    >
                      Zrušiť
                    </button>
                  </DrawerClose>
                </DrawerFooter>
              </form>
            </div>
          </DrawerContent>
        </Drawer>
      </header>

      {recentReply && (
        <button type="button" className="discover-reply" onClick={recentReply.onOpen}>
          <MessageCircle className="size-5 text-accent-ink" aria-hidden="true" />
          <span className="min-w-0 truncate">Nová správa · {recentReply.name}</span>
          <ChevronRight className="size-5" aria-hidden="true" />
        </button>
      )}

      {activeMatch ? (
        <section
          className="match-deck match-swipe-area"
          aria-label="Dnešné odporúčania"
          onPointerDown={(e) => {
            if (availableMatches.length < 2) return;
            if ((e.target as HTMLElement | null)?.closest("button, summary, a")) return;
            swipeStart.current = { x: e.clientX, y: e.clientY, axis: null };
            swipeTicked.current = false;
            setSwipeOffset(0);
          }}
          onPointerMove={(e) => {
            const start = swipeStart.current;
            if (!start || availableMatches.length < 2) return;
            const dx = e.clientX - start.x;
            const dy = e.clientY - start.y;
            if (!start.axis) {
              if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
              start.axis = Math.abs(dx) > Math.abs(dy) * 1.15 ? "x" : "y";
            }
            if (start.axis !== "x") return;
            const blockedLeft = activeIndex === 0 && dx > 0;
            const blockedRight = activeIndex === availableMatches.length - 1 && dx < 0;
            const damped =
              blockedLeft || blockedRight ? dx * 0.22 : Math.max(-135, Math.min(135, dx));
            if (!blockedLeft && !blockedRight && Math.abs(dx) >= 56 && !swipeTicked.current) {
              swipeTicked.current = true;
              haptic("tick");
            }
            setSwipeOffset(damped);
          }}
          onPointerUp={(e) => {
            const start = swipeStart.current;
            swipeStart.current = null;
            setSwipeOffset(0);
            if (!start || start.axis !== "x" || availableMatches.length < 2) return;
            const dx = e.clientX - start.x;
            const dy = e.clientY - start.y;
            if (Math.abs(dx) < 56 || Math.abs(dx) <= Math.abs(dy) * 1.2) return;
            if (dx < 0 && activeIndex < availableMatches.length - 1) selectProfile(activeIndex + 1);
            if (dx > 0 && activeIndex > 0) selectProfile(activeIndex - 1);
          }}
          onPointerCancel={() => {
            swipeStart.current = null;
            swipeTicked.current = false;
            setSwipeOffset(0);
          }}
        >
          {availableMatches.length > 1 && (
            <div className="match-deck-nav" role="group" aria-label="Výber profilu">
              <button
                type="button"
                aria-label="Predchádzajúci profil"
                disabled={activeIndex === 0}
                onClick={() => selectProfile(activeIndex - 1)}
              >
                <ChevronLeft aria-hidden="true" className="size-5" />
                <span>Predošlý</span>
              </button>
              <span className="match-deck-counter">
                {activeIndex + 1} / {availableMatches.length}
              </span>
              <button
                type="button"
                aria-label="Ďalší profil"
                disabled={activeIndex === availableMatches.length - 1}
                onClick={() => selectProfile(activeIndex + 1)}
              >
                <span>Ďalší</span>
                <ChevronRight aria-hidden="true" className="size-5" />
              </button>
            </div>
          )}
          <div className="match-deck-stack" data-stacked={availableMatches.length > 1}>
            <div
              style={{
                transform: swipeOffset
                  ? `translate3d(${swipeOffset}px, 0, 0) rotate(${(swipeOffset * 0.025).toFixed(2)}deg)`
                  : undefined,
                transition: swipeOffset ? "none" : "transform 220ms var(--app-ease)",
              }}
            >
              <MatchCard
                key={activeMatch.id}
                match={activeMatch}
                myPriority={profile.topPriority}
                viewerPriorities={profile.priorityDistribution}
                viewerSong={profile.favoriteSong}
                radiusKm={profile.radiusKm}
                position={loading || failed ? undefined : activeIndex + 1}
                busy={openingMatch}
                onSelect={() => onSelectMatch(activeMatch)}
              />
            </div>
          </div>
          {openError && (
            <p role="alert" className="mt-2 text-destructive">
              Rozhovor sa nepodarilo otvoriť. Skús to znova.
            </p>
          )}
          <p className="sr-only" role="status">
            Profil {activeIndex + 1} z {availableMatches.length}, {activeMatch.name}
          </p>
          {activeIndex === availableMatches.length - 1 && (
            <p className="mt-3 text-sm text-muted-foreground">Tu sa táto sada odporúčaní končí.</p>
          )}
        </section>
      ) : (
        <section className="discover-search" aria-busy={loading || savingFilters}>
          <div className="discover-search-icon" data-busy={loading || savingFilters}>
            <Radar className="size-6" aria-hidden="true" />
          </div>
          <div>
            <h2 className="personal-heading">
              {savingFilters
                ? "Ukladám filtre…"
                : loading
                  ? "Hľadám nové spojenia…"
                  : failed
                    ? "Spojenia sa nepodarilo načítať"
                    : "Zatiaľ žiadne nové spojenia"}
            </h2>
            <p className="discover-search-copy">
              {failed
                ? "Skontroluj pripojenie a skús hľadať znova."
                : nearby
                  ? "V tomto okruhu momentálne nemáš žiadne odporúčania."
                  : "Odporúčania sa tu objavia, keď budú dostupné."}
            </p>
          </div>

          {!loading && !savingFilters && failed && (
            <button
              type="button"
              className="discover-refresh"
              onClick={() => {
                haptic("tap");
                onRefresh();
              }}
            >
              <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
              Skúsiť znova
            </button>
          )}
        </section>
      )}
    </div>
  );
}
