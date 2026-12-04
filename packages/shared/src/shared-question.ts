import type { SupabaseClient } from "@supabase/supabase-js";

export type SharedQuestion = {
  question: string;
  own_answer: string | null;
  partner_answer: string | null;
  skipped: boolean;
  required?: boolean;
  voice_required?: boolean;
  own_voice_path?: string | null;
  partner_voice_path?: string | null;
};

export const QUESTION_VOICE_MAX_SECONDS = 20;
export const QUESTION_VOICE_BUCKET = "question-voices";

export async function readSharedQuestionWithClient(
  client: SupabaseClient,
  matchId: string,
): Promise<SharedQuestion | null> {
  const { data, error } = await client.rpc("get_shared_conversation_question", {
    p_match_id: matchId,
  });
  if (error) throw error;
  return data as SharedQuestion | null;
}

export async function respondToSharedQuestionWithClient(
  client: SupabaseClient,
  matchId: string,
  answer: string | null,
) {
  const { data, error } = await client.rpc("respond_shared_conversation_question", {
    p_match_id: matchId,
    p_answer: answer,
  });
  if (error || !data) throw error ?? new Error("Shared question unavailable");
  return data as SharedQuestion;
}

export async function withdrawQuestionVoiceWithClient(
  client: SupabaseClient,
  matchId: string,
  path: string,
) {
  const updated = await respondToSharedQuestionWithClient(client, matchId, null);
  if (!updated.own_voice_path) {
    const { error } = await client.storage.from(QUESTION_VOICE_BUCKET).remove([path]);
    if (error) console.warn("[question voice] Could not remove a withdrawn recording", error);
  }
  return updated;
}

export async function signQuestionVoiceWithClient(client: SupabaseClient, path: string) {
  const { data, error } = await client.storage
    .from(QUESTION_VOICE_BUCKET)
    .createSignedUrl(path, 600);
  if (error || !data) throw error ?? new Error("Recording unavailable");
  return data.signedUrl;
}
