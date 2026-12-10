import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { useThreadMessages } from "./thread-messages";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  events: new Map<string, () => void>(),
}));

vi.mock("react-native", () => ({
  AppState: { addEventListener: () => ({ remove() {} }) },
}));

vi.mock("./supabase", () => ({
  fetchChatMessages: mocks.fetch,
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
});

it("keeps the in-flight response and coalesces realtime events into one follow-up", async () => {
  vi.useFakeTimers();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = { messages: [], olderCursor: null };
  let resolveFirst!: (result: typeof page) => void;
  mocks.fetch
    .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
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
