import {
  QUESTION_VOICE_BUCKET,
  readSharedQuestionWithClient,
  respondToSharedQuestionWithClient,
  signQuestionVoiceWithClient,
  withdrawQuestionVoiceWithClient,
} from "@antidote/shared/shared-question";
import { supabase } from "./supabase";

export {
  QUESTION_VOICE_BUCKET,
  QUESTION_VOICE_MAX_SECONDS,
  type SharedQuestion,
} from "@antidote/shared/shared-question";

export function readSharedQuestion(matchId: string) {
  return readSharedQuestionWithClient(supabase, matchId);
}

export function respondToSharedQuestion(matchId: string, answer: string | null) {
  return respondToSharedQuestionWithClient(supabase, matchId, answer);
}

export async function submitQuestionVoice(matchId: string, userId: string, id: string, blob: Blob) {
  const path = `${userId}/${matchId}_${id}`;
  const contentType = (blob.type || "audio/webm").split(";")[0].trim() || "audio/webm";
  const { error } = await supabase.storage.from(QUESTION_VOICE_BUCKET).upload(path, blob, {
    contentType,
    upsert: false,
  });
  if (error && String(error.statusCode) !== "409") {
    // The previous attempt may have saved the answer even if its response was lost.
    const saved = await readSharedQuestion(matchId);
    if (saved?.own_voice_path === path) return saved;
    throw error;
  }
  const updated = await respondToSharedQuestion(matchId, path);
  if (updated.own_voice_path !== path) {
    void supabase.storage.from(QUESTION_VOICE_BUCKET).remove([path]);
  }
  return updated;
}

export function withdrawQuestionVoice(matchId: string, path: string) {
  return withdrawQuestionVoiceWithClient(supabase, matchId, path);
}

export function signQuestionVoice(path: string) {
  return signQuestionVoiceWithClient(supabase, path);
}
