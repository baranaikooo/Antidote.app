import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

const REQUIRED_STEPS = ["center", "turn_right", "turn_left"] as const;
const MIN_DURATION_MS = 1000;
const MAX_DURATION_MS = 60000;
const MIN_VIDEO_BYTES = 1024;

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: corsHeaders });
}

serve(async (req) => {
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

    const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: existingProfile } = await serviceClient
      .from("profiles")
      .select("liveness_verified")
      .eq("id", user.id)
      .maybeSingle();

    if (existingProfile?.liveness_verified) {
      return json({ status: "ok", user_id: user.id, liveness_verified: true });
    }

    const body = await req.json().catch(() => null);
    const storagePath = typeof body?.storage_path === "string" ? body.storage_path.trim() : "";
    const durationMs = typeof body?.duration_ms === "number" ? body.duration_ms : NaN;
    const challengeSteps = Array.isArray(body?.challenge_steps)
      ? body.challenge_steps.filter((step: unknown): step is string => typeof step === "string")
      : [];

    const expectedPrefix = `${user.id}/liveness_`;
    if (
      !storagePath.startsWith(expectedPrefix) ||
      storagePath.includes("..") ||
      !/^[a-f0-9-]+\/liveness_[0-9]+_[a-f0-9-]+\.(webm|mp4|mov)$/i.test(storagePath)
    ) {
      return json({ error: "Missing or invalid liveness recording" }, 400);
    }

    if (
      !Number.isFinite(durationMs) ||
      durationMs < MIN_DURATION_MS ||
      durationMs > MAX_DURATION_MS ||
      !REQUIRED_STEPS.every((step) => challengeSteps.includes(step))
    ) {
      return json({ error: "Incomplete liveness challenge" }, 400);
    }

    const fileName = storagePath.slice(user.id.length + 1);
    const { data: objects, error: listError } = await serviceClient.storage
      .from("media-snippets")
      .list(user.id, { search: fileName, limit: 5 });

    const uploadedFile = objects?.find((item) => item.name === fileName);
    const fileSize = Number(uploadedFile?.metadata?.size ?? 0);
    const mimeType = String(uploadedFile?.metadata?.mimetype ?? "");
    if (
      listError ||
      !uploadedFile ||
      fileSize < MIN_VIDEO_BYTES ||
      (mimeType && !mimeType.startsWith("video/"))
    ) {
      return json({ error: "Liveness recording could not be verified" }, 400);
    }

    const { error: updateError } = await serviceClient
      .from("profiles")
      .update({
        liveness_verified: true,
        verified_at: new Date().toISOString(),
      })
      .eq("id", user.id);

    if (updateError) {
      console.error("[verify-liveness] Profile update failed:", updateError.code);
      return json({ error: "Failed to record verification" }, 500);
    }

    await serviceClient.storage.from("media-snippets").remove([storagePath]).catch(() => {});

    try {
      await serviceClient.auth.admin.updateUserById(user.id, {
        user_metadata: { liveness_verified: true },
      });
    } catch (metaErr) {
      console.warn("[verify-liveness] Could not update auth metadata:", metaErr);
    }

    return json({
      status: "ok",
      message: "Liveness verification successfully recorded.",
      user_id: user.id,
      liveness_verified: true,
    });
  } catch (err) {
    console.error("[verify-liveness] Internal error:", err);
    return json({ error: "Internal server error" }, 500);
  }
});
