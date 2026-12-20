import type { FavoriteSong } from "./favorite-song";
import type { AppLocale } from "./locale";
import { getPriorityCategoryLabel } from "./priority-categories";
import type { PriorityDistribution } from "./priority-distribution";

const PRIORITY_META = [
  { key: "rodina", label: "Rodina" },
  { key: "kariera", label: "Kariéra" },
  { key: "stabilita", label: "Stabilita" },
  { key: "kreativita", label: "Tvorivosť" },
  { key: "sloboda", label: "Sloboda" },
] as const;

export type MatchCompatibility = {
  priorities?: { label: string; viewer: number; candidate: number }[];
  overlapPct: number | null;
  sharedPriorities: string[];
  candidateTopHighlights: string[];
  sameArtist: boolean;
  sameTrack: boolean;
  sharedArtistName: string | null;
};

function normalizeLabel(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

export function priorityLabel(
  key: string | null | undefined,
  locale: AppLocale = "sk",
): string | null {
  if (!key) return null;
  return getPriorityCategoryLabel(key, locale);
}

export function computeMatchCompatibility({
  viewerPriorities,
  viewerTopPriority,
  candidatePriorities,
  candidateTopPriority,
  viewerSong,
  candidateSong,
  locale = "sk",
}: {
  viewerPriorities?: PriorityDistribution;
  viewerTopPriority?: string | null;
  candidatePriorities?: PriorityDistribution;
  candidateTopPriority?: string | null;
  viewerSong?: FavoriteSong | null;
  candidateSong?: FavoriteSong | null;
  locale?: AppLocale;
}): MatchCompatibility | null {
  let overlapPct: number | null = null;
  let sharedPriorities: string[] = [];
  let candidateTopHighlights: string[] = [];
  const labelFor = (key: string) => getPriorityCategoryLabel(key, locale) ?? key;

  if (viewerPriorities && candidatePriorities) {
    const l1Distance = viewerPriorities.reduce(
      (sum, token, index) => sum + Math.abs(token - candidatePriorities[index]),
      0,
    );
    overlapPct = Math.round(((20 - l1Distance) / 20) * 100);

    sharedPriorities = PRIORITY_META.map((item, index) => ({
      label: labelFor(item.key),
      minTokens: Math.min(viewerPriorities[index], candidatePriorities[index]),
      combined: viewerPriorities[index] + candidatePriorities[index],
    }))
      .filter((entry) => entry.minTokens >= 2)
      .sort((a, b) => b.minTokens - a.minTokens || b.combined - a.combined)
      .slice(0, 3)
      .map((entry) => entry.label);
  } else if (
    viewerTopPriority &&
    candidateTopPriority &&
    viewerTopPriority === candidateTopPriority
  ) {
    const label = priorityLabel(viewerTopPriority, locale);
    if (label) sharedPriorities = [label];
  }

  if (candidatePriorities) {
    candidateTopHighlights = PRIORITY_META.map((item, index) => ({
      label: labelFor(item.key),
      tokens: candidatePriorities[index],
    }))
      .filter((entry) => entry.tokens >= 2 && !sharedPriorities.includes(entry.label))
      .sort((a, b) => b.tokens - a.tokens)
      .slice(0, 2)
      .map((entry) => entry.label);
  } else if (sharedPriorities.length === 0) {
    const topLabel = priorityLabel(candidateTopPriority, locale);
    if (topLabel) candidateTopHighlights = [topLabel];
  }

  let sameArtist = false;
  let sameTrack = false;
  let sharedArtistName: string | null = null;

  if (viewerSong && candidateSong) {
    const viewerArtist = normalizeLabel(viewerSong.artist);
    const candidateArtist = normalizeLabel(candidateSong.artist);
    if (viewerArtist && viewerArtist === candidateArtist) {
      sameArtist = true;
      sharedArtistName = candidateSong.artist;
      if (normalizeLabel(viewerSong.title) === normalizeLabel(candidateSong.title)) {
        sameTrack = true;
      }
    }
  }

  if (
    overlapPct === null &&
    sharedPriorities.length === 0 &&
    candidateTopHighlights.length === 0 &&
    !sameArtist &&
    !sameTrack
  ) {
    return null;
  }

  return {
    ...(viewerPriorities &&
      candidatePriorities && {
        priorities: PRIORITY_META.map(({ key }, index) => ({
          label: labelFor(key),
          viewer: viewerPriorities[index],
          candidate: candidatePriorities[index],
        })),
      }),
    overlapPct,
    sharedPriorities,
    candidateTopHighlights,
    sameArtist,
    sameTrack,
    sharedArtistName,
  };
}
