import { pickLocaleText, type AppLocale } from "./locale";

export const PROFILE_SLOTS = [0, 1, 2, 3];

export const REFLECTION_QUESTION =
  "Ktorú hodnotu si kedysi považoval/a za svoju a časom si zistil/a, že si ju len prevzal/a?";
export const REFLECTION_MAX_LENGTH = 400;

export const PROFILE_PROMPTS = [
  { id: "values", question: REFLECTION_QUESTION },
  { id: "free_day", question: "Ako vyzerá tvoj ideálny voľný deň?" },
  { id: "curiosity", question: "O čom dokážeš rozprávať celé hodiny?" },
] as const;

export type PriorityMatchMode = "same" | "complement";
export type PriorityMatchModes = [
  PriorityMatchMode,
  PriorityMatchMode,
  PriorityMatchMode,
  PriorityMatchMode,
  PriorityMatchMode,
];

export const DEFAULT_PRIORITY_MATCH_MODES: PriorityMatchModes = [
  "same",
  "same",
  "same",
  "same",
  "same",
];

export const HIDDEN_PROFILE_FIELDS = ["city", "song", "moments"] as const;
export type HiddenProfileField = (typeof HIDDEN_PROFILE_FIELDS)[number];
export type HiddenProfileBlock = {
  field: HiddenProfileField;
  reason: string;
};

export const HIDDEN_REASON_MAX_LENGTH = 120;
export const PROFILE_PREFS_PROMPT_ID: ProfilePrompt = "curiosity";
const PROFILE_PREFS_LINE_PATTERN = /^Prefs \[([01]{5})\|(city|song|moments|-)\]:\s*(.*)$/;

export type ProfilePrompt = (typeof PROFILE_PROMPTS)[number]["id"];
export type ProfileCustomization = {
  answers: Partial<Record<ProfilePrompt, string>>;
  featuredPrompt: ProfilePrompt | null;
  videoOrder: number[];
  priorityModes: PriorityMatchModes;
  hiddenField: HiddenProfileBlock | null;
};

export function profilePromptQuestion(id: unknown, locale: AppLocale = "sk") {
  if (id === "values") {
    return pickLocaleText(
      locale,
      REFLECTION_QUESTION,
      "Kterou hodnotu jsi kdysi považoval/a za svou a časem jsi zjistil/a, že jsi ji jen převzal/a?",
      "Which value did you once think was yours, only to realize you had simply inherited it?",
    );
  }
  if (id === "free_day") {
    return pickLocaleText(
      locale,
      "Ako vyzerá tvoj ideálny voľný deň?",
      "Jak vypadá tvůj ideální volný den?",
      "What does your ideal day off look like?",
    );
  }
  if (id === "curiosity") {
    return pickLocaleText(
      locale,
      "O čom dokážeš rozprávať celé hodiny?",
      "O čem dokážeš mluvit celé hodiny?",
      "What can you talk about for hours?",
    );
  }
  return undefined;
}

export function readProfileCustomization(
  rawAnswers: unknown,
  rawFeaturedPrompt: unknown,
  rawVideoOrder: unknown,
  reflection?: string | null,
): ProfileCustomization {
  const answers: ProfileCustomization["answers"] = {};
  const storedAnswers =
    rawAnswers && typeof rawAnswers === "object" ? (rawAnswers as Record<string, unknown>) : {};
  for (const { id } of PROFILE_PROMPTS) {
    const answer = storedAnswers[id];
    if (typeof answer === "string" && answer.trim()) {
      answers[id] = answer.trim().slice(0, REFLECTION_MAX_LENGTH);
    }
  }

  const featured = PROFILE_PROMPTS.find(({ id }) => id === rawFeaturedPrompt)?.id;
  if (reflection?.trim() && !featured && !answers.values) answers.values = reflection.trim();
  const prefs = parseProfilePrefs(answers[PROFILE_PREFS_PROMPT_ID]);
  const hasVisibleFeatured = featured
    ? Boolean(stripProfilePrefs(answers[featured])?.trim())
    : false;
  const featuredPrompt = hasVisibleFeatured && featured
    ? featured
    : reflection?.trim() && Boolean(stripProfilePrefs(reflection)?.trim())
      ? "values"
      : null;
  const videoOrder =
    Array.isArray(rawVideoOrder) &&
    rawVideoOrder.length === 4 &&
    [0, 1, 2, 3].every((slot) => rawVideoOrder.includes(slot))
      ? (rawVideoOrder as number[])
      : [0, 1, 2, 3];
  return {
    answers,
    featuredPrompt,
    videoOrder,
    priorityModes: prefs.priorityModes,
    hiddenField: prefs.hiddenField,
  };
}

export function featuredProfileAnswer(customization: ProfileCustomization, now = Date.now()) {
  const raw = customization.featuredPrompt
    ? stripProfilePrefs(customization.answers[customization.featuredPrompt])?.trim() || null
    : null;
  if (!raw || isLegacyDilemma(raw)) return null;
  const note = parseWeeklyNote(raw, now);
  if (note?.expired) return null;
  return raw;
}

export function orderProfileVideoSlots(videoOrder: number[], snippets: string[]) {
  const filled = videoOrder.filter((slot) => snippets[slot]);
  return { filled, all: [...filled, ...videoOrder.filter((slot) => !snippets[slot])] };
}

export const WEEKLY_NOTE_PROMPT_ID: ProfilePrompt = "free_day";
export const WEEKLY_NOTE_MAX_LENGTH = 160;
export const WEEKLY_NOTE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const WEEKLY_NOTE_PREFIX = "Stopa [";
const WEEKLY_NOTE_PATTERN = /^Stopa \[([^\]]+)\]:\s*(.+)$/;
const LEGACY_DILEMMA_PATTERN = /^A vs\. B:\s*.+?\s*\|\s*.+?\s*\[(?:A|B)\]$/;

export type WeeklyNote = {
  text: string;
  createdAt: string;
  expiresAt: string;
  expired: boolean;
  daysLeft: number;
};

function isLegacyDilemma(raw?: string | null): boolean {
  return Boolean(raw && LEGACY_DILEMMA_PATTERN.test(raw.trim()));
}

function cleanWeeklyNoteText(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, WEEKLY_NOTE_MAX_LENGTH);
}

export function formatWeeklyNote(rawText: string, now = Date.now()): string | null {
  const text = cleanWeeklyNoteText(rawText);
  if (!text) return null;
  const createdAt = new Date(now).toISOString();
  const formatted = `${WEEKLY_NOTE_PREFIX}${createdAt}]: ${text}`;
  return formatted.length <= REFLECTION_MAX_LENGTH ? formatted : null;
}

export function parseWeeklyNote(raw?: string | null, now = Date.now()): WeeklyNote | null {
  if (!raw) return null;
  const match = raw.trim().match(WEEKLY_NOTE_PATTERN);
  if (!match) return null;
  const createdAt = match[1]?.trim();
  const text = match[2]?.trim();
  const createdMs = createdAt ? Date.parse(createdAt) : NaN;
  if (!text || Number.isNaN(createdMs)) return null;
  const expiresMs = createdMs + WEEKLY_NOTE_TTL_MS;
  const remainingMs = expiresMs - now;
  const expired = remainingMs <= 0;
  const daysLeft = expired ? 0 : Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
  return {
    text,
    createdAt: new Date(createdMs).toISOString(),
    expiresAt: new Date(expiresMs).toISOString(),
    expired,
    daysLeft,
  };
}

export function readWeeklyNote(
  customization: ProfileCustomization,
  now = Date.now(),
): WeeklyNote | null {
  if (customization.featuredPrompt) {
    const featured = parseWeeklyNote(customization.answers[customization.featuredPrompt], now);
    if (featured) return featured;
  }
  return parseWeeklyNote(customization.answers[WEEKLY_NOTE_PROMPT_ID], now);
}

export function weeklyNoteExpiryLabel(daysLeft: number, locale: AppLocale = "sk"): string {
  if (daysLeft <= 0) return pickLocaleText(locale, "Vypršala", "Vypršela", "Expired");
  if (daysLeft === 1) {
    return pickLocaleText(locale, "Zmizne zajtra", "Zmizí zítra", "Expires tomorrow");
  }
  if (daysLeft <= 4) {
    return pickLocaleText(
      locale,
      `Zostávajú ${daysLeft} dni`,
      `Zbývají ${daysLeft} dny`,
      `${daysLeft} days left`,
    );
  }
  return pickLocaleText(
    locale,
    `Zostáva ${daysLeft} dní`,
    `Zbývá ${daysLeft} dní`,
    `${daysLeft} days left`,
  );
}

export function visibleProfileReflection(raw?: string | null, now = Date.now()): string | null {
  const stripped = stripProfilePrefs(raw);
  const trimmed = stripped?.trim();
  if (!trimmed || isLegacyDilemma(trimmed)) return null;
  const note = parseWeeklyNote(trimmed, now);
  if (note) return note.expired ? null : note.text;
  return trimmed;
}

function cleanHiddenReason(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, HIDDEN_REASON_MAX_LENGTH);
}

export function isDefaultPriorityModes(modes: PriorityMatchModes): boolean {
  return modes.every((mode) => mode === "same");
}

export function stripProfilePrefs(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .split(/\r?\n/)
    .filter((line) => !PROFILE_PREFS_LINE_PATTERN.test(line.trim()))
    .join("\n")
    .trim();
  return cleaned || null;
}

export function parseProfilePrefs(raw?: string | null): {
  priorityModes: PriorityMatchModes;
  hiddenField: HiddenProfileBlock | null;
} {
  if (!raw) {
    return { priorityModes: [...DEFAULT_PRIORITY_MATCH_MODES] as PriorityMatchModes, hiddenField: null };
  }
  const line = raw
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .find((entry) => PROFILE_PREFS_LINE_PATTERN.test(entry));
  if (!line) {
    return { priorityModes: [...DEFAULT_PRIORITY_MATCH_MODES] as PriorityMatchModes, hiddenField: null };
  }
  const match = line.match(PROFILE_PREFS_LINE_PATTERN);
  if (!match) {
    return { priorityModes: [...DEFAULT_PRIORITY_MATCH_MODES] as PriorityMatchModes, hiddenField: null };
  }
  const bits = match[1];
  const rawField = match[2];
  const rawReason = match[3]?.trim() ?? "";
  const priorityModes = Array.from(bits).map((bit) =>
    bit === "1" ? "complement" : "same",
  ) as PriorityMatchModes;
  const hiddenField: HiddenProfileBlock | null =
    rawField === "city" || rawField === "song" || rawField === "moments"
      ? {
          field: rawField,
          reason: rawReason === "-" ? "" : cleanHiddenReason(rawReason),
        }
      : null;
  return { priorityModes, hiddenField };
}

export function encodeProfilePrefs(
  priorityModes: PriorityMatchModes,
  hiddenField: HiddenProfileBlock | null,
): string | null {
  if (isDefaultPriorityModes(priorityModes) && !hiddenField) return null;
  const bits = priorityModes.map((mode) => (mode === "complement" ? "1" : "0")).join("");
  if (!hiddenField) {
    return `Prefs [${bits}|-]: -`;
  }
  const reason = cleanHiddenReason(hiddenField.reason);
  return `Prefs [${bits}|${hiddenField.field}]: ${reason || "-"}`;
}

export function applyProfilePrefsToCustomization(
  customization: ProfileCustomization,
  updates: {
    priorityModes?: PriorityMatchModes;
    hiddenField?: HiddenProfileBlock | null;
  },
): ProfileCustomization {
  const priorityModes = (updates.priorityModes ?? customization.priorityModes) as PriorityMatchModes;
  const hiddenField =
    updates.hiddenField === undefined ? customization.hiddenField : updates.hiddenField;
  const legacyText = stripProfilePrefs(customization.answers[PROFILE_PREFS_PROMPT_ID]);
  const encoded = encodeProfilePrefs(priorityModes, hiddenField);
  const nextAnswers = { ...customization.answers };

  if (encoded) {
    if (legacyText) {
      const maxLegacy = Math.max(0, REFLECTION_MAX_LENGTH - encoded.length - 1);
      const safeLegacy = legacyText.slice(0, maxLegacy).trimEnd();
      nextAnswers[PROFILE_PREFS_PROMPT_ID] = safeLegacy ? `${safeLegacy}\n${encoded}` : encoded;
    } else {
      nextAnswers[PROFILE_PREFS_PROMPT_ID] = encoded;
    }
  } else if (legacyText) {
    nextAnswers[PROFILE_PREFS_PROMPT_ID] = legacyText.slice(0, REFLECTION_MAX_LENGTH);
  } else {
    delete nextAnswers[PROFILE_PREFS_PROMPT_ID];
  }

  const nextFeatured =
    customization.featuredPrompt === PROFILE_PREFS_PROMPT_ID && !legacyText
      ? (PROFILE_PROMPTS.find(({ id }) => Boolean(visibleProfileReflection(nextAnswers[id])))?.id ?? null)
      : customization.featuredPrompt;

  return {
    ...customization,
    answers: nextAnswers,
    featuredPrompt: nextFeatured,
    priorityModes: [...priorityModes] as PriorityMatchModes,
    hiddenField: hiddenField
      ? { field: hiddenField.field, reason: cleanHiddenReason(hiddenField.reason) }
      : null,
  };
}

export function parseHiddenProfileBlock(raw: unknown): HiddenProfileBlock | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const field = obj.field;
  if (field !== "city" && field !== "song" && field !== "moments") return null;
  const reason = typeof obj.reason === "string" ? cleanHiddenReason(obj.reason) : "";
  return { field, reason };
}

export function hiddenProfileFieldLabel(
  field: HiddenProfileField,
  locale: AppLocale = "sk",
): string {
  switch (field) {
    case "city":
      return pickLocaleText(locale, "Mesto", "Město", "City");
    case "song":
      return pickLocaleText(locale, "Skladba", "Skladba", "Song");
    case "moments":
      return pickLocaleText(locale, "Videomomenty", "Videomomenty", "Video moments");
  }
}
