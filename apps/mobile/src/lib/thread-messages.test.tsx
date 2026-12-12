import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { useThreadMessages } from "./thread-messages";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  fetchReactions: vi.fn(),
  events: new Map<string, (payload?: { eventType: string; old?: object; new?: object }) => void>(),
}));

vi.mock("react-native", () => ({
  AppState: { addEventListener: () => ({ remove() {} }) },
}));

vi.mock("./supabase", () => ({
  fetchChatMessages: mocks.fetch,
  fetchMessageReactions: mocks.fetchReactions,
  supabase: {
    channel: () => ({
      on(_event: string, filter: { table: string }, callback: () => void) {
        mocks.events.set(filter.table, callback);
        return this;
      },
      subscribe() {},
    }),
    removeChannel() {},
  },
}));

afterEach(() => {
  vi.useRealTimers();
  mocks.events.clear();
  mocks.fetch.mockReset();
  mocks.fetchReactions.mockReset();
});

it("removes a reaction from paginated history after a realtime delete", async () => {
  vi.useFakeTimers();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const olderCursor = { id: "recent", createdAt: "2026-12-10T00:00:00Z" };
  mocks.fetch.mockResolvedValueOnce({ messages: [], olderCursor }).mockResolvedValueOnce({
    messages: [
      {
        id: "older",
        from: "them",
        text: "Older",
        ts: 1,
        reactions: [{ emoji: "❤️", mine: true, count: 1 }],
      },
    ],
    olderCursor: null,
  });
  mocks.fetchReactions.mockResolvedValue(new Map());
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result, unmount } = renderHook(() => useThreadMessages("match", "me", true), { wrapper });
  await act(async () => vi.advanceTimersByTimeAsync(10));
  await act(async () => result.current.loadOlder());
  expect(result.current.messages[0]?.reactions).toHaveLength(1);

  const unchanged = result.current.messages;
  mocks.fetchReactions.mockResolvedValueOnce(
    new Map([["older", [{ emoji: "❤️", mine: true, count: 1 }]]]),
  );
  await act(async () => {
    result.current.refreshReactions("older");
    await vi.advanceTimersByTimeAsync(120);
  });
  expect(result.current.messages).toBe(unchanged);

  await act(async () => {
    mocks.events.get("message_reactions")!({ eventType: "DELETE", old: { message_id: "older" } });
    await vi.advanceTimersByTimeAsync(120);
  });
  expect(mocks.fetchReactions).toHaveBeenCalledWith(["older"], "me");
  expect(result.current.messages[0]?.reactions).toEqual([]);
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
  unmount();
  client.clear();
});

it("checks for new messages on reopen even while the cached page is fresh", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
  const page = { messages: [], olderCursor: null };
  client.setQueryData(["thread-messages", "match", "me"], page);
  mocks.fetch.mockResolvedValue(page);
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { unmount } = renderHook(() => useThreadMessages("match", "me", true), { wrapper });
  expect(mocks.fetch).toHaveBeenCalledWith("match", "me");
  unmount();
  client.clear();
});

it("keeps the in-flight response and coalesces realtime events into one follow-up", async () => {
  vi.useFakeTimers();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = { messages: [], olderCursor: null };
  let resolveFirst!: (result: typeof page) => void;
  mocks.fetch
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
    )
    .mockResolvedValue(page);
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result, unmount } = renderHook(() => useThreadMessages("match", "me", true), { wrapper });
  expect(mocks.fetch).toHaveBeenCalledTimes(1);

  await act(async () => {
    mocks.events.get("messages")!();
    mocks.events.get("message_reactions")!();
    result.current.refresh();
    await vi.advanceTimersByTimeAsync(100);
    mocks.events.get("messages")!();
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(mocks.fetch).toHaveBeenCalledTimes(1);

  await act(async () => {
    resolveFirst(page);
    await vi.advanceTimersByTimeAsync(110);
  });
  expect(mocks.fetch).toHaveBeenCalledTimes(2);

  result.current.refresh();
  unmount();
  await vi.advanceTimersByTimeAsync(200);
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
  client.clear();
});

it("keeps a pagination cursor when new history arrives after an empty snapshot", async () => {
  vi.useFakeTimers();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const createdAt = "2026-12-10T00:00:00Z";
  const olderCursor = { id: "recent", createdAt };
  client.setQueryData(["thread-messages", "match", "me"], { messages: [], olderCursor: null });
  mocks.fetch
    .mockResolvedValueOnce({
      messages: [{ id: "recent", from: "them", text: "Newest", ts: 2 }],
      olderCursor,
    })
    .mockResolvedValueOnce({
      messages: [{ id: "older", from: "me", text: "Older", ts: 1 }],
      olderCursor: null,
    });
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result, unmount } = renderHook(() => useThreadMessages("match", "me", true), { wrapper });
  await act(async () => vi.advanceTimersByTimeAsync(10));
  expect(result.current.olderCursor).toEqual(olderCursor);

  await act(async () => {
    await Promise.all([result.current.loadOlder(), result.current.loadOlder()]);
  });
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
  expect(mocks.fetch).toHaveBeenLastCalledWith("match", "me", olderCursor);
  expect(result.current.messages.map((message) => message.id)).toEqual(["older", "recent"]);
  expect(result.current.olderCursor).toBeNull();
  unmount();
  client.clear();
});
