import "fake-indexeddb/auto";
import { Blob as NodeBlob } from "node:buffer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fetchConversationInbox } from "./conversation-inbox";
import { clearVoiceDrafts, saveVoiceDraft } from "./voice-drafts";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), lookup: vi.fn() }));
vi.mock("./supabase", () => ({ supabase: { rpc: mocks.rpc, from: mocks.from } }));

beforeEach(async () => {
  await clearVoiceDrafts();
  vi.resetAllMocks();
  vi.stubGlobal("Blob", NodeBlob);
});
afterEach(() => vi.unstubAllGlobals());

it("adds a private first answer draft only for its owner and an active match", async () => {
  const draft = { id: "local", blob: new Blob(["voice"]), duration: 2, peaks: [] };
  await saveVoiceDraft(["me", "unopened", "answer"], draft);
  await saveVoiceDraft(["me", "closed", "answer"], draft);
  await saveVoiceDraft(["someone-else", "private", "answer"], draft);
  mocks.rpc.mockResolvedValue({
    data: [{ match_id: "closed", partner_id: "past", status: "deleted" }],
    error: null,
  });
  mocks.from.mockReturnValue({ select: () => ({ in: mocks.lookup }) });
  const active = vi.fn().mockResolvedValue({
    data: [{ id: "unopened", user_p: "partner", user_q: "me", created_at: "2026-12-01" }],
    error: null,
  });
  mocks.lookup.mockReturnValue({ eq: active });

  const result = await fetchConversationInbox("me");

  expect(mocks.lookup).toHaveBeenCalledExactlyOnceWith("id", ["unopened"]);
  expect(active).toHaveBeenCalledExactlyOnceWith("status", "active");
  expect(result.conversations).toEqual([
    expect.objectContaining({
      id: "unopened",
      matchId: "partner",
      status: "active",
      hasVoiceDraft: true,
    }),
  ]);
  expect(result.excluded.has("past")).toBe(true);
});

it("ignores an already-submitted question draft while retaining ordinary voice drafts", async () => {
  const draft = { id: "local", blob: new Blob(["voice"]), duration: 2, peaks: [] };
  await saveVoiceDraft(["me", "submitted", "answer"], draft);
  await saveVoiceDraft(["me", "chat", "message"], draft);
  mocks.rpc.mockResolvedValue({
    data: [
      { match_id: "submitted", partner_id: "one", status: "active", question_stage: "waiting" },
      { match_id: "chat", partner_id: "two", status: "active", message_id: "sent" },
    ],
    error: null,
  });

  const { conversations } = await fetchConversationInbox("me");

  expect(conversations.map((c) => [c.id, c.hasVoiceDraft])).toEqual([
    ["submitted", false],
    ["chat", true],
  ]);
  expect(mocks.from).not.toHaveBeenCalled();
});
