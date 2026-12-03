import { createClient } from "npm:@supabase/supabase-js@2.108.2";
import { withdrawDiditLiveness } from "../_shared/didit-liveness.ts";
import { deleteAccountMedia } from "./cleanup.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: corsHeaders });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const token = request.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return json({ error: "Unauthorized" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json({ error: "Service unavailable" }, 503);

  try {
    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (error || !user) return json({ error: "Unauthorized" }, 401);

    const caller = { p_user_id: user.id };
    await deleteAccountMedia(
      async () => {
        const { data, error } = await supabase.rpc("account_deletion_batch", caller);
        if (error) throw error;
        return data;
      },
      async (bucket, paths) => {
        const { error } = await supabase.storage.from(bucket).remove(paths);
        if (error) throw error;
      },
      async () => {
        await withdrawDiditLiveness(supabase, user.id);
        const { error } = await supabase.rpc("finish_account_deletion", caller);
        if (error) throw error;
      },
    );
    return json({ deleted: true });
  } catch {
    return json({ error: "Account deletion could not finish. Retry to remove remaining data." }, 503);
  }
});
