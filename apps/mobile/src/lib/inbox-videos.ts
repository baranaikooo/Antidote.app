import { useQuery } from "@tanstack/react-query";
import { fetchUnlockedConversationVideos } from "./conversations";
import type { InboxConversation } from "./conversation-inbox";

export function useInboxVideos(viewerId: string | undefined, conversations: InboxConversation[] = []) {
  const matchIds = conversations.map((item) => item.id).sort();
  return useQuery({
    queryKey: ["inbox-unlocked-videos", viewerId, matchIds],
    enabled: Boolean(viewerId && matchIds.length),
    queryFn: () => fetchUnlockedConversationVideos(matchIds, viewerId!),
    staleTime: 15 * 60_000,
    gcTime: 30 * 60_000,
  });
}
