import {
  fetchConversationPartnersWithClient,
  fetchSharedProfileVideosWithClient,
  getOwnerStoragePath,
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

export async function fetchUnlockedConversationVideos(
  matchIds: string[],
): Promise<Record<string, string>> {
  if (!matchIds.length) return {};
  const { data, error } = await supabase.rpc("inbox_video_covers", { p_match_ids: matchIds });
  if (error) throw error;
  const valid: [string, string][] = [];
  for (const row of data ?? []) {
    const path = getOwnerStoragePath(row.path, row.partner_id);
    if (path) valid.push([row.partner_id, path]);
  }
  if (!valid.length) return {};

  const { data: signed, error: signError } = await supabase.storage
    .from("media-snippets")
    .createSignedUrls(
      valid.map(([, path]) => path),
      3600,
    );
  if (signError) throw signError;
  if (!signed) return {};

  const byPath = new Map<string, string>();
  for (const item of signed) {
    if (item.path && item.signedUrl) byPath.set(item.path, item.signedUrl);
  }

  const urlsByPartner: Record<string, string> = {};
  for (const [partnerId, path] of valid) {
    const signedUrl = byPath.get(path);
    if (signedUrl) urlsByPartner[partnerId] = signedUrl;
  }
  return urlsByPartner;
}
