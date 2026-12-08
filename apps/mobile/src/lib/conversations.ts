import {
  fetchConversationPartnersWithClient,
  fetchSharedProfileVideosWithClient,
  readConversationStatusWithClient,
  reportDiscoveredProfileWithClient,
  setConversationChoiceWithClient,
  type ConversationChoice,
  type ReportReason,
} from "@antidote/shared/conversations";
import { supabase } from "./supabase";

export {
  REFLECTION_MAX_LENGTH,
  REFLECTION_QUESTION,
  REPORT_REASONS,
  type ConversationChoice,
  type ConversationPartner,
  type ConversationStatus,
  type ReportReason,
} from "@antidote/shared/conversations";

export function fetchConversationPartners(ids: string[]) {
  return fetchConversationPartnersWithClient(supabase, ids);
}

export function readConversationStatus(matchId: string, userId: string) {
  return readConversationStatusWithClient(supabase, matchId, userId);
}

export function setConversationChoice(matchId: string, choice: ConversationChoice) {
  return setConversationChoiceWithClient(supabase, matchId, choice);
}

export function reportDiscoveredProfile(targetId: string, reason: ReportReason) {
  return reportDiscoveredProfileWithClient(supabase, targetId, reason);
}

export function fetchSharedProfileVideos(ownerId: string) {
  return fetchSharedProfileVideosWithClient(supabase, ownerId);
}
