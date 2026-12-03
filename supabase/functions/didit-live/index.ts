import { createClient } from "npm:@supabase/supabase-js@2.108.2";
import {
  clearDiditSession,
  diditConsentVersion,
  diditRequest,
  eraseDiditSession,
  withdrawDiditLiveness,
} from "../_shared/didit-liveness.ts";

const uuidPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const resumable = new Set(["Not Started", "In Progress", "Awaiting User"]);
const completed = new Set([
  "Approved",
  "Declined",
  "Expired",
  "Abandoned",
  "Kyc Expired",
  "In Review",
]);
const cooldownMs = 24 * 60 * 60 * 1000;
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers });
}

function hostedUrl(value: unknown) {
  if (typeof value !== "string") return;
  const url = URL.parse(value);
  if (
    url?.origin === "https://verify.didit.me" && !url.username && !url.password
  ) return url.href;
}

function view(row: { state: string; started_at: string } | null) {
  if (!row) return { state: "ready" };
  if (row.state === "verified") return { state: "verified" };
  if (row.state === "pending") return { state: "pending" };
  if (
    row.state === "starting" && Date.now() - Date.parse(row.started_at) < 20_000
  ) {
    return { state: "starting" };
  }
  const retryAt = Date.parse(row.started_at) + cooldownMs;
  return retryAt > Date.now()
    ? { state: "cooldown", retryAt: new Date(retryAt).toISOString() }
    : { state: "ready" };
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }
  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }
  const token = request.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)
    ?.[1];
  if (!token) return json({ error: "Unauthorized" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const key = Deno.env.get("DIDIT_LIVE_API_KEY");
  const workflow = Deno.env.get("DIDIT_LIVE_WORKFLOW_ID");
  if (!supabaseUrl || !supabaseKey || !key || !workflow) {
    return json({ state: "unavailable" });
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error: authError } = await supabase.auth.getUser(
      token,
    );
    if (authError || !user || user.is_anonymous) {
      return json({ error: "Unauthorized" }, 401);
    }
    const body = await request.json().catch(() => null);
    if (
      body?.action !== "start" && body?.action !== "status" &&
      body?.action !== "withdraw"
    ) {
      return json({ error: "Invalid action" }, 400);
    }
    if (body.action === "withdraw") {
      await withdrawDiditLiveness(supabase, user.id);
      return json({ state: "withdrawn" });
    }

    const { data: row, error } = await supabase.from("didit_liveness")
      .select("attempt_id, session_id, state, started_at")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw error;

    if (row?.session_id) {
      if (row.state !== "pending") {
        await clearDiditSession(supabase, row.attempt_id, row.session_id);
        return json(view(row));
      }
      const response = await diditRequest(key, `${row.session_id}/decision/`);
      if (!response.ok && response.status !== 404) {
        throw new Error("Didit decision unavailable");
      }
      const decision = response.ok ? await response.json() : null;
      if (
        decision && (
          decision.session_id !== row.session_id ||
          decision.vendor_data !== row.attempt_id ||
          decision.workflow_id !== workflow ||
          decision.environment !== "live" ||
          decision.sandbox_scenario
        )
      ) throw new Error("Didit decision does not match the live attempt");
      if (decision && !completed.has(decision.status)) {
        const url = resumable.has(decision.status)
          ? hostedUrl(decision.session_url)
          : undefined;
        return json({ state: "pending", url });
      }

      const verified = decision?.status === "Approved" &&
        decision.biometric_consent?.status === "given" &&
        Array.isArray(decision.liveness_checks) &&
        decision.liveness_checks.some((
          check: { method?: string; status?: string },
        ) => check?.method === "PASSIVE" && check?.status === "Approved");
      const state = verified ? "verified" : "unconfirmed";
      const { data: saved, error: saveError } = await supabase.from(
        "didit_liveness",
      )
        .update({ state })
        .eq("attempt_id", row.attempt_id)
        .eq("state", "pending")
        .select("state, started_at")
        .maybeSingle();
      if (saveError) throw saveError;
      await clearDiditSession(supabase, row.attempt_id, row.session_id);
      return json(saved ? view(saved) : { state: "withdrawn" });
    }

    const current = view(row);
    if (body.action === "status" || current.state !== "ready") {
      return json(current);
    }
    if (body.consentVersion !== diditConsentVersion) {
      return json({ error: "Consent required" }, 400);
    }
    const { data: attemptId, error: reserveError } = await supabase.rpc(
      "reserve_didit_liveness",
      { p_user_id: user.id },
    );
    if (reserveError) throw reserveError;
    if (!attemptId) return json({ state: "blocked" });

    const response = await diditRequest(key, "", {
      method: "POST",
      body: JSON.stringify({
        workflow_id: workflow,
        vendor_data: attemptId,
        language: "sk",
        session_expiration_time: 3600,
        biometric_consent: {
          given_at: new Date().toISOString(),
          text_version: diditConsentVersion,
        },
      }),
    });
    if (!response.ok) {
      // Didit rejected the creation before returning a link. A retry is still
      // subject to the same attempt limit so ambiguous failures cannot multiply sessions.
      return json({ state: "unavailable" });
    }
    const session = await response.json();
    const url = hostedUrl(session?.url);
    if (
      typeof session?.session_id !== "string" ||
      !uuidPattern.test(session.session_id)
    ) {
      throw new Error("Didit did not return a valid session");
    }
    if (
      !url || session.vendor_data !== attemptId ||
      session.workflow_id !== workflow
    ) {
      await eraseDiditSession(key, session.session_id);
      throw new Error("Didit returned a mismatched session");
    }
    const { data: saved, error: saveError } = await supabase.from(
      "didit_liveness",
    )
      .update({ state: "pending", session_id: session.session_id })
      .eq("attempt_id", attemptId)
      .eq("state", "starting")
      .select("attempt_id")
      .maybeSingle();
    if (saveError || !saved) {
      await eraseDiditSession(key, session.session_id);
      throw new Error("Didit session could not be saved");
    }
    return json({ state: "pending", url });
  } catch {
    return json({ error: "Verification unavailable" }, 503);
  }
});
