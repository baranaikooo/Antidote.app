import type { ChatMessage } from "@antidote/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { fetchChatMessages, supabase, type ChatMessageCursor, type ThreadMessage } from "./supabase";

function compareMessages(a: ChatMessage, b: ChatMessage) {
  if (a.ts !== b.ts) return a.ts - b.ts;
  if (a.createdAt && b.createdAt && a.createdAt !== b.createdAt) {
    return a.createdAt < b.createdAt ? -1 : 1;
  }
  return a.id.localeCompare(b.id);
}

export function mergeThreadMessages(previous: ThreadMessage[], incoming: ThreadMessage[]) {
  const byId = new Map(previous.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort(compareMessages);
}

export function useThreadMessages(matchId: string, userId: string, enabled: boolean) {
  const queryClient = useQueryClient();
  const scheduleRefresh = useRef<(() => void) | null>(null);
  const historyLock = useRef(false);
  const [history, setHistory] = useState<ThreadMessage[]>([]);
  const [historyCursor, setHistoryCursor] = useState<ChatMessageCursor | null>();
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderFailed, setOlderFailed] = useState(false);
  const queryKey = ["thread-messages", matchId, userId] as const;

  const recent = useQuery({
    queryKey,
    enabled,
    refetchOnMount: "always",
    queryFn: async ({ signal }) => {
      const previous = queryClient.getQueryData<{
        messages: ThreadMessage[];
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
        olderCursor: previous?.messages.length ? previous.olderCursor : newest.olderCursor,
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
    scheduleRefresh.current?.();
  }, []);

  useEffect(() => {
    if (!matchId || !userId) return;
    const key = ["thread-messages", matchId, userId] as const;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active = true;
    let refreshing = false;
    let needsRefresh = false;

    function enqueueRefresh() {
      needsRefresh = true;
      if (!active || timer || refreshing) return;
      timer = setTimeout(async () => {
        timer = undefined;
        refreshing = true;
        // A query already in flight may have taken its snapshot before the event.
        needsRefresh = queryClient.getQueryState(key)?.fetchStatus === "fetching";
        try {
          await queryClient.invalidateQueries({ queryKey: key }, { cancelRefetch: false });
        } finally {
          refreshing = false;
          if (needsRefresh) enqueueRefresh();
        }
      }, 100);
    }

    scheduleRefresh.current = enqueueRefresh;
    const refreshStatus = () => {
      void queryClient.invalidateQueries({ queryKey: ["thread-status", matchId, userId] });
      void queryClient.invalidateQueries({ queryKey: ["shared-question", matchId, userId] });
      void queryClient.invalidateQueries({ queryKey: ["inbox", userId] });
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
        { event: "*", schema: "public", table: "message_reactions" },
        () => {
          refresh();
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
      active = false;
      clearTimeout(timer);
      scheduleRefresh.current = null;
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

export type ThreadActivity = "typing" | "recording" | null;

export function useThreadPresence(matchId: string, userId: string, enabled: boolean) {
  const [partnerActivity, setPartnerActivity] = useState<ThreadActivity>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const clearTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastBroadcast = useRef<{ kind: ThreadActivity; at: number }>({ kind: null, at: 0 });

  useEffect(() => {
    if (!enabled || !matchId || !userId) {
      setPartnerActivity(null);
      return;
    }
    const channel = supabase.channel(`thread-presence:${matchId}`);
    channelRef.current = channel;
    channel
      .on("broadcast", { event: "activity" }, ({ payload }) => {
        if (!payload || payload.userId === userId) return;
        const kind =
          payload.kind === "typing" || payload.kind === "recording" ? payload.kind : null;
        clearTimeout(clearTimer.current);
        setPartnerActivity(kind);
        if (kind) {
          clearTimer.current = setTimeout(() => setPartnerActivity(null), 4000);
        }
      })
      .subscribe();

    return () => {
      clearTimeout(clearTimer.current);
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [enabled, matchId, userId]);

  const broadcastActivity = useCallback(
    (kind: ThreadActivity) => {
      const channel = channelRef.current;
      if (!channel || !enabled) return;
      const now = Date.now();
      if (kind && lastBroadcast.current.kind === kind && now - lastBroadcast.current.at < 2000) {
        return;
      }
      lastBroadcast.current = { kind, at: now };
      void channel.send({
        type: "broadcast",
        event: "activity",
        payload: { userId, kind },
      });
    },
    [enabled, userId],
  );

  return { partnerActivity, broadcastActivity };
}
