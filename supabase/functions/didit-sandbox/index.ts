import { createClient } from "npm:@supabase/supabase-js@2.108.2";

const diditEndpoint = "https://verification.didit.me/v3/session/";
const workflowId = "f25c6c84-1343-4247-90d4-1a569fbbc1c7";
const sessionIdPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const resumableStatuses = new Set([
  "Not Started",
  "In Progress",
  "Awaiting User",
]);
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

function hostedUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  const url = URL.parse(value);
  if (
    url?.origin === "https://verify.didit.me" && !url.username && !url.password
  ) {
    return url.href;
  }
}

async function getVendorData(key: string, userId: string) {
  const encoder = new TextEncoder();
  const signingKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign(
    "HMAC",
    signingKey,
    encoder.encode(`antidote-didit-sandbox:${userId}`),
  );
  return Array.from(
    new Uint8Array(digest),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");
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
  const supabaseKey = Deno.env.get("SUPABASE_ANON_KEY");
  const diditKey = Deno.env.get("DIDIT_SANDBOX_API_KEY");
  const testers = (Deno.env.get("DIDIT_SANDBOX_TESTER_IDS") ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  if (!supabaseUrl || !supabaseKey || !diditKey || testers.length === 0) {
    return json({ error: "Sandbox unavailable" }, 503);
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user || user.is_anonymous) {
    return json({ error: "Unauthorized" }, 401);
  }
  if (!testers.includes(user.id)) {
    return json({ error: "Sandbox unavailable" }, 403);
  }

  const body = await request.json().catch(() => null);
  if (body?.action === "availability") return json({ enabled: true });
  if (body?.action !== "start" && body?.action !== "status") {
    return json({ error: "Invalid action" }, 400);
  }
  const isStart = body.action === "start";
  if (
    !isStart &&
    (typeof body.sessionId !== "string" ||
      !sessionIdPattern.test(body.sessionId))
  ) {
    return json({ error: "Invalid session" }, 400);
  }

  try {
    const vendorData = await getVendorData(diditKey, user.id);
    const endpoint = isStart
      ? diditEndpoint
      : `${diditEndpoint}${body.sessionId}/decision/`;
    const response = await fetch(endpoint, {
      method: isStart ? "POST" : "GET",
      headers: { "x-api-key": diditKey, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(10_000),
      // Didit rejects sandbox_scenario on live applications.
      body: isStart
        ? JSON.stringify({
          workflow_id: workflowId,
          vendor_data: vendorData,
          sandbox_scenario: "approve",
          language: "sk",
        })
        : undefined,
    });
    if (!isStart && response.status === 404) {
      return json({ error: "Session not found" }, 404);
    }
    if (!response.ok) return json({ error: "Sandbox unavailable" }, 502);

    const session = await response.json();
    if (
      session?.vendor_data !== vendorData ||
      session.workflow_id !== workflowId ||
      (!isStart &&
        (session.session_id !== body.sessionId ||
          session.sandbox_scenario !== "approve"))
    ) {
      return json({ error: "Session not found" }, 404);
    }
    if (
      typeof session.session_id !== "string" ||
      !sessionIdPattern.test(session.session_id) ||
      typeof session.status !== "string"
    ) {
      return json({ error: "Invalid sandbox response" }, 502);
    }
    const url = resumableStatuses.has(session.status)
      ? hostedUrl(isStart ? session.url : session.session_url)
      : undefined;
    if (isStart && !url) {
      return json({ error: "Invalid sandbox response" }, 502);
    }

    return json({ sessionId: session.session_id, status: session.status, url });
  } catch {
    return json({ error: "Sandbox unavailable" }, 502);
  }
});
