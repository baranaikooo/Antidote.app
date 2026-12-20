import { pickLocaleText, type AppLocale } from "./locale";

export const PRIORITY_CATEGORIES = [
  { id: "rodina", label: "Rodina", desc: "Blízkosť, zázemie a ľudia, na ktorých sa dá spoľahnúť." },
  { id: "kariera", label: "Kariéra", desc: "Rast, ambície a práca, ktorá má význam." },
  { id: "stabilita", label: "Stabilita", desc: "Istota, plán a pokoj v každodennom živote." },
  { id: "kreativita", label: "Tvorivosť", desc: "Zvedavosť, nápady a chuť vytvárať niečo nové." },
  { id: "sloboda", label: "Sloboda", desc: "Nezávislosť, dobrodružstvo a priestor meniť smer." },
] as const;

export type PriorityCategoryId = (typeof PRIORITY_CATEGORIES)[number]["id"];

export function getPriorityCategories(locale: AppLocale = "sk") {
  return PRIORITY_CATEGORIES.map((category) => {
    switch (category.id) {
      case "rodina":
        return {
          ...category,
          label: pickLocaleText(locale, "Rodina", "Rodina", "Family"),
          desc: pickLocaleText(
            locale,
            category.desc,
            "Blízkost, zázemí a lidé, na které se dá spolehnout.",
            "Closeness, roots, and people you can count on.",
          ),
        };
      case "kariera":
        return {
          ...category,
          label: pickLocaleText(locale, "Kariéra", "Kariéra", "Career"),
          desc: pickLocaleText(
            locale,
            category.desc,
            "Růst, ambice a práce, která má smysl.",
            "Growth, ambition, and work that matters.",
          ),
        };
      case "stabilita":
        return {
          ...category,
          label: pickLocaleText(locale, "Stabilita", "Stabilita", "Stability"),
          desc: pickLocaleText(
            locale,
            category.desc,
            "Jistota, plán a klid v každodenním životě.",
            "Security, structure, and calm in everyday life.",
          ),
        };
      case "kreativita":
        return {
          ...category,
          label: pickLocaleText(locale, "Tvorivosť", "Tvořivost", "Creativity"),
          desc: pickLocaleText(
            locale,
            category.desc,
            "Zvídavost, nápady a chuť vytvářet něco nového.",
            "Curiosity, ideas, and the urge to make something new.",
          ),
        };
      case "sloboda":
        return {
          ...category,
          label: pickLocaleText(locale, "Sloboda", "Svoboda", "Freedom"),
          desc: pickLocaleText(
            locale,
            category.desc,
            "Nezávislost, dobrodružství a prostor měnit směr.",
            "Independence, adventure, and room to change direction.",
          ),
        };
    }
  });
}

export function getPriorityCategoryLabel(
  id: string | null | undefined,
  locale: AppLocale = "sk",
): string | null {
  if (!id) return null;
  return getPriorityCategories(locale).find((category) => category.id === id)?.label ?? null;
}
