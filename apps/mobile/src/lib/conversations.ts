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
  userId: string,
): Promise<Record<string, string>> {
  if (!matchIds.length) return {};
  const { data: matches, error } = await supabase
    .from("matches")
    .select("id, user_p, user_q")
    .in("id", matchIds)
    .eq("status", "active")
    .eq("is_unlocked", true);
  if (error || !matches?.length) return {};

  const partnerIds = Array.from(
    new Set(matches.map((m) => (m.user_p === userId ? m.user_q : m.user_p))),
  );
  const pathEntries = await Promise.all(
    partnerIds.map(async (partnerId) => {
      const { data } = await supabase.rpc("list_shared_profile_video_paths", {
        p_owner: partnerId,
      });
      const first = ((data ?? []) as { path: string }[])
        .map(({ path }) => getOwnerStoragePath(path, partnerId))
        .find((path): path is string => path !== null);
      return [partnerId, first ?? null] as const;
    }),
  );

  const valid = pathEntries.filter((entry): entry is readonly [string, string] => Boolean(entry[1]));
  if (!valid.length) return {};

  const { data: signed, error: signError } = await supabase.storage
    .from("media-snippets")
    .createSignedUrls(
      valid.map(([, path]) => path),
      3600,
    );
  if (signError || !signed) return {};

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
