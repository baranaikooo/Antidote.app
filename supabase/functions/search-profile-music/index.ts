import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.2";
import { searchProfileMusicTracks } from "./search.ts";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

const json = (body: unknown, status = 200) => Response.json(body, { status, headers });

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return json({ error: "Unauthorized" }, 401);

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { autoRefreshToken: false, persistSession: false } },
    );
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) return json({ error: "Unauthorized" }, 401);

    const input = await request.json().catch(() => null);
    const query = typeof input?.query === "string" ? input.query.trim() : "";
    if (query.length < 2 || query.length > 200) {
      return json({ error: "Invalid search" }, 400);
    }

    const { data: allowed, error: quotaError } = await supabase.rpc(
      "reserve_profile_music_search",
      { p_user_id: data.user.id },
    );
    if (quotaError) return json({ error: "Search unavailable" }, 503);
    if (!allowed) return json({ error: "Too many searches" }, 429);

    const { tracks, spotifyNotFound } = await searchProfileMusicTracks(query);
    if (spotifyNotFound) return json({ error: "Track not found" }, 404);

    return json({ tracks });
  } catch {
    return json({ error: "Search unavailable" }, 503);
  }
});
