import type { SupabaseClient } from "npm:@supabase/supabase-js@2.108.2";

export const diditEndpoint = "https://verification.didit.me/v3/session/";
export const diditConsentVersion = "antidote-selfie-2026-12-03";

export async function diditRequest(
  key: string,
  path: string,
  init?: RequestInit,
) {
  return await fetch(diditEndpoint + path, {
    ...init,
    headers: { "x-api-key": key, "Content-Type": "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
}

export async function eraseDiditSession(key: string, sessionId: string) {
  const response = await diditRequest(key, `${sessionId}/delete/`, {
    method: "DELETE",
    body: JSON.stringify({ deletion_instruction: "privacy_erasure" }),
  });
  if (!response.ok && response.status !== 404) {
    throw new Error("Didit erasure failed");
  }
}

export async function withdrawDiditLiveness(
  supabase: SupabaseClient,
  userId: string,
) {
  const { data: row, error } = await supabase.from("didit_liveness")
    .update({ state: "withdrawn" })
    .eq("user_id", userId)
    .select("attempt_id, session_id")
    .maybeSingle();
  if (error) throw error;
  if (!row?.session_id) return;
  await clearDiditSession(supabase, row.attempt_id, row.session_id);
}

export async function clearDiditSession(
  supabase: SupabaseClient,
  attemptId: string,
  sessionId: string,
) {
  const key = Deno.env.get("DIDIT_LIVE_API_KEY");
  if (!key) throw new Error("Didit key unavailable");
  await eraseDiditSession(key, sessionId);
  const { error } = await supabase.from("didit_liveness")
    .update({ session_id: null })
    .eq("attempt_id", attemptId)
    .eq("session_id", sessionId);
  if (error) throw error;
}
