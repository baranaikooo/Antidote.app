import type { SupabaseClient } from "@supabase/supabase-js";
import { pickLocaleText, type AppLocale } from "./locale";

export type SharedQuestion = {
  question: string;
  own_answer: string | null;
  partner_answer: string | null;
  skipped: boolean;
  required?: boolean;
  voice_required?: boolean;
  own_voice_path?: string | null;
  partner_voice_path?: string | null;
};

export const QUESTION_VOICE_MAX_SECONDS = 20;
export const QUESTION_VOICE_BUCKET = "question-voices";

const SHARED_QUESTION_TRANSLATIONS: Readonly<Record<string, { cs: string; en: string }>> = {
  // Reflective shared questions (20261129182142_reflective_shared_questions.sql)
  "Kedy ti naposledy napadlo, že ti tá chvíľa raz bude chýbať?": {
    cs: "Kdy tě naposledy napadlo, že ti ta chvíle jednou bude chybět?",
    en: "When was the last time you thought, 'I'm going to miss this moment someday'?",
  },
  "Akú vetu od niekoho si nesieš so sebou dodnes?": {
    cs: "Jakou větu od někoho si s sebou neseš dodnes?",
    en: "What's a sentence someone once told you that still stays with you?",
  },
  "Aký zvuk ti vždy pripomenie konkrétne miesto?": {
    cs: "Jaký zvuk ti vždy připomene konkrétní místo?",
    en: "What sound always takes you straight back to a specific place?",
  },
  "Ktorú drobnosť si si od niekoho osvojil/a a dodnes ju robíš?": {
    cs: "Kterou drobnost sis od někoho osvojil/a a dodnes ji děláš?",
    en: "What small habit did you pick up from someone and still do today?",
  },
  "Aká drobnosť ti napovie, že sa pri niekom môžeš uvoľniť?": {
    cs: "Jaká drobnost ti napoví, že se při někom můžeš uvolnit?",
    en: "What small detail tells you it's safe to relax around someone?",
  },
  "Ktorý malý rituál s blízkymi by si si chcel/a zachovať?": {
    cs: "Který malý rituál s blízkými by sis chtěl/a zachovat?",
    en: "What small ritual with loved ones do you want to keep forever?",
  },
  "Kedy si naposledy na niečo zmenil/a názor vďaka človeku, ktorý ťa ani neskúšal presvedčiť?": {
    cs: "Kdy jsi naposledy na něco změnil/a názor díky člověku, který se tě ani nesnažil přesvědčit?",
    en: "When did someone last change your mind without even trying to convince you?",
  },
  "Pri čom si naposledy zabudol/a na čas, lebo ťa bavilo prísť tomu na koreň?": {
    cs: "Při čem jsi naposledy zapomněl/a na čas, protože tě bavilo přijít tomu na kloub?",
    en: "What last made you lose track of time just because you loved figuring it out?",
  },
  "Čo by si sa chcel/a naučiť, aj keby sa to nikdy neobjavilo v životopise?": {
    cs: "Co by ses chtěl/a naučit, i kdyby se to nikdy neobjevilo v životopise?",
    en: "What would you love to learn even if it never went on your resume?",
  },
  "Čo ti kedysi pripadalo ako strata času a dnes si na to čas zámerne robíš?": {
    cs: "Co ti kdysi připadalo jako ztráta času a dnes si na to čas záměrně děláš?",
    en: "What once felt like a waste of time that you now intentionally make room for?",
  },
  "Čo by si si zo svojho dnešného života chcel/a zachovať, aj keby sa všetko ostatné zmenilo?": {
    cs: "Co by sis ze svého dnešního života chtěl/a zachovat, i kdyby se všechno ostatní změnilo?",
    en: "What from your life today would you want to keep even if everything else changed?",
  },
  "Ktorá maličkosť ti aj v chaotický deň pripomenie, že si doma?": {
    cs: "Která maličkost ti i v chaotický den připomene, že jsi doma?",
    en: "What tiny thing reminds you you're home, even on a chaotic day?",
  },
  "Čo by si robil/a častejšie, keby z toho nemuselo nič vzniknúť?": {
    cs: "Co bys dělal/a častěji, kdyby z toho nemuselo nic vzniknout?",
    en: "What would you do more often if it didn't have to turn into anything?",
  },
  "Ktorú obyčajnú vec by si prerobil/a len preto, aby ťa viac tešila?": {
    cs: "Kterou obyčejnou věc bys předělal/a jen proto, aby tě víc těšila?",
    en: "What ordinary thing would you redesign just to enjoy it more?",
  },
  "Čo si naposledy spravil/a po svojom a výsledok ťa prekvapil?": {
    cs: "Co jsi naposledy udělal/a po svém a výsledek tě překvapil?",
    en: "What did you last do your own way and surprise yourself with the result?",
  },
  "Čo by si skúsil/a, keby si nemusel/a nikomu vysvetľovať prečo?": {
    cs: "Co bys zkusil/a, kdybys nemusel/a nikomu vysvětlovat proč?",
    en: "What would you try if you never had to explain why to anyone?",
  },
  "V čom si si v poslednom čase dovolil/a ísť vlastným tempom?": {
    cs: "V čem sis v poslední době dovolil/a jít vlastním tempem?",
    en: "Where have you let yourself move at your own pace lately?",
  },
  "Ktoré rozhodnutie v tvojom živote najviac vystihuje, čo je pre teba dôležité?": {
    cs: "Které rozhodnutí v tvém životě nejvíc vystihuje, co je pro tebe důležité?",
    en: "Which decision in your life best captures what matters to you?",
  },
  // Legacy shared questions (20261127142658_shared_conversation_question.sql)
  "Čo najradšej robíš s ľuďmi, na ktorých ti záleží?": {
    cs: "Co nejraději děláš s lidmi, na kterých ti záleží?",
    en: "What do you love doing most with the people you care about?",
  },
  "Čo ťa v poslednom čase pri práci alebo učení bavilo?": {
    cs: "Co tě v poslední době při práci nebo učení bavilo?",
    en: "What have you enjoyed most about your work or studies lately?",
  },
  "Čo ti po dlhom dni pomáha vypnúť?": {
    cs: "Co ti po dlouhém dni pomáhá vypnout?",
    en: "What helps you unwind after a long day?",
  },
  "Čo by si chcel/a raz vytvoriť?": {
    cs: "Co bys chtěl/a jednou vytvořit?",
    en: "What would you love to create someday?",
  },
  "Ako by si strávil/a deň úplne podľa seba?": {
    cs: "Jak bys strávil/a den úplně podle sebe?",
    en: "How would you spend a day completely on your own terms?",
  },
  "Ako vyzerá tvoj ideálny voľný víkend?": {
    cs: "Jak vypadá tvůj ideální volný víkend?",
    en: "What does your ideal free weekend look like?",
  },
};

export function localizeSharedQuestion(question: string, locale: AppLocale = "sk"): string {
  const trimmed = question.trim();
  const entry = SHARED_QUESTION_TRANSLATIONS[trimmed];
  if (!entry) return question;
  return pickLocaleText(locale, trimmed, entry.cs, entry.en);
}

export async function readSharedQuestionWithClient(
  client: SupabaseClient,
  matchId: string,
): Promise<SharedQuestion | null> {
  const { data, error } = await client.rpc("get_shared_conversation_question", {
    p_match_id: matchId,
  });
  if (error) throw error;
  return data as SharedQuestion | null;
}

export async function respondToSharedQuestionWithClient(
  client: SupabaseClient,
  matchId: string,
  answer: string | null,
) {
  const { data, error } = await client.rpc("respond_shared_conversation_question", {
    p_match_id: matchId,
    p_answer: answer,
  });
  if (error || !data) throw error ?? new Error("Shared question unavailable");
  return data as SharedQuestion;
}

export async function withdrawQuestionVoiceWithClient(
  client: SupabaseClient,
  matchId: string,
  path: string,
) {
  const updated = await respondToSharedQuestionWithClient(client, matchId, null);
  if (!updated.own_voice_path) {
    const { error } = await client.storage.from(QUESTION_VOICE_BUCKET).remove([path]);
    if (error) console.warn("[question voice] Could not remove a withdrawn recording", error);
  }
  return updated;
}

export async function signQuestionVoiceWithClient(client: SupabaseClient, path: string) {
  const { data, error } = await client.storage
    .from(QUESTION_VOICE_BUCKET)
    .createSignedUrl(path, 600);
  if (error || !data) throw error ?? new Error("Recording unavailable");
  return data.signedUrl;
}
