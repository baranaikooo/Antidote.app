import { createClient } from "npm:@supabase/supabase-js@2.108.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

const VALID_STYLES = new Set(["Secure", "Anxious", "Avoidant", "Fearful"]);
const VALID_PRIORITIES = new Set(["rodina", "kariera", "stabilita", "kreativita", "sloboda"]);

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: corsHeaders });
}

function unitFloat(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) {
    return null;
  }
  return value;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
      return json({ error: "Service unavailable" }, 503);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return json({ error: "Unauthorized" }, 401);
    }

    const token = authHeader.replace("Bearer ", "").trim();
    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const {
      data: { user },
      error: userError,
    } = await authClient.auth.getUser(token);
    if (userError || !user) {
      return json({ error: "Unauthorized" }, 401);
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return json({ error: "Invalid payload" }, 400);
    }
    // Older clients send this placeholder while saving an unfinished profile.
    if (body.top_priority === "") {
      return json({ status: "skipped" });
    }

    const attachmentStyle =
      typeof body.attachment_style === "string" && VALID_STYLES.has(body.attachment_style)
        ? body.attachment_style
        : null;
    const topPriority =
      typeof body.top_priority === "string" && VALID_PRIORITIES.has(body.top_priority)
        ? body.top_priority
        : null;
    const cognitiveDepth = unitFloat(body.cognitive_depth);
    const conscientiousness = unitFloat(body.conscientiousness);
    const extraversion = unitFloat(body.extraversion);
    const avgLatency =
      typeof body.avg_response_time === "number" &&
      Number.isFinite(body.avg_response_time) &&
      body.avg_response_time >= 0
        ? Math.min(600, body.avg_response_time)
        : 0;
    const hesitated = typeof body.hesitated === "boolean" ? body.hesitated : undefined;

    if (body.attachment_style !== undefined && attachmentStyle === null) {
      return json({ error: "Invalid attachment style" }, 400);
    }
    if (body.top_priority !== undefined && topPriority === null) {
      return json({ error: "Invalid top priority" }, 400);
    }
    if (
      (body.cognitive_depth !== undefined && cognitiveDepth === null) ||
      (body.conscientiousness !== undefined && conscientiousness === null) ||
      (body.extraversion !== undefined && extraversion === null)
    ) {
      return json({ error: "Invalid psychometric scores" }, 400);
    }

    const primaryMarker = (attachmentStyle || "UNTESTED").toUpperCase();
    const evScore = extraversion !== null ? extraversion * 100 : 50;

    const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: ledgerData, error: ledgerError } = await serviceClient
      .from("psychometric_ledger")
      .upsert(
        {
          user_id: user.id,
          primary_marker: primaryMarker,
          avg_decision_latency: avgLatency,
          ev_score: evScore,
        },
        { onConflict: "user_id" },
      )
      .select()
      .single();

    if (ledgerError) {
      console.error("[submit-psychometrics] Ledger upsert failed:", ledgerError.code);
      return json({ error: "Failed to update psychometric ledger" }, 500);
    }

    const profileUpdates: Record<string, unknown> = {};
    if (attachmentStyle !== null) profileUpdates.attachment_style = attachmentStyle;
    if (body.avg_response_time !== undefined) profileUpdates.avg_response_time = avgLatency;
    if (extraversion !== null) profileUpdates.extraversion = extraversion;
    if (cognitiveDepth !== null) profileUpdates.cognitive_depth = cognitiveDepth;
    if (conscientiousness !== null) profileUpdates.conscientiousness = conscientiousness;
    if (hesitated !== undefined) profileUpdates.hesitated = hesitated;
    if (topPriority !== null) profileUpdates.top_priority = topPriority;
    if (cognitiveDepth !== null && conscientiousness !== null) {
      profileUpdates.similarity_vector = `[${cognitiveDepth},${conscientiousness}]`;
    }

    if (Object.keys(profileUpdates).length > 0) {
      const { error: profileError } = await serviceClient
        .from("profiles")
        .update(profileUpdates)
        .eq("id", user.id);

      if (profileError) {
        console.error("[submit-psychometrics] Profile update failed:", profileError.code);
        return json({ error: "Failed to update profile psychometrics" }, 500);
      }
    }

    return json({
      status: "ok",
      message: "Psychometrics recorded in ledger successfully.",
      user_id: user.id,
      ledger: ledgerData,
    });
  } catch (err) {
    console.error("[submit-psychometrics] Internal error:", err);
    return json({ error: "Internal server error" }, 500);
  }
});
