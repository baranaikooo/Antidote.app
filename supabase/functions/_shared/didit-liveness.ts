import type { SupabaseClient } from "npm:@supabase/supabase-js@2.108.2";

export const diditEndpoint = "https://verification.didit.me/v3/session/";
export const diditConsentVersion = "antidote-selfie-2026-12-03";
const defaultErasureRetryDelaysMs = [250, 500];

export async function diditRequest(
  key: string,
  path: string,
  init?: RequestInit,
  fetchFn: typeof fetch = fetch,
) {
  return await fetchFn(diditEndpoint + path, {
    ...init,
    headers: { "x-api-key": key, "Content-Type": "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
}

export async function eraseDiditSession(
  key: string,
  sessionId: string,
  fetchFn: typeof fetch = fetch,
  retryDelaysMs: readonly number[] = defaultErasureRetryDelaysMs,
) {
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
    let response: Response;
    try {
      response = await diditRequest(
        key,
        `${sessionId}/delete/`,
        {
          method: "DELETE",
          body: JSON.stringify({ deletion_instruction: "privacy_erasure" }),
        },
        fetchFn,
      );
    } catch {
      if (attempt === retryDelaysMs.length) {
        throw new Error("Didit erasure failed");
      }
      await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
      continue;
    }

    if (response.ok || response.status === 404) return;
    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable || attempt === retryDelaysMs.length) {
      throw new Error("Didit erasure failed");
    }
    await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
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
