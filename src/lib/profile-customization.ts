export const REFLECTION_QUESTION =
  "Ktorú hodnotu si kedysi považoval/a za svoju a časom si zistil/a, že si ju len prevzal/a?";
export const REFLECTION_MAX_LENGTH = 400;

export const PROFILE_PROMPTS = [
  { id: "values", question: REFLECTION_QUESTION },
  { id: "free_day", question: "Ako vyzerá tvoj ideálny voľný deň?" },
  { id: "curiosity", question: "O čom dokážeš rozprávať celé hodiny?" },
] as const;
export const PROFILE_INTERESTS = [
  "Hudba",
  "Filmy",
  "Knihy",
  "Cestovanie",
  "Príroda",
  "Šport",
  "Varenie",
  "Káva",
  "Hry",
  "Tanec",
  "Fotografia",
  "Zvieratá",
] as const;
export const MAX_PROFILE_INTERESTS = 5;

export type ProfilePrompt = (typeof PROFILE_PROMPTS)[number]["id"];
type ProfileInterest = (typeof PROFILE_INTERESTS)[number];
export type ProfileCustomization = {
  answers: Partial<Record<ProfilePrompt, string>>;
  featuredPrompt: ProfilePrompt | null;
  interests: ProfileInterest[];
  videoOrder: number[];
};

export function profilePromptQuestion(id: unknown) {
  return PROFILE_PROMPTS.find((prompt) => prompt.id === id)?.question;
}

export function readProfileInterests(raw: unknown): ProfileInterest[] {
  if (!Array.isArray(raw)) return [];
  const known = raw.filter((item): item is ProfileInterest =>
    PROFILE_INTERESTS.some((interest) => interest === item),
  );
  return [...new Set(known)].slice(0, MAX_PROFILE_INTERESTS);
}

export function readProfileCustomization(
  rawAnswers: unknown,
  rawFeaturedPrompt: unknown,
  rawInterests: unknown,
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
  return { answers, featuredPrompt, interests: readProfileInterests(rawInterests), videoOrder };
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
