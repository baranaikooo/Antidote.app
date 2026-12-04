import { FunctionsHttpError } from "@supabase/supabase-js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { ExternalLink } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { Pressable, Switch, Text, View } from "react-native";
import { kv } from "@/lib/storage";
import { supabase } from "@/lib/supabase";
import { useAppTheme } from "@/lib/theme-context";

const LIVE_STATES = {
  ready: "",
  pending: "Overenie prebieha. Po návrate z Didit skontroluj výsledok.",
  verified: "Overená živosť",
  cooldown: "Živosť sa nepotvrdila alebo bol pokus zrušený.",
  starting: "Pripravujeme overenie…",
  unavailable: "Overenie je momentálne nedostupné.",
  blocked: "Teraz sa nedá spustiť ďalší pokus. Skontroluj stav overenia.",
  withdrawn: "Súhlas bol odvolaný.",
};

const SANDBOX_STATES: Record<string, string> = {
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
const SANDBOX_UNAVAILABLE = "Test momentálne nie je dostupný. Skús to znova.";

type LiveVerification = { state: keyof typeof LIVE_STATES; url?: string; retryAt?: string };
type SandboxSession = { sessionId: string; status: string; url?: string };

function VerificationPanel({
  title,
  description,
  status,
  error,
  children,
}: {
  title: string;
  description: string;
  status: string;
  error?: string;
  children: ReactNode;
}) {
  const { palette } = useAppTheme();
  return (
    <View
      style={{
        backgroundColor: palette.glassBgStrong,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: palette.glassBorder,
        padding: 16,
        gap: 12,
      }}
    >
      <Text
        accessibilityRole="header"
        style={{ color: palette.foreground, fontSize: 16, fontWeight: "700" }}
      >
        {title}
      </Text>
      <Text style={{ color: palette.mutedForeground, fontSize: 14, lineHeight: 20 }}>
        {description}
      </Text>
      {!!status && (
        <Text selectable accessibilityLiveRegion="polite" style={{ color: palette.foreground }}>
          {status}
        </Text>
      )}
      {!!error && (
        <Text selectable accessibilityLiveRegion="polite" style={{ color: palette.destructive }}>
          {error}
        </Text>
      )}
      {children}
    </View>
  );
}

function Action({
  label,
  openLink,
  disabled,
  onPress,
}: {
  label: string;
  openLink?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { palette } = useAppTheme();
  return (
    <Pressable
      accessibilityRole={openLink ? "link" : "button"}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 48,
        borderRadius: 999,
        paddingHorizontal: 16,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        backgroundColor: palette.secondary,
        opacity: disabled ? 0.6 : 1,
      }}
    >
      <Text style={{ color: palette.foreground, fontWeight: "600" }}>{label}</Text>
      {openLink && <ExternalLink size={16} color={palette.foreground} />}
    </Pressable>
  );
}

function useDiditBrowser() {
  const [failed, setFailed] = useState(false);
  const open = async (url: string) => {
    setFailed(false);
    try {
      await WebBrowser.openBrowserAsync(url);
    } catch {
      setFailed(true);
    }
  };
  return { open, failed, reset: () => setFailed(false) };
}

async function loadVerification(action: "status" | "start" | "withdraw") {
  const { data, error } = await supabase.functions.invoke<LiveVerification>("didit-live", {
    body:
      action === "start" ? { action, consentVersion: "antidote-selfie-2026-12-03" } : { action },
  });
  if (error || !data) throw new Error(LIVE_STATES.unavailable);
  return data;
}

export function ProfileLivenessVerification({ userId }: { userId: string }) {
  const { palette } = useAppTheme();
  const queryKey = ["didit-live", userId];
  const queryClient = useQueryClient();
  const [consent, setConsent] = useState(false);
  const [confirmWithdrawal, setConfirmWithdrawal] = useState(false);
  const browser = useDiditBrowser();
  const status = useQuery({
    queryKey,
    retry: false,
    gcTime: 0,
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

  if (!status.data) return null;
  const { state, url, retryAt } = status.data;
  const busy = change.isPending || status.isFetching;
  const canWithdraw =
    state === "verified" || state === "pending" || state === "starting" || state === "cooldown";
  const canStart = state === "ready";
  const retryMessage =
    state === "cooldown" && retryAt
      ? ` Ďalší pokus môžeš spustiť od ${new Date(retryAt).toLocaleString("sk-SK")}.`
      : "";
  return (
    <VerificationPanel
      title="Overenie živosti"
      description="Voliteľná kontrola selfie cez kameru. Didit zisťuje, či je pred kamerou živý človek. Kontrola neurčuje totožnosť a neporovnáva selfie s profilom."
      status={busy ? "Načítavam…" : LIVE_STATES[state] + retryMessage}
      error={
        browser.failed
          ? "Didit sa nepodarilo otvoriť."
          : change.isError || status.isError
            ? "Požiadavka sa nepodarila. Skús to znova."
            : undefined
      }
    >
      {canStart && (
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
          <Switch
            accessibilityLabel="Súhlas so spracovaním selfie a biometrickou analýzou"
            value={consent}
            onValueChange={setConsent}
            disabled={busy}
          />
          <Text style={{ flex: 1, color: palette.foreground, lineHeight: 20 }}>
            Výslovne súhlasím so spracovaním selfie a biometrickou analýzou na overenie živosti
            službou Didit. Súhlas môžem odvolať tu v profile.{" "}
            <Link
              href="/legal/privacy"
              style={{ color: palette.accentInk, textDecorationLine: "underline" }}
            >
              Ochrana súkromia
            </Link>
          </Text>
        </View>
      )}
      {canStart && (
        <Action
          label="Spustiť overenie"
          disabled={busy || !consent}
          onPress={() => change.mutate("start")}
        />
      )}
      {url && !confirmWithdrawal && (
        <Action label="Otvoriť Didit" openLink onPress={() => void browser.open(url)} />
      )}
      {state !== "verified" && !canStart && !confirmWithdrawal && (
        <Action
          label="Skontrolovať výsledok"
          disabled={busy}
          onPress={() => {
            change.reset();
            browser.reset();
            void status.refetch();
          }}
        />
      )}
      {confirmWithdrawal && (
        <Text style={{ color: palette.foreground }}>
          Odvolaním súhlasu odstrániš výsledok overenia a rozpracovanú reláciu v Didit.
        </Text>
      )}
      {canWithdraw && (
        <Action
          label={confirmWithdrawal ? "Potvrdiť odvolanie súhlasu" : "Odvolať súhlas"}
          disabled={busy}
          onPress={() =>
            confirmWithdrawal ? change.mutate("withdraw") : setConfirmWithdrawal(true)
          }
        />
      )}
      {confirmWithdrawal && (
        <Action label="Späť" disabled={busy} onPress={() => setConfirmWithdrawal(false)} />
      )}
    </VerificationPanel>
  );
}

async function requestSandbox(body: { action: "start" } | { action: "status"; sessionId: string }) {
  const { data, error } = await supabase.functions.invoke<SandboxSession>("didit-sandbox", {
    body,
  });
  if (
    body.action === "status" &&
    error instanceof FunctionsHttpError &&
    error.context.status === 404
  ) {
    const payload = await error.context.json().catch(() => null);
    if (payload?.error === "Session not found") return null;
  }
  if (error || !data) throw new Error(SANDBOX_UNAVAILABLE);
  return data;
}

export function DiditSandboxVerification({ userId }: { userId: string }) {
  const storageKey = `antidote:didit-sandbox:${userId}`;
  const queryKey = ["didit-sandbox", userId];
  const queryClient = useQueryClient();
  const browser = useDiditBrowser();
  const availability = useQuery({
    queryKey: ["didit-sandbox-availability", userId],
    retry: false,
    gcTime: 0,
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
    retry: false,
    gcTime: 0,
    queryFn: async () => {
      const sessionId = kv.get(storageKey);
      if (!sessionId) return null;
      const session = await requestSandbox({ action: "status", sessionId });
      if (!session) kv.remove(storageKey);
      return session;
    },
  });
  const start = useMutation({
    mutationFn: async () => {
      await queryClient.cancelQueries({ queryKey });
      const session = await requestSandbox({ action: "start" });
      if (!session) throw new Error(SANDBOX_UNAVAILABLE);
      kv.set(storageKey, session.sessionId);
      return session;
    },
    onSuccess: (session) => queryClient.setQueryData(queryKey, session),
  });

  if (!availability.data) return null;
  const session = status.data;
  const url = session?.url;
  const busy = status.isFetching || start.isPending;
  const canStart = status.isSuccess && (!session || retryStatuses.has(session.status));
  return (
    <VerificationPanel
      title="Test overenia živosti"
      description="Bezplatný test Didit so simulovaným výsledkom. Použi iba testovacie údaje."
      status={
        busy
          ? "Načítavam…"
          : session
            ? (SANDBOX_STATES[session.status] ?? "Výsledok sa spracúva.")
            : ""
      }
      error={
        status.isError || start.isError
          ? SANDBOX_UNAVAILABLE
          : browser.failed
            ? "Didit sa nepodarilo otvoriť."
            : undefined
      }
    >
      {canStart && (
        <Action
          label="Spustiť test"
          disabled={busy}
          onPress={() => {
            browser.reset();
            start.mutate();
          }}
        />
      )}
      {url && <Action label="Otvoriť Didit" openLink onPress={() => void browser.open(url)} />}
      {(session || status.isError) && (
        <Action
          label="Skontrolovať výsledok"
          disabled={busy}
          onPress={() => {
            browser.reset();
            start.reset();
            void status.refetch();
          }}
        />
      )}
    </VerificationPanel>
  );
}
