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

export function livenessRequest(action: "status" | "start" | "withdraw") {
  return action === "start" ? { action, consentVersion: "antidote-selfie-2026-12-03" } : { action };
}

export function livenessStatus({ state, retryAt }: LivenessVerification) {
  const retryMessage =
    state === "cooldown" && retryAt
      ? ` Ďalší pokus môžeš spustiť od ${new Date(retryAt).toLocaleString("sk-SK")}.`
      : "";
  return livenessMessages[state] + retryMessage;
}

export function canWithdrawLiveness(state: LivenessVerification["state"] | undefined) {
  return (
    state === "verified" || state === "pending" || state === "starting" || state === "cooldown"
  );
}
