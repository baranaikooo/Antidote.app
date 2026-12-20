import {
  readSharedQuestionWithClient,
  respondToSharedQuestionWithClient,
  signQuestionVoiceWithClient,
  withdrawQuestionVoiceWithClient,
} from "@antidote/shared/shared-question";
import { submitQuestionVoiceFile, supabase } from "./supabase";

export {
  localizeSharedQuestion,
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

export function submitQuestionVoice(
  matchId: string,
  userId: string,
  id: string,
  fileUri: string,
) {
  return submitQuestionVoiceFile(matchId, userId, id, fileUri);
}

export function withdrawQuestionVoice(matchId: string, path: string) {
  return withdrawQuestionVoiceWithClient(supabase, matchId, path);
}

export function signQuestionVoice(path: string) {
  return signQuestionVoiceWithClient(supabase, path);
}
