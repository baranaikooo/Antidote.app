import {
  canWithdrawLiveness,
  livenessConsent,
  livenessDescription,
  livenessMessages,
  livenessRequest,
  livenessStatus,
  type LivenessVerification,
} from "@antidote/shared/liveness-verification";
import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, ScanFace, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { supabase } from "@/lib/supabase";

async function loadVerification(action: "status" | "start" | "withdraw") {
  const { data, error } = await supabase.functions.invoke<LivenessVerification>("didit-live", {
    body: livenessRequest(action),
  });
  if (error || !data) throw new Error(livenessMessages.unavailable);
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
      setOpenFailed(false);
      queryClient.setQueryData(queryKey, next);
    },
  });
  const verification = status.data;
  const state = verification?.state;
  const url = verification?.url;
  const busy = change.isPending || status.isFetching;
  const canStart = state === "ready";
  const verified = state === "verified";
  const message = busy ? "Načítavam…" : verification ? livenessStatus(verification) : "";
  const showRefresh =
    !verified && !canStart && !confirmWithdrawal && (!!verification || status.isError);
  const StatusIcon = verified ? ShieldCheck : ScanFace;
  const handleOpen = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!url || !Capacitor.isNativePlatform()) return;
    event.preventDefault();
    setOpenFailed(false);
    void Browser.open({ url }).catch(() => setOpenFailed(true));
  };

  return (
    <section
      className="profile-panel profile-liveness"
      aria-labelledby="didit-live-heading"
      data-verified={verified}
    >
      <div className="profile-panel-heading">
        <span className="profile-liveness-icon" aria-hidden="true">
          <StatusIcon size={25} />
        </span>
        <h3 id="didit-live-heading">Overenie živosti</h3>
      </div>
      <p className="text-muted-foreground">{livenessDescription}</p>
      <div role="status" className={message ? undefined : "sr-only"}>
        {message && (
          <span key={message} className="profile-liveness-message">
            {message}
          </span>
        )}
      </div>
      {(change.isError || status.isError || openFailed) && (
        <p role="alert" className="text-sm text-destructive">
          {openFailed ? "Didit sa nepodarilo otvoriť." : "Požiadavka sa nepodarila. Skús to znova."}
        </p>
      )}
      {canStart && (
        <label className="profile-liveness-consent">
          <input
            type="checkbox"
            className="mt-1 size-4"
            checked={consent}
            disabled={busy}
            onChange={(event) => setConsent(event.target.checked)}
          />
          <span>
            {livenessConsent}{" "}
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
      <div className="profile-liveness-actions">
        {canStart && (
          <button
            type="button"
            className="profile-section-action tactile-button"
            data-primary
            disabled={busy || !consent}
            onClick={() => change.mutate("start")}
          >
            Spustiť overenie
          </button>
        )}
        {url && !confirmWithdrawal && (
          <a
            className="profile-section-action tactile-button"
            data-primary
            href={url}
            rel="noreferrer"
            target="_blank"
            onClick={handleOpen}
          >
            Otvoriť Didit <ExternalLink size={16} aria-hidden="true" />
          </a>
        )}
        {showRefresh && (
          <button
            type="button"
            className="profile-section-action tactile-button"
            disabled={busy}
            onClick={() => {
              change.reset();
              setOpenFailed(false);
              void status.refetch();
            }}
          >
            Skontrolovať výsledok
          </button>
        )}
        {canWithdrawLiveness(state) && (
          <button
            type="button"
            className="profile-section-action tactile-button"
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
            className="profile-section-action tactile-button"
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
