import type { ConversationPartner } from "./conversations";
import { pickLocaleText, type AppLocale } from "./locale";
import { getPriorityCategories } from "./priority-categories";
import { visibleProfileReflection } from "./profile-customization";
import type { RankedMatch } from "./resonance";

export function toConversationPartner(match: RankedMatch): ConversationPartner {
  return {
    id: match.id,
    name: match.name,
    age: match.age,
    city: match.city,
    top_priority: match.top_priority,
    shared_reflection: match.shared_reflection ?? null,
  };
}

function priorityQuestion(id: string, locale: AppLocale): string {
  switch (id) {
    case "rodina":
      return pickLocaleText(
        locale,
        "Ako vyzerá blízkosť v tvojom bežnom týždni?",
        "Jak vypadá blízkost v tvém běžném týdnu?",
        "What does closeness look like in your typical week?",
      );
    case "kariera":
      return pickLocaleText(
        locale,
        "Kedy sa ti podarilo nájsť čas na niekoho, aj keď ťa práca naplno zamestnávala?",
        "Kdy se ti podařilo najít čas na někoho, i když tě práce naplno zaměstnávala?",
        "When did you make time for someone even when work had you completely absorbed?",
      );
    case "stabilita":
      return pickLocaleText(
        locale,
        "Ktorá drobná vec ti vo vzťahu dáva pocit istoty?",
        "Která drobná věc ti ve vztahu dává pocit jistoty?",
        "What small thing makes you feel secure in a relationship?",
      );
    case "kreativita":
      return pickLocaleText(
        locale,
        "Čo by si raz chcel/a spolu s niekým vytvoriť?",
        "Co bys jednou chtěl/a spolu s někým vytvořit?",
        "What would you love to build together with someone someday?",
      );
    default:
      return pickLocaleText(
        locale,
        "Kedy si sa vo vzťahu cítil/a slobodne a zároveň blízko?",
        "Kdy ses ve vztahu cítil/a svobodně a zároveň blízko?",
        "When did you feel both free and close in a relationship?",
      );
  }
}

function sharedPriority(
  myPriority: string | undefined,
  partnerPriority: string | null,
  locale: AppLocale,
) {
  return myPriority === partnerPriority
    ? getPriorityCategories(locale).find((category) => category.id === myPriority)
    : undefined;
}

export function introductionFor(
  myPriority: string | undefined,
  partner: ConversationPartner,
  locale: AppLocale = "sk",
) {
  const shared = sharedPriority(myPriority, partner.top_priority, locale);
  const text =
    visibleProfileReflection(partner.shared_reflection) ||
    (shared
      ? priorityQuestion(shared.id, locale)
      : pickLocaleText(
          locale,
          "Ktorú vec o sebe človek pochopí až po dobrom rozhovore s tebou?",
          "Kterou věc o sobě člověk pochopí až po dobrém rozhovoru s tebou?",
          "What is something people only understand about you after a good conversation?",
        ));
  return { shared, text };
}
