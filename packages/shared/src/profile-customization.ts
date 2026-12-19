export const PROFILE_SLOTS = [0, 1, 2, 3];

export const REFLECTION_QUESTION =
  "Ktorú hodnotu si kedysi považoval/a za svoju a časom si zistil/a, že si ju len prevzal/a?";
export const REFLECTION_MAX_LENGTH = 400;

export const PROFILE_PROMPTS = [
  { id: "values", question: REFLECTION_QUESTION },
  { id: "free_day", question: "Ako vyzerá tvoj ideálny voľný deň?" },
  { id: "curiosity", question: "O čom dokážeš rozprávať celé hodiny?" },
] as const;

export type ProfilePrompt = (typeof PROFILE_PROMPTS)[number]["id"];
export type ProfileCustomization = {
  answers: Partial<Record<ProfilePrompt, string>>;
  featuredPrompt: ProfilePrompt | null;
  videoOrder: number[];
};

export function profilePromptQuestion(id: unknown) {
  return PROFILE_PROMPTS.find((prompt) => prompt.id === id)?.question;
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
  const featuredPrompt =
    featured && answers[featured] ? featured : reflection?.trim() ? "values" : null;
  const videoOrder =
    Array.isArray(rawVideoOrder) &&
    rawVideoOrder.length === 4 &&
    [0, 1, 2, 3].every((slot) => rawVideoOrder.includes(slot))
      ? (rawVideoOrder as number[])
      : [0, 1, 2, 3];
  return { answers, featuredPrompt, videoOrder };
}

export function featuredProfileAnswer(customization: ProfileCustomization, now = Date.now()) {
  const raw = customization.featuredPrompt
    ? customization.answers[customization.featuredPrompt]?.trim() || null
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

export function weeklyNoteExpiryLabel(daysLeft: number): string {
  if (daysLeft <= 0) return "Vypršala";
  if (daysLeft === 1) return "Zmizne zajtra";
  if (daysLeft <= 4) return `Zostávajú ${daysLeft} dni`;
  return `Zostáva ${daysLeft} dní`;
}

export function visibleProfileReflection(raw?: string | null, now = Date.now()): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || isLegacyDilemma(trimmed)) return null;
  const note = parseWeeklyNote(trimmed, now);
  if (note) return note.expired ? null : note.text;
  return trimmed;
}
