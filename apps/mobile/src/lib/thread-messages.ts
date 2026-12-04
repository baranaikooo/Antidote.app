import type { ChatMessage } from "@antidote/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { fetchChatMessages, supabase, type ChatMessageCursor } from "./supabase";

function compareMessages(a: ChatMessage, b: ChatMessage) {
  if (a.ts !== b.ts) return a.ts - b.ts;
  if (a.createdAt && b.createdAt && a.createdAt !== b.createdAt) {
    return a.createdAt < b.createdAt ? -1 : 1;
  }
  return a.id.localeCompare(b.id);
}

export function mergeThreadMessages(previous: ChatMessage[], incoming: ChatMessage[]) {
  const byId = new Map(previous.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort(compareMessages);
}

export function useThreadMessages(matchId: string, userId: string, enabled: boolean) {
  const queryClient = useQueryClient();
  const historyLock = useRef(false);
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [historyCursor, setHistoryCursor] = useState<ChatMessageCursor | null>();
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderFailed, setOlderFailed] = useState(false);
  const queryKey = ["thread-messages", matchId, userId] as const;

  const recent = useQuery({
    queryKey,
    enabled,
    queryFn: async ({ signal }) => {
      const previous = queryClient.getQueryData<{
        messages: ChatMessage[];
        olderCursor: ChatMessageCursor | null;
      }>(queryKey);
      const marker = previous?.messages.at(-1);
      const newest = await fetchChatMessages(matchId, userId);
      const incoming = [...newest.messages];
      let page = newest;
      // Fill the gap if realtime missed more than one page while the app was offline.
      while (
        marker &&
        page.olderCursor &&
        page.messages[0] &&
        compareMessages(page.messages[0], marker) > 0
      ) {
        if (signal.aborted) throw new Error("Chat refresh canceled");
        page = await fetchChatMessages(matchId, userId, page.olderCursor);
        incoming.push(...page.messages);
      }
      return {
        messages: mergeThreadMessages(previous?.messages ?? [], incoming),
        olderCursor: previous ? previous.olderCursor : newest.olderCursor,
      };
    },
  });
  const olderCursor = historyCursor === undefined ? recent.data?.olderCursor : historyCursor;
  const recentMessages = recent.data?.messages;
  const messages = useMemo(
    () => mergeThreadMessages(history, recentMessages ?? []),
    [history, recentMessages],
  );

  const refresh = useCallback(() => {
    const key = ["thread-messages", matchId, userId] as const;
    // Cancel the initial fetch too, since its snapshot may predate the realtime event.
    void queryClient.cancelQueries({ queryKey: key }).then(() => {
      void queryClient.invalidateQueries({ queryKey: key });
    });
  }, [matchId, queryClient, userId]);

  useEffect(() => {
    if (!matchId || !userId) return;
    const refreshStatus = () => {
      void queryClient.invalidateQueries({ queryKey: ["thread-status", matchId, userId] });
      void queryClient.invalidateQueries({ queryKey: ["shared-question", matchId, userId] });
    };
    const channel = supabase
      .channel(`thread:${matchId}:${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `match_id=eq.${matchId}` },
        () => {
          refresh();
          void queryClient.invalidateQueries({ queryKey: ["inbox", userId] });
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "matches", filter: `id=eq.${matchId}` },
        refreshStatus,
      )
      .subscribe((state) => {
        if (state !== "SUBSCRIBED") return;
        refreshStatus();
        refresh();
      });
    const appState = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      refreshStatus();
      refresh();
    });
    return () => {
      appState.remove();
      void supabase.removeChannel(channel);
    };
  }, [matchId, queryClient, refresh, userId]);

  async function loadOlder() {
    if (!olderCursor || historyLock.current) return;
    historyLock.current = true;
    setLoadingOlder(true);
    setOlderFailed(false);
    try {
      const page = await fetchChatMessages(matchId, userId, olderCursor);
      setHistory((previous) => mergeThreadMessages(previous, page.messages));
      setHistoryCursor(page.olderCursor);
    } catch {
      setOlderFailed(true);
    } finally {
      historyLock.current = false;
      setLoadingOlder(false);
    }
  }

  return {
    messages,
    loading: recent.isLoading,
    failed: recent.isError,
    olderCursor,
    loadingOlder,
    olderFailed,
    loadOlder,
    refresh,
  };
}
