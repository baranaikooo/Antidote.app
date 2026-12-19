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

export function featuredProfileAnswer(customization: ProfileCustomization) {
  return customization.featuredPrompt
    ? customization.answers[customization.featuredPrompt]?.trim() || null
    : null;
}

export function orderProfileVideoSlots(videoOrder: number[], snippets: string[]) {
  const filled = videoOrder.filter((slot) => snippets[slot]);
  return { filled, all: [...filled, ...videoOrder.filter((slot) => !snippets[slot])] };
}

export const DILEMMA_PROMPT_ID: ProfilePrompt = "free_day";
export const DILEMMA_MAX_OPTION_LENGTH = 70;
const DILEMMA_PREFIX = "A vs. B: ";
const DILEMMA_PATTERN = /^A vs\. B:\s*(.+?)\s*\|\s*(.+?)\s*\[(A|B)\]$/;

export type ProfileDilemma = {
  optionA: string;
  optionB: string;
  pick: "A" | "B";
};

export const DILEMMA_STARTERS: ReadonlyArray<{ optionA: string; optionB: string }> = [
  { optionA: "Nočný vlak bez cieľa", optionB: "Prázdne mesto ráno o šiestej" },
  { optionA: "Vždy prísť o 10 min skôr", optionB: "Žiť bez budíka" },
  { optionA: "Káva na ulici v daždi", optionB: "Ticho doma s platňou" },
];

function cleanDilemmaOption(raw: string): string {
  return raw
    .replaceAll("|", "/")
    .replaceAll("[A]", "")
    .replaceAll("[B]", "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, DILEMMA_MAX_OPTION_LENGTH);
}

export function formatProfileDilemma(dilemma: ProfileDilemma): string | null {
  const optionA = cleanDilemmaOption(dilemma.optionA);
  const optionB = cleanDilemmaOption(dilemma.optionB);
  if (!optionA || !optionB) return null;
  const pick = dilemma.pick === "B" ? "B" : "A";
  const formatted = `${DILEMMA_PREFIX}${optionA} | ${optionB} [${pick}]`;
  return formatted.length <= REFLECTION_MAX_LENGTH ? formatted : null;
}

export function parseProfileDilemma(raw?: string | null): ProfileDilemma | null {
  if (!raw) return null;
  const match = raw.trim().match(DILEMMA_PATTERN);
  if (!match) return null;
  const optionA = match[1]?.trim();
  const optionB = match[2]?.trim();
  const pick = match[3] === "B" ? "B" : "A";
  if (!optionA || !optionB) return null;
  return { optionA, optionB, pick };
}

export function readProfileDilemma(customization: ProfileCustomization): ProfileDilemma | null {
  if (customization.featuredPrompt) {
    const featured = parseProfileDilemma(customization.answers[customization.featuredPrompt]);
    if (featured) return featured;
  }
  return parseProfileDilemma(customization.answers[DILEMMA_PROMPT_ID]);
}
