import { pickLocaleText, type AppLocale } from "./locale";

const highestPriorityReasons: ReadonlyMap<string, Record<AppLocale, string>> = new Map([
  ["rodina", { sk: "rodine", cs: "rodině", en: "family" }],
  ["kariera", { sk: "kariére", cs: "kariéře", en: "career" }],
  ["stabilita", { sk: "stabilite", cs: "stabilitě", en: "stability" }],
  ["kreativita", { sk: "tvorivosti", cs: "tvořivosti", en: "creativity" }],
  ["sloboda", { sk: "slobode", cs: "svobodě", en: "freedom" }],
]);

export function recommendationReason(
  viewerPriority: string | undefined,
  candidatePriority: string | null,
  radiusKm: number | undefined,
  distanceKm: number | undefined,
  locale: AppLocale = "sk",
) {
  const priority =
    viewerPriority && viewerPriority === candidatePriority
      ? highestPriorityReasons.get(viewerPriority)?.[locale]
      : undefined;
  if (priority) {
    return pickLocaleText(
      locale,
      `Obaja ste v dotazníku dali najvyššiu prioritu ${priority}.`,
      `Oba jste v dotazníku dali nejvyšší prioritu ${priority}.`,
      `You both ranked ${priority} as your top priority.`,
    );
  }

  if (radiusKm === undefined || !(radiusKm > 0 && radiusKm < 500)) return null;
  if (distanceKm === undefined || !(distanceKm >= 0 && distanceKm <= radiusKm)) return null;
  const distance =
    distanceKm === 0
      ? pickLocaleText(locale, "menej ako 1 km", "méně než 1 km", "less than 1 km")
      : pickLocaleText(
          locale,
          `približne ${distanceKm} km`,
          `přibližně ${distanceKm} km`,
          `about ${distanceKm} km`,
        );
  return pickLocaleText(
    locale,
    `Ste od seba ${distance}. Nastavený dosah je ${radiusKm} km.`,
    `Jste od sebe ${distance}. Nastavený dosah je ${radiusKm} km.`,
    `You are ${distance} apart. Your search range is ${radiusKm} km.`,
  );
}
