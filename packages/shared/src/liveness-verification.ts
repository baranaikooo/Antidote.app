import { pickLocaleText, type AppLocale } from "./locale";

export const livenessDescription =
  "Voliteľná kontrola selfie cez kameru. Didit zisťuje, či je pred kamerou živý človek. Kontrola neurčuje totožnosť a neporovnáva selfie s profilom.";

export const livenessConsent =
  "Výslovne súhlasím so spracovaním selfie a biometrickou analýzou na overenie živosti službou Didit. Súhlas môžem odvolať tu v profile.";

export const livenessMessages = {
  ready: "",
  pending: "Overenie prebieha. Po návrate z Didit skontroluj výsledok.",
  verified: "Overená živosť",
  cooldown: "Živosť sa nepotvrdila alebo bol pokus zrušený.",
  starting: "Pripravujeme overenie…",
  unavailable: "Overenie je momentálne nedostupné.",
  blocked: "Teraz sa nedá spustiť ďalší pokus. Skontroluj stav overenia.",
  withdrawn: "Súhlas bol odvolaný.",
};

export type LivenessVerification = {
  state: keyof typeof livenessMessages;
  url?: string;
  retryAt?: string;
};

export function getLivenessCopy(locale: AppLocale = "sk") {
  return {
    description: pickLocaleText(
      locale,
      livenessDescription,
      "Volitelná kontrola selfie přes kameru. Didit zjišťuje, zda je před kamerou živý člověk. Kontrola neurčuje totožnost a neporovnává selfie s profilem.",
      "Optional selfie check via camera. Didit verifies that a real person is in front of the camera. It does not confirm identity or compare the selfie to your profile.",
    ),
    consent: pickLocaleText(
      locale,
      livenessConsent,
      "Výslovně souhlasím se zpracováním selfie a biometrickou analýzou pro ověření živosti službou Didit. Souhlas mohu odvolat tady v profilu.",
      "I explicitly consent to processing my selfie and biometric analysis for liveness verification by Didit. I can withdraw consent here in my profile.",
    ),
    messages: {
      ready: "",
      pending: pickLocaleText(
        locale,
        livenessMessages.pending,
        "Ověření probíhá. Po návratu z Didit zkontroluj výsledek.",
        "Verification in progress. Check the result after returning from Didit.",
      ),
      verified: pickLocaleText(
        locale,
        livenessMessages.verified,
        "Ověřená živost",
        "Liveness verified",
      ),
      cooldown: pickLocaleText(
        locale,
        livenessMessages.cooldown,
        "Živost se nepotvrdila nebo byl pokus zrušen.",
        "Liveness could not be confirmed or the attempt was cancelled.",
      ),
      starting: pickLocaleText(
        locale,
        livenessMessages.starting,
        "Připravujeme ověření…",
        "Preparing verification…",
      ),
      unavailable: pickLocaleText(
        locale,
        livenessMessages.unavailable,
        "Ověření je momentálně nedostupné.",
        "Verification is currently unavailable.",
      ),
      blocked: pickLocaleText(
        locale,
        livenessMessages.blocked,
        "Teď nelze spustit další pokus. Zkontroluj stav ověření.",
        "Another attempt cannot be started right now. Check your verification status.",
      ),
      withdrawn: pickLocaleText(
        locale,
        livenessMessages.withdrawn,
        "Souhlas byl odvolán.",
        "Consent was withdrawn.",
      ),
    } satisfies Record<keyof typeof livenessMessages, string>,
  };
}

export function livenessRequest(action: "status" | "start" | "withdraw") {
  return action === "start" ? { action, consentVersion: "antidote-selfie-2026-12-03" } : { action };
}

export function livenessStatus({ state, retryAt }: LivenessVerification, locale: AppLocale = "sk") {
  const dateLocale = locale === "cs" ? "cs-CZ" : locale === "en" ? "en-US" : "sk-SK";
  const formattedRetry = retryAt ? new Date(retryAt).toLocaleString(dateLocale) : "";
  const retryMessage =
    state === "cooldown" && retryAt
      ? pickLocaleText(
          locale,
          ` Ďalší pokus môžeš spustiť od ${formattedRetry}.`,
          ` Další pokus můžeš spustit od ${formattedRetry}.`,
          ` You can try again from ${formattedRetry}.`,
        )
      : "";
  return getLivenessCopy(locale).messages[state] + retryMessage;
}

export function canWithdrawLiveness(state: LivenessVerification["state"] | undefined) {
  return (
    state === "verified" || state === "pending" || state === "starting" || state === "cooldown"
  );
}
