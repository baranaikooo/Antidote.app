import { supabase } from "./supabase";

export { REFLECTION_MAX_LENGTH, REFLECTION_QUESTION } from "./profile-customization";
export const REPORT_REASONS = {
  harassment: "Obťažovanie alebo nevhodné správanie",
  spam: "Spam alebo falošný profil",
  other: "Iný dôvod",
} as const;

type ReportReason = keyof typeof REPORT_REASONS;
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
};

export async function fetchConversationPartners(ids: string[]): Promise<ConversationPartner[]> {
  if (!ids.length) return [];
  const { data, error } = await supabase.rpc("get_conversation_partners", { partner_ids: ids });
  if (error) throw error;
  return data ?? [];
}

export async function readConversationStatus(
  matchId: string,
  userId: string,
): Promise<ConversationStatus> {
  const [match, ownVote] = await Promise.all([
    supabase.from("matches").select("status, is_unlocked").eq("id", matchId).single(),
    supabase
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

export async function setConversationChoice(
  matchId: string,
  choice: ConversationChoice,
): Promise<ConversationStatus> {
  const { data, error } = await supabase
    .rpc("set_conversation_choice", {
      p_match_id: matchId,
      p_choice: choice,
    })
    .single();
  if (error) throw error;
  return data as ConversationStatus;
}

export async function fetchSharedProfileVideos(ownerId: string): Promise<string[]> {
  const { data, error } = await supabase.rpc("list_shared_profile_video_paths", {
    p_owner: ownerId,
  });
  if (error) throw error;
  const paths = ((data ?? []) as { path: string }[])
    .map(({ path: objectPath }) => getOwnerStoragePath(objectPath, ownerId))
    .filter((path): path is string => path !== null);
  if (!paths.length) return [];

  const { data: signed, error: signError } = await supabase.storage
    .from("media-snippets")
    .createSignedUrls(paths, 300);
  if (signError || !signed) return [];

  const byPath = new Map(
    signed
      .filter((item): item is { error: string | null; path: string | null; signedUrl: string } =>
        Boolean(item.path && item.signedUrl),
      )
      .map((item) => [item.path!, item.signedUrl]),
  );
  return paths.map((path) => byPath.get(path)).filter((url): url is string => Boolean(url));
}

function getOwnerStoragePath(raw: string, ownerId: string): string | null {
  try {
    const decoded = decodeURIComponent(raw);
    return decoded.startsWith(ownerId + "/") && !decoded.includes("..") ? decoded : null;
  } catch {
    return null;
  }
}
