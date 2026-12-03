import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

type SandboxSession = {
  sessionId: string;
  status: string;
  url?: string;
};

const statusMessages: Record<string, string> = {
  "Not Started": "Test je pripravený.",
  "In Progress": "Test prebieha.",
  "Awaiting User": "Test čaká na dokončenie.",
  Resubmitted: "Test bol odoslaný znova.",
  "In Review": "Test čaká na kontrolu.",
  Approved: "Simulovaný výsledok: schválené.",
  Declined: "Simulovaný výsledok: zamietnuté.",
  Expired: "Platnosť testu vypršala.",
  Abandoned: "Test nebol dokončený.",
  "Kyc Expired": "Platnosť výsledku vypršala.",
};
const retryStatuses = new Set(["Declined", "Expired", "Abandoned", "Kyc Expired"]);
const unavailableMessage = "Test momentálne nie je dostupný. Skús to znova.";

async function requestSession(body: { action: "start" } | { action: "status"; sessionId: string }) {
  const { data, error } = await supabase.functions.invoke<SandboxSession>("didit-sandbox", {
    body,
  });
  if (
    body.action === "status" &&
    error instanceof FunctionsHttpError &&
    error.context.status === 404
  ) {
    // The function sends JSON for a missing Didit session. The gateway also uses
    // 404 when the function itself is unavailable.
    const payload = await error.context.json().catch(() => null);
    if (payload?.error === "Session not found") return null;
  }
  if (error || !data) throw new Error(unavailableMessage);
  return data;
}

export function DiditSandboxVerification({ userId }: { userId: string }) {
  const storageKey = `antidote:didit-sandbox:${userId}`;
  const queryKey = ["didit-sandbox", userId];
  const queryClient = useQueryClient();
  const [openFailed, setOpenFailed] = useState(false);
  const availability = useQuery({
    queryKey: ["didit-sandbox-availability", userId],
    gcTime: 0,
    retry: false,
    queryFn: async () => {
      const { data } = await supabase.functions.invoke<{ enabled: boolean }>("didit-sandbox", {
        body: { action: "availability" },
      });
      return data?.enabled === true;
    },
  });
  const status = useQuery({
    enabled: availability.data === true,
    queryKey,
    gcTime: 0,
    retry: false,
    queryFn: async () => {
      const sessionId = window.localStorage.getItem(storageKey);
      if (!sessionId) return null;
      const session = await requestSession({ action: "status", sessionId });
      if (!session) window.localStorage.removeItem(storageKey);
      return session;
    },
  });
  const start = useMutation({
    mutationFn: async () => {
      await queryClient.cancelQueries({ queryKey });
      const session = await requestSession({ action: "start" });
      if (!session) throw new Error(unavailableMessage);
      window.localStorage.setItem(storageKey, session.sessionId);
      return session;
    },
    onSuccess: (session) => queryClient.setQueryData(queryKey, session),
  });

  if (!availability.data) return null;

  const session = status.data;
  const busy = status.isFetching || start.isPending;
  const error = status.isError || start.isError ? unavailableMessage : "";
  const url = session?.url;
  const canStart = status.isSuccess && (!session || retryStatuses.has(session.status));
  const handleOpen = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!url || !Capacitor.isNativePlatform()) return;
    event.preventDefault();
    setOpenFailed(false);
    void Browser.open({ url }).catch(() => setOpenFailed(true));
  };

  return (
    <section className="profile-panel" aria-labelledby="didit-sandbox-heading">
      <div className="profile-panel-heading">
        <h3 id="didit-sandbox-heading">Test overenia živosti</h3>
      </div>
      <p className="text-sm text-muted-foreground">
        Bezplatný test Didit so simulovaným výsledkom. Použi iba testovacie údaje.
      </p>
      <div role="status" className="text-sm">
        {busy
          ? "Načítavam…"
          : session
            ? (statusMessages[session.status] ?? "Výsledok sa spracúva.")
            : ""}
      </div>
      {(error || openFailed) && (
        <p role="alert" className="text-sm text-destructive">
          {error || "Didit sa nepodarilo otvoriť."}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {canStart && (
          <button
            type="button"
            className="profile-section-action min-h-11"
            disabled={busy}
            onClick={() => {
              setOpenFailed(false);
              start.mutate();
            }}
          >
            Spustiť test
          </button>
        )}
        {url && (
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
        {(session || status.isError) && (
          <button
            type="button"
            className="profile-section-action min-h-11"
            disabled={busy}
            onClick={() => {
              setOpenFailed(false);
              start.reset();
              void status.refetch();
            }}
          >
            Skontrolovať výsledok
          </button>
        )}
      </div>
    </section>
  );
}
