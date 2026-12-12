import type { ChatMessage } from "@antidote/shared";
import { replaceEqualDeep, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import {
  fetchChatMessages,
  fetchMessageReactions,
  supabase,
  type ChatMessageCursor,
  type ThreadMessage,
} from "./supabase";

function compareMessages(a: ChatMessage, b: ChatMessage) {
  if (a.ts !== b.ts) return a.ts - b.ts;
  if (a.createdAt && b.createdAt && a.createdAt !== b.createdAt) {
    return a.createdAt < b.createdAt ? -1 : 1;
  }
  return a.id.localeCompare(b.id);
}

export function mergeThreadMessages(previous: ThreadMessage[], incoming: ThreadMessage[]) {
  const byId = new Map(previous.map((message) => [message.id, message]));
  for (const message of incoming) {
    const existing = byId.get(message.id);
    // An unavailable reaction read must not erase known reaction chips.
    byId.set(
      message.id,
      message.reactions === undefined && existing?.reactions
        ? { ...message, reactions: existing.reactions }
        : message,
    );
  }
  return [...byId.values()].sort(compareMessages);
}

export function useThreadMessages(matchId: string, userId: string, enabled: boolean) {
  const queryClient = useQueryClient();
  const scheduleRefresh = useRef<((reactionId?: string) => void) | null>(null);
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
  const messages = useMemo(() => {
    if (!recentMessages?.length) return history;
    if (!history.length) return recentMessages;
    return mergeThreadMessages(history, recentMessages);
  }, [history, recentMessages]);
  const loadedMessages = useRef(messages);
  loadedMessages.current = messages;

  const refresh = useCallback(() => {
    scheduleRefresh.current?.();
  }, []);
  const refreshReactions = useCallback((messageId: string) => {
    scheduleRefresh.current?.(messageId);
  }, []);

  useEffect(() => {
    if (!matchId || !userId) return;
    const key = ["thread-messages", matchId, userId] as const;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active = true;
    let refreshing = false;
    let needsRefresh = false;
    const reactionIds = new Set<string>();

    function schedule() {
      if (!active || timer || refreshing) return;
      timer = setTimeout(async () => {
        timer = undefined;
        refreshing = true;
        try {
          if (needsRefresh) {
            // A query already in flight may have taken its snapshot before the event.
            needsRefresh = queryClient.getQueryState(key)?.fetchStatus === "fetching";
            await queryClient.invalidateQueries({ queryKey: key }, { cancelRefetch: false });
          }
          const ids = [...reactionIds].slice(0, 30);
          ids.forEach((id) => reactionIds.delete(id));
          if (ids.length) {
            const reactions = await fetchMessageReactions(ids, userId).catch(() => undefined);
            if (active && reactions && queryClient.getQueryState(key)?.fetchStatus === "fetching") {
              await queryClient.refetchQueries({ queryKey: key, exact: true }, { cancelRefetch: false });
            }
            if (active && reactions) {
              const updates = new Set(ids);
              const apply = (rows: ThreadMessage[]) => {
                let updatedRows = rows;
                rows.forEach((row, index) => {
                  if (!updates.has(row.id)) return;
                  const nextReactions = replaceEqualDeep(row.reactions, reactions.get(row.id) ?? []);
                  if (nextReactions === row.reactions) return;
                  if (updatedRows === rows) updatedRows = [...rows];
                  updatedRows[index] = { ...row, reactions: nextReactions };
                });
                return updatedRows;
              };
              setHistory(apply);
              queryClient.setQueryData<{
                messages: ThreadMessage[];
                olderCursor: ChatMessageCursor | null;
              }>(key, (page) => {
                if (!page) return undefined;
                const messages = apply(page.messages);
                return messages === page.messages ? undefined : { ...page, messages };
              });
            }
          }
        } finally {
          refreshing = false;
          if (needsRefresh || reactionIds.size) schedule();
        }
      }, 100);
    }

    scheduleRefresh.current = (reactionId) => {
      if (reactionId) reactionIds.add(reactionId);
      else needsRefresh = true;
      schedule();
    };
    const refreshLoadedReactions = () => {
      for (const item of loadedMessages.current) reactionIds.add(item.id);
      if (reactionIds.size) schedule();
    };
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
        (payload) => {
          const record = payload?.eventType === "DELETE" ? payload.old : payload?.new;
          const id = record?.message_id;
          if (typeof id === "string" && loadedMessages.current.some((item) => item.id === id)) {
            refreshReactions(id);
          }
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
        refreshLoadedReactions();
      });
    const appState = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      refreshStatus();
      refresh();
      refreshLoadedReactions();
    });
    return () => {
      active = false;
      clearTimeout(timer);
      scheduleRefresh.current = null;
      appState.remove();
      void supabase.removeChannel(channel);
    };
  }, [matchId, queryClient, refresh, refreshReactions, userId]);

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
    refreshReactions,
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
