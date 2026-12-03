import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { supabase } from "@/lib/supabase";

type Verification = {
  state:
    | "ready"
    | "pending"
    | "verified"
    | "cooldown"
    | "starting"
    | "unavailable"
    | "blocked"
    | "withdrawn";
  url?: string;
  retryAt?: string;
};

const messages: Record<Verification["state"], string> = {
  ready: "",
  pending: "Overenie prebieha. Po návrate z Didit skontroluj výsledok.",
  verified: "Overená živosť",
  cooldown: "Živosť sa nepotvrdila alebo bol pokus zrušený.",
  starting: "Pripravujeme overenie…",
  unavailable: "Overenie je momentálne nedostupné.",
  blocked: "Teraz sa nedá spustiť ďalší pokus. Skontroluj stav overenia.",
  withdrawn: "Súhlas bol odvolaný.",
};

async function loadVerification(action: "status" | "start" | "withdraw") {
  const { data, error } = await supabase.functions.invoke<Verification>("didit-live", {
    body:
      action === "start" ? { action, consentVersion: "antidote-selfie-2026-12-03" } : { action },
  });
  if (error || !data) throw new Error("Overenie je momentálne nedostupné.");
  return data;
}

export function ProfileLivenessVerification({ userId }: { userId: string }) {
  const queryKey = ["didit-live", userId];
  const queryClient = useQueryClient();
  const [consent, setConsent] = useState(false);
  const [confirmWithdrawal, setConfirmWithdrawal] = useState(false);
  const [openFailed, setOpenFailed] = useState(false);
  const status = useQuery({
    queryKey,
    gcTime: 0,
    retry: false,
    queryFn: () => loadVerification("status"),
  });
  const change = useMutation({
    mutationFn: async (action: "start" | "withdraw") => {
      await queryClient.cancelQueries({ queryKey });
      return loadVerification(action);
    },
    onSuccess: (next) => {
      setConsent(false);
      setConfirmWithdrawal(false);
      queryClient.setQueryData(queryKey, next);
    },
  });
  const verification = status.data;
  if (!verification) return null;
  const { state, url, retryAt } = verification;
  const busy = change.isPending || status.isFetching;
  const canWithdraw =
    state === "verified" || state === "pending" || state === "starting" || state === "cooldown";
  const canStart = state === "ready";
  const handleOpen = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!url || !Capacitor.isNativePlatform()) return;
    event.preventDefault();
    setOpenFailed(false);
    void Browser.open({ url }).catch(() => setOpenFailed(true));
  };

  return (
    <section className="profile-panel" aria-labelledby="didit-live-heading">
      <div className="profile-panel-heading">
        <h3 id="didit-live-heading">Overenie živosti</h3>
      </div>
      <p className="text-sm text-muted-foreground">
        Voliteľná kontrola selfie cez kameru. Didit zisťuje, či je pred kamerou živý človek.
        Kontrola neurčuje totožnosť a neporovnáva selfie s profilom.
      </p>
      <div role="status" className="text-sm">
        {busy ? "Načítavam…" : messages[state]}
        {state === "cooldown" && retryAt && (
          <> Ďalší pokus môžeš spustiť od {new Date(retryAt).toLocaleString("sk-SK")}.</>
        )}
      </div>
      {(change.isError || status.isError || openFailed) && (
        <p role="alert" className="text-sm text-destructive">
          {openFailed ? "Didit sa nepodarilo otvoriť." : "Požiadavka sa nepodarila. Skús to znova."}
        </p>
      )}
      {canStart && (
        <label className="flex min-h-11 items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-1 size-4"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
          />
          <span>
            Výslovne súhlasím so spracovaním selfie a biometrickou analýzou na overenie živosti
            službou Didit. Súhlas môžem odvolať tu v profile.{" "}
            <a href="/privacy" target="_blank" rel="noreferrer" className="underline">
              Ochrana súkromia
            </a>
          </span>
        </label>
      )}
      {confirmWithdrawal && (
        <p className="text-sm">
          Odvolaním súhlasu odstrániš výsledok overenia a rozpracovanú reláciu v Didit.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {canStart && (
          <button
            type="button"
            className="profile-section-action min-h-11"
            disabled={busy || !consent}
            onClick={() => change.mutate("start")}
          >
            Spustiť overenie
          </button>
        )}
        {url && !confirmWithdrawal && (
          <a
            className="profile-section-action min-h-11"
            href={url}
            rel="noreferrer"
            target="_blank"
            onClick={handleOpen}
          >
            Otvoriť Didit <ExternalLink size={16} aria-hidden="true" />
          </a>
        )}
        {state !== "verified" && !canStart && !confirmWithdrawal && (
          <button
            type="button"
            className="profile-section-action min-h-11"
            disabled={busy}
            onClick={() => {
              change.reset();
              void status.refetch();
            }}
          >
            Skontrolovať výsledok
          </button>
        )}
        {canWithdraw && (
          <button
            type="button"
            className="profile-section-action min-h-11"
            disabled={busy}
            onClick={() =>
              confirmWithdrawal ? change.mutate("withdraw") : setConfirmWithdrawal(true)
            }
          >
            {confirmWithdrawal ? "Potvrdiť odvolanie súhlasu" : "Odvolať súhlas"}
          </button>
        )}
        {confirmWithdrawal && (
          <button
            type="button"
            className="profile-section-action min-h-11"
            disabled={busy}
            onClick={() => setConfirmWithdrawal(false)}
          >
            Späť
          </button>
        )}
      </div>
    </section>
  );
}
