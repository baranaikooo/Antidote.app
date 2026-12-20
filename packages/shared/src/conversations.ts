import type { SupabaseClient } from "@supabase/supabase-js";
import { pickLocaleText, type AppLocale } from "./locale";

export { REFLECTION_MAX_LENGTH, REFLECTION_QUESTION } from "./profile-customization";

export const REPORT_REASONS = {
  harassment: "Obťažovanie alebo nevhodné správanie",
  spam: "Spam alebo falošný profil",
  other: "Iný dôvod",
} as const;

export function getReportReasons(locale: AppLocale = "sk"): Record<ReportReason, string> {
  return {
    harassment: pickLocaleText(
      locale,
      REPORT_REASONS.harassment,
      "Obtěžování nebo nevhodné chování",
      "Harassment or inappropriate behavior",
    ),
    spam: pickLocaleText(
      locale,
      REPORT_REASONS.spam,
      "Spam nebo falešný profil",
      "Spam or fake profile",
    ),
    other: pickLocaleText(locale, REPORT_REASONS.other, "Jiný důvod", "Other reason"),
  };
}

export type ReportReason = keyof typeof REPORT_REASONS;
export type ConversationChoice = "share" | "withdraw" | "close" | ReportReason;

export type ConversationStatus = {
  status: "active" | "deleted";
  is_unlocked: boolean;
  consent_pending: boolean;
};

export type ConversationPartner = {
  id: string;
  name: string;
  age: number;
  city: string;
  top_priority: string | null;
  shared_reflection: string | null;
  liveness_verified?: boolean;
};

export async function fetchConversationPartnersWithClient(
  client: SupabaseClient,
  ids: string[],
): Promise<ConversationPartner[]> {
  if (!ids.length) return [];
  const { data, error } = await client.rpc("get_conversation_partners", { partner_ids: ids });
  if (error) throw error;
  return data ?? [];
}

export async function readConversationStatusWithClient(
  client: SupabaseClient,
  matchId: string,
  userId: string,
): Promise<ConversationStatus> {
  const [match, ownVote] = await Promise.all([
    client.from("matches").select("status, is_unlocked").eq("id", matchId).single(),
    client
      .from("blind_votes")
      .select("vote")
      .eq("match_id", matchId)
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  if (match.error || ownVote.error) throw match.error ?? ownVote.error;
  return {
    status: match.data.status,
    is_unlocked: match.data.status === "active" && match.data.is_unlocked,
    consent_pending:
      match.data.status === "active" && !match.data.is_unlocked && ownVote.data?.vote === "unlock",
  };
}

export async function setConversationChoiceWithClient(
  client: SupabaseClient,
  matchId: string,
  choice: ConversationChoice,
): Promise<ConversationStatus> {
  const { data, error } = await client
    .rpc("set_conversation_choice", {
      p_match_id: matchId,
      p_choice: choice,
    })
    .single();
  if (error) throw error;
  return data as ConversationStatus;
}

export async function reportDiscoveredProfileWithClient(
  client: SupabaseClient,
  targetId: string,
  reason: ReportReason,
): Promise<void> {
  const { error } = await client.rpc("report_discovered_profile", {
    p_target_id: targetId,
    p_reason: reason,
  });
  if (error) throw error;
}

export function getOwnerStoragePath(raw: string, ownerId: string): string | null {
  try {
    const decoded = decodeURIComponent(raw);
    return decoded.startsWith(ownerId + "/") && !decoded.includes("..") ? decoded : null;
  } catch {
    return null;
  }
}

export async function fetchSharedProfileVideosWithClient(
  client: SupabaseClient,
  ownerId: string,
): Promise<string[]> {
  const { data, error } = await client.rpc("list_shared_profile_video_paths", {
    p_owner: ownerId,
  });
  if (error) throw error;
  const paths = ((data ?? []) as { path: string }[])
    .map(({ path: objectPath }) => getOwnerStoragePath(objectPath, ownerId))
    .filter((path): path is string => path !== null);
  if (!paths.length) return [];

  const { data: signed, error: signError } = await client.storage
    .from("media-snippets")
    .createSignedUrls(paths, 3600);
  if (signError || !signed) return [];

  const byPath = new Map<string, string>();
  for (const item of signed) {
    if (item.path && item.signedUrl) {
      byPath.set(item.path, item.signedUrl);
    }
  }
  return paths.map((path) => byPath.get(path)).filter((url): url is string => Boolean(url));
}
