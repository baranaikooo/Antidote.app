import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "fake-indexeddb/auto";
import { Blob as NodeBlob } from "node:buffer";
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ChatMessage, Conversation } from "@/lib/resonance";
import type { ChatMessageCursor } from "@/lib/supabase";
import { clearVoiceDrafts, readVoiceDraft } from "@/lib/voice-drafts";
import { saveVoiceDraft } from "@/lib/voice-drafts";
import { VoiceBubble } from "./VoiceBubble";
import { RecordButton } from "./RecordButton";
import { MessageThread } from "./MessageThread";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  question: vi.fn(),
  gifSearch: vi.fn(),
  choice: vi.fn(),
  videos: vi.fn(),
  messages: vi.fn(),
  signVoice: vi.fn(),
  uploadVoice: vi.fn(),
  send: vi.fn(),
  markRead: vi.fn(),
  readFeedback: vi.fn(),
  saveFeedback: vi.fn(),
}));

vi.mock("@/lib/conversations", () => ({
  readConversationStatus: mocks.read,
  setConversationChoice: mocks.choice,
  fetchSharedProfileVideos: mocks.videos,
  REPORT_REASONS: { harassment: "Obťažovanie" },
}));
vi.mock("@/lib/supabase", () => ({
  fetchChatMessages: mocks.messages,
  saveChatMessage: mocks.send,
  supabase: {
    rpc: (name: string, args: unknown) => mocks.question(name, args),
    functions: { invoke: mocks.gifSearch },
    storage: { from: () => ({ createSignedUrl: mocks.signVoice, upload: mocks.uploadVoice }) },
    channel: () => {
      const channel = { on: () => channel, subscribe: () => channel };
      return channel;
    },
    removeChannel: vi.fn(),
  },
}));
vi.mock("@/lib/conversation-inbox", () => ({
  markConversationRead: mocks.markRead,
  hasConversationPilotResponse: mocks.readFeedback,
  submitConversationPilotResponse: mocks.saveFeedback,
}));
vi.mock("@/hooks/use-haptics", () => ({ useHaptic: () => () => {} }));

const reply = "Záleží mi na čase pre ľudí.";
const open = { status: "active", is_unlocked: false, consent_pending: false };
const page = (messages: ChatMessage[] = [], olderCursor: ChatMessageCursor | null = null) => ({
  messages,
  olderCursor,
});

function Thread({ onClose = () => {} }: { onClose?: () => void }) {
  const [conversation, setConversation] = useState<Conversation>({
    id: "match",
    matchId: "partner",
    messages: [],
    unread: false,
    createdAt: 1,
  });

  return (
    <MessageThread
      conversation={conversation}
      match={{
        id: "partner",
        name: "Jana",
        age: 30,
        city: "Bratislava",
        top_priority: "rodina",
        shared_reflection: reply,
      }}
      userId="me"
      prompt={reply}
      onUpdate={setConversation}
      onBack={() => {}}
      onClose={onClose}
    />
  );
}

beforeEach(async () => {
  await clearVoiceDrafts();
  vi.resetAllMocks();
  mocks.read.mockResolvedValue(open);
  mocks.question.mockResolvedValue({ data: null, error: null });
  mocks.messages.mockResolvedValue(page());
  mocks.markRead.mockResolvedValue(undefined);
  mocks.readFeedback.mockResolvedValue(false);
  mocks.saveFeedback.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("loads older messages on demand and keeps the reading position when a new message arrives", async () => {
  const recent: ChatMessage = { id: "recent", from: "them", text: "Nedávna správa", ts: 2 };
  const older: ChatMessage = { id: "older", from: "them", text: "Staršia správa", ts: 1 };
  const newest: ChatMessage = { id: "new", from: "them", text: "Práve doručená", ts: 3 };
  const cursor = { id: recent.id, createdAt: "2026-11-28T13:00:00Z" };
  mocks.messages.mockImplementation((_match, _user, before) =>
    Promise.resolve(before ? page([older]) : page([recent], cursor)),
  );
  render(<Thread />);
  const visibleMessage = await screen.findByText(recent.text);
  expect(screen.queryByText(older.text)).not.toBeInTheDocument();

  const viewport = screen.getByRole("region", { name: "História správ" });
  Object.defineProperties(viewport, {
    scrollHeight: { value: 900, configurable: true },
    clientHeight: { value: 300, configurable: true },
  });
  viewport.scrollTop = 120;
  fireEvent.scroll(viewport);
  const anchor = visibleMessage.closest("[data-chat-message]")!;
  vi.spyOn(anchor, "getBoundingClientRect").mockImplementation(
    () =>
      ({
        ...new DOMRect(0, screen.queryByText(older.text) ? 200 : 40, 200, 45),
        top: screen.queryByText(older.text) ? 200 : 40,
        bottom: screen.queryByText(older.text) ? 245 : 85,
      }) as DOMRect,
  );
  fireEvent.click(screen.getByRole("button", { name: "Načítať staršie správy" }));
  expect(await screen.findByText(older.text)).toBeVisible();
  expect(mocks.messages).toHaveBeenCalledWith("match", "me", cursor);
  expect(viewport.scrollTop).toBe(280);

  mocks.markRead.mockClear();
  mocks.messages.mockResolvedValue(page([recent, newest]));
  fireEvent(window, new Event("online"));
  expect(await screen.findByText(newest.text)).toBeVisible();
  expect(viewport.scrollTop).toBe(280);
  expect(mocks.markRead).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Prejsť na najnovšie správy" }));
  expect(viewport.scrollTop).toBe(900);
  await waitFor(() => expect(mocks.markRead).toHaveBeenCalledWith("match", newest.id));
});

it("fills a gap of new messages after reconnecting before the loaded endpoint", async () => {
  const existing: ChatMessage = { id: "known", from: "them", text: "Pred výpadkom", ts: 1 };
  const middle: ChatMessage = { id: "middle", from: "them", text: "Počas výpadku", ts: 2 };
  const latest: ChatMessage = { id: "latest", from: "them", text: "Po výpadku", ts: 3 };
  const cursor = { id: latest.id, createdAt: "2026-11-28T13:00:00Z" };
  mocks.messages.mockResolvedValue(page([existing]));
  render(<Thread />);
  await screen.findByText(existing.text);

  mocks.messages.mockResolvedValueOnce(page([latest], cursor));
  mocks.messages.mockResolvedValueOnce(page([existing, middle]));
  fireEvent(window, new Event("online"));

  expect(await screen.findByText(latest.text)).toBeVisible();
  expect(screen.getByText(middle.text)).toBeVisible();
  expect(screen.getAllByText(existing.text)).toHaveLength(1);
  expect(mocks.messages).toHaveBeenLastCalledWith("match", "me", cursor);
});

it("retries a first reply with the same id, preserving the draft and real reply context", async () => {
  mocks.send.mockRejectedValueOnce(new Error("Offline")).mockResolvedValue({
    id: "saved",
    created_at: "2026-11-01T10:00:00Z",
    reply_context: reply,
  });
  render(<Thread />);
  const textbox = await screen.findByRole("textbox", { name: "Správa" });
  fireEvent.click(screen.getByRole("button", { name: "Nadviazať" }));
  expect(textbox).toHaveFocus();
  expect(textbox).toHaveAccessibleDescription(/Reaguješ na zdieľanú odpoveď/);
  fireEvent.change(textbox, { target: { value: "Ako si na to prišla?" } });
  fireEvent.click(screen.getByRole("button", { name: "Odoslať správu" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("nepodarilo odoslať");
  expect(textbox).toHaveValue("Ako si na to prišla?");

  fireEvent.click(screen.getByRole("button", { name: "Skúsiť znova" }));
  expect(await screen.findByText("Ako si na to prišla?")).toBeInTheDocument();
  const [, , , , firstId, context] = mocks.send.mock.calls[0];
  expect(context).toBe(reply);
  expect(mocks.send.mock.calls[1][4]).toBe(firstId);
  expect(mocks.videos).not.toHaveBeenCalled();
});

it("can remove context from a failed opening while preserving the text and retry id", async () => {
  mocks.send.mockRejectedValueOnce(new Error("Offline")).mockResolvedValue({
    id: "saved",
    created_at: "2026-11-01T10:00:00Z",
  });
  render(<Thread />);
  const textbox = await screen.findByRole("textbox", { name: "Správa" });
  fireEvent.click(screen.getByRole("button", { name: "Nadviazať" }));
  fireEvent.change(textbox, { target: { value: "Ahoj" } });
  fireEvent.click(screen.getByRole("button", { name: "Odoslať správu" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("nepodarilo odoslať");
  fireEvent.click(screen.getByRole("button", { name: "Odstrániť zdieľanú odpoveď zo správy" }));

  expect(textbox).toHaveFocus();
  expect(textbox).toHaveValue("Ahoj");
  expect(textbox).not.toHaveAccessibleDescription();
  fireEvent.click(screen.getByRole("button", { name: "Odoslať správu" }));
  await screen.findByText("Ahoj");
  expect(mocks.send.mock.calls[0][5]).toBe(reply);
  expect(mocks.send.mock.calls[1][4]).toBe(mocks.send.mock.calls[0][4]);
  expect(mocks.send.mock.calls[1][5]).toBeUndefined();
});

it("waits for the server's mutual consent before requesting video and closes without sending a message", async () => {
  mocks.messages.mockResolvedValue(page([{ id: "existing", from: "me", text: "Ahoj", ts: 1 }]));
  const onClose = vi.fn();
  render(<Thread onClose={onClose} />);
  const share = await screen.findByText("Súhlasím so zdieľaním videí");
  mocks.read.mockResolvedValue({ ...open, consent_pending: true });
  mocks.choice.mockResolvedValueOnce({ ...open, consent_pending: true });
  fireEvent.click(share);
  expect(await screen.findByText(/Súhlas uložený/)).toBeInTheDocument();
  expect(mocks.videos).not.toHaveBeenCalled();

  mocks.read.mockResolvedValue({ ...open, is_unlocked: true });
  fireEvent(window, new Event("online"));
  const show = await screen.findByText("Zobraziť videá");
  expect(mocks.videos).not.toHaveBeenCalled();
  mocks.videos.mockResolvedValue([]);
  fireEvent.click(show);
  expect(await screen.findByText("Profil nemá dostupné videá.")).toBeInTheDocument();
  expect(mocks.videos).toHaveBeenCalledWith("partner");

  mocks.choice.mockResolvedValueOnce({ ...open, status: "deleted" });
  fireEvent.click(screen.getByRole("button", { name: "Možnosti rozhovoru" }));
  fireEvent.click(await screen.findByRole("button", { name: "Ukončiť rozhovor" }));
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole("button", { name: "Potvrdiť ukončenie" }));
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(mocks.choice).toHaveBeenLastCalledWith("match", "close");
  expect(mocks.send).not.toHaveBeenCalled();
});

it("marks the last incoming message as read and offers voluntary feedback only once both have replied", async () => {
  mocks.messages.mockResolvedValue(
    page([
      { id: "sent", from: "me", text: "Ahoj", ts: 1 },
      { id: "reply", from: "them", text: "Rada ťa počujem.", ts: 2 },
    ]),
  );
  render(<Thread />);
  const yes = await screen.findByRole("button", { name: "Áno" });
  await waitFor(() => expect(mocks.markRead).toHaveBeenCalledExactlyOnceWith("match", "reply"));
  fireEvent.click(yes);
  await waitFor(() => expect(mocks.saveFeedback).toHaveBeenCalledExactlyOnceWith("match", true));
  await waitFor(() => expect(yes).not.toBeInTheDocument());
});

it("keeps the shared question after a normal message and attaches a revealed answer to a reply", async () => {
  mocks.messages.mockResolvedValue(page([{ id: "existing", from: "me", text: "Ahoj", ts: 1 }]));
  mocks.question.mockResolvedValue({
    data: {
      question: "Ako vyzerá tvoj dobrý víkend?",
      own_answer: "Ráno vonku.",
      partner_answer: null,
      skipped: false,
    },
    error: null,
  });
  render(<Thread />);
  expect(await screen.findByText("Ako vyzerá tvoj dobrý víkend?")).toBeInTheDocument();
  expect(screen.getByText("Ráno vonku.")).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "Správa" })).toBeEnabled();

  mocks.question.mockResolvedValue({
    data: {
      question: "Ako vyzerá tvoj dobrý víkend?",
      own_answer: "Ráno vonku.",
      partner_answer: "Káva s priateľmi.",
      skipped: false,
    },
    error: null,
  });
  fireEvent(window, new Event("online"));
  const followUp = await screen.findByRole("button", { name: "Nadviazať na odpoveď" });
  fireEvent.click(followUp);
  expect(screen.getByRole("textbox", { name: "Správa" })).toHaveFocus();
  fireEvent.change(screen.getByRole("textbox", { name: "Správa" }), {
    target: { value: "Kam chodíte?" },
  });
  mocks.send.mockResolvedValue({
    id: "next",
    created_at: "2026-11-01T10:00:00Z",
    reply_context: "Káva s priateľmi.",
  });
  fireEvent.click(screen.getByRole("button", { name: "Odoslať správu" }));
  await screen.findByText("Kam chodíte?");
  expect(mocks.send.mock.calls[0][5]).toBe("Káva s priateľmi.");
});

it("submits an optional answer and can withdraw it before the mutual reveal", async () => {
  const pending = {
    question: "Ako vyzerá tvoj dobrý víkend?",
    own_answer: null,
    partner_answer: null,
    skipped: false,
  };
  mocks.question.mockResolvedValue({ data: pending, error: null });
  render(<Thread />);
  fireEvent.click(await screen.findByRole("button", { name: "Odpovedať" }));
  const answer = screen.getByRole("textbox", { name: "Tvoja odpoveď" });
  expect(answer).toHaveFocus();
  expect(answer).toHaveAccessibleDescription("Odpovede sa zobrazia, keď odpoviete obaja.");
  expect(screen.getByRole("textbox", { name: "Správa" })).toBeEnabled();
  fireEvent.change(answer, { target: { value: " Večer s kamarátmi. " } });

  mocks.question.mockResolvedValue({
    data: { ...pending, own_answer: "Večer s kamarátmi." },
    error: null,
  });
  fireEvent.click(screen.getByRole("button", { name: "Odoslať odpoveď" }));
  await screen.findByText(/Odpoveď je uložená/);
  expect(screen.getByText("Večer s kamarátmi.", { selector: "dd" })).toBeInTheDocument();
  expect(mocks.question).toHaveBeenCalledWith("respond_shared_conversation_question", {
    p_match_id: "match",
    p_answer: "Večer s kamarátmi.",
  });
  expect(mocks.send).not.toHaveBeenCalled();

  mocks.question.mockResolvedValue({ data: { ...pending, skipped: true }, error: null });
  fireEvent.click(screen.getByRole("button", { name: "Stiahnuť odpoveď" }));
  await waitFor(() => expect(screen.queryByText(pending.question)).not.toBeInTheDocument());
  expect(mocks.question).toHaveBeenCalledWith("respond_shared_conversation_question", {
    p_match_id: "match",
    p_answer: null,
  });
});

it("only offers approved GIPHY entries and sends a canonical URL from a fresh chat", async () => {
  render(<Thread />);
  fireEvent.click(await screen.findByRole("button", { name: "GIFy" }));
  expect(screen.getAllByRole("button", { name: /^Odoslať GIF/ })).toHaveLength(24);
  expect(document.querySelector('input[type="file"]')).toBeNull();
  expect(screen.queryByRole("button", { name: "Mémy" })).not.toBeInTheDocument();

  mocks.send.mockResolvedValue({ id: "reaction", created_at: "2026-11-27T10:00:00Z" });
  fireEvent.click(screen.getByRole("button", { name: "Odoslať GIF – Mávanie" }));
  expect(await screen.findByRole("img", { name: "Mávanie" })).toHaveAttribute(
    "src",
    "https://media.giphy.com/media/Wj116ZszUZEwRIoz0j/200w.gif",
  );
  expect(mocks.send.mock.calls[0].slice(0, 4)).toEqual([
    "match",
    "me",
    "",
    "https://media.giphy.com/media/Wj116ZszUZEwRIoz0j/200w.gif",
  ]);
});

it("searches the provider, excludes foreign media and sends a returned GIF", async () => {
  const url = "https://static.klipy.com/ii/sample/hello.gif";
  mocks.gifSearch.mockResolvedValue({
    data: {
      source: "klipy",
      gifs: [
        { url, previewUrl: url, label: "Mačka z katalógu" },
        { url: "https://example.test/no.gif", previewUrl: url, label: "Cudzia príloha" },
      ],
    },
    error: null,
  });
  mocks.send.mockResolvedValue({ id: "gif", created_at: "2026-11-27T10:00:00Z" });
  render(<Thread />);
  fireEvent.click(await screen.findByRole("button", { name: "GIFy" }));
  fireEvent.change(screen.getByRole("searchbox", { name: "Hľadať GIFy" }), {
    target: { value: "mačka" },
  });
  const item = await screen.findByRole("button", { name: "Odoslať GIF – Mačka z katalógu" });
  expect(mocks.gifSearch).toHaveBeenCalledWith("search-chat-gifs", { body: { query: "mačka" } });
  expect(
    screen.queryByRole("button", { name: "Odoslať GIF – Cudzia príloha" }),
  ).not.toBeInTheDocument();
  fireEvent.click(item);
  expect(await screen.findByRole("img", { name: "Mačka z katalógu" })).toHaveAttribute("src", url);
  expect(mocks.send.mock.calls[0][3]).toBe(url);
});

it("searches the featured catalog without accents if the provider is not configured", async () => {
  mocks.gifSearch.mockResolvedValue({ data: { source: "featured" }, error: null });
  render(<Thread />);
  fireEvent.click(await screen.findByRole("button", { name: "GIFy" }));
  fireEvent.change(screen.getByRole("searchbox", { name: "Hľadať GIFy" }), {
    target: { value: "kava" },
  });
  expect(
    await screen.findByRole("button", { name: "Odoslať GIF – Káva a žmurknutie" }),
  ).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Odoslať GIF – Mávanie" })).not.toBeInTheDocument();
});

it("only allows answering the required question until both people have responded", async () => {
  const pending = {
    question: "Ako vyzerá tvoj dobrý víkend?",
    own_answer: null,
    partner_answer: null,
    required: true,
    skipped: false,
  };
  mocks.question.mockResolvedValue({ data: pending, error: null });
  render(<Thread />);
  const answer = await screen.findByRole("textbox", { name: "Tvoja odpoveď" });
  expect(screen.queryByText("Zdieľaná odpoveď")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Preskočiť" })).not.toBeInTheDocument();
  expect(screen.queryByRole("textbox", { name: "Správa" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "GIFy" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Nahrať hlasovú správu" })).not.toBeInTheDocument();

  fireEvent.change(answer, { target: { value: "Ráno vonku." } });
  mocks.question.mockResolvedValue({
    data: { ...pending, own_answer: "Ráno vonku." },
    error: null,
  });
  fireEvent.click(screen.getByRole("button", { name: "Odoslať odpoveď" }));
  await screen.findByText(/Chat sa otvorí/);
  expect(screen.queryByRole("textbox", { name: "Správa" })).not.toBeInTheDocument();
  expect(mocks.send).not.toHaveBeenCalled();

  mocks.question.mockResolvedValue({
    data: { ...pending, own_answer: "Ráno vonku.", partner_answer: "Káva s priateľmi." },
    error: null,
  });
  fireEvent(window, new Event("online"));
  expect(await screen.findByRole("textbox", { name: "Správa" })).toBeEnabled();
  expect(screen.getByText("Káva s priateľmi.")).toBeVisible();
  expect(screen.queryByRole("button", { name: /Nadviazať/ })).not.toBeInTheDocument();
});

it("requires a voice answer only for the first question and opens chat after both answer", async () => {
  // fake-indexeddb uses Node's structuredClone, which supports Node's Blob.
  vi.stubGlobal("Blob", NodeBlob);
  const pending = {
    question: "Ako vyzerá tvoj dobrý víkend?",
    own_answer: null,
    partner_answer: null,
    required: true,
    voice_required: true,
    skipped: false,
  };
  mocks.question.mockResolvedValue({ data: pending, error: null });
  mocks.signVoice.mockImplementation(async (path: string) => ({
    data: { signedUrl: `https://storage.example.test/${path}` },
    error: null,
  }));
  const stopTrack = vi.fn();
  vi.stubGlobal("navigator", {
    userAgent: navigator.userAgent,
    mediaDevices: {
      getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] }),
    },
  });
  vi.stubGlobal(
    "MediaRecorder",
    class {
      static isTypeSupported = () => true;
      mimeType = "audio/webm;codecs=opus";
      state = "inactive";
      ondataavailable?: (event: { data: Blob }) => void;
      onstop?: () => void;
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob(["test recording"]) });
        this.onstop?.();
      }
    },
  );
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL() {
        return "blob:question-voice";
      }
      static revokeObjectURL() {}
    },
  );
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  const now = vi.spyOn(performance, "now").mockReturnValue(0);
  mocks.uploadVoice.mockResolvedValue({ error: null });
  render(<Thread />);

  const start = await screen.findByRole("button", { name: "Nahrať odpoveď" });
  expect(screen.getAllByRole("heading", { name: pending.question })).toHaveLength(1);
  expect(screen.queryByText("Spoločná otázka")).not.toBeInTheDocument();
  expect(screen.queryByText("Bratislava")).not.toBeInTheDocument();
  fireEvent.click(start);
  expect(screen.getByRole("heading", { name: "Hlasová odpoveď" })).toBeVisible();
  expect(screen.getByText(/Máš najviac 20 sekúnd/)).toBeVisible();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Späť na rozhovor" })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Späť na rozhovor" }));
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "GIFy" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Preskočiť" })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Nahrať odpoveď" }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Nahrať hlasovú odpoveď" })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Nahrať hlasovú odpoveď" }));
  const finish = await screen.findByRole("button", { name: /Hotovo/ });
  now.mockReturnValue(2000);
  fireEvent.click(finish);
  await waitFor(() => expect(screen.getByRole("button", { name: "Odoslať" })).toBeEnabled());
  const savedDraft = await readVoiceDraft(["me", "match", "answer"]);
  expect(savedDraft?.duration).toBe(2);
  expect(await readVoiceDraft(["someone-else", "match", "answer"])).toBeUndefined();
  cleanup();
  render(<Thread />);
  expect(await screen.findByRole("button", { name: "Prehrať ukážku" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Zahodiť" })).toBeEnabled();
  expect(stopTrack).toHaveBeenCalledOnce();
  expect(mocks.uploadVoice).not.toHaveBeenCalled();
  let ownPath = "";
  mocks.question.mockImplementation(async (name, args) => {
    if (name === "respond_shared_conversation_question") ownPath = args.p_answer;
    return { data: { ...pending, own_voice_path: ownPath }, error: null };
  });
  fireEvent.click(screen.getByRole("button", { name: "Odoslať" }));
  expect(await screen.findByRole("heading", { name: "Čakáš na odpoveď" })).toBeVisible();
  expect(screen.getByText("Tvoja nahrávka je uložená.")).toBeVisible();
  expect(screen.queryByRole("heading", { name: pending.question })).not.toBeInTheDocument();
  expect(screen.getByText("Vziať odpoveď späť")).not.toBeVisible();
  const ownRecording = screen.getByText("Tvoja nahrávka", { selector: "summary" });
  fireEvent.click(ownRecording);
  expect(await screen.findByRole("button", { name: "Vziať odpoveď späť" })).toBeVisible();
  expect(await readVoiceDraft(["me", "match", "answer"])).toBeUndefined();
  expect(ownPath).toMatch(/^me\/match_[0-9a-f-]{36}$/);
  expect(mocks.uploadVoice).toHaveBeenCalledExactlyOnceWith(ownPath, expect.any(Blob), {
    contentType: "audio/webm",
    upsert: false,
  });
  expect(mocks.send).not.toHaveBeenCalled();
  expect(mocks.signVoice).toHaveBeenCalledExactlyOnceWith(ownPath, 600);
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Jana")).not.toBeInTheDocument();

  mocks.question.mockResolvedValue({
    data: { ...pending, own_voice_path: ownPath, partner_voice_path: "partner" },
    error: null,
  });
  fireEvent(window, new Event("online"));
  expect(await screen.findByRole("textbox", { name: "Správa" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "GIFy" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Nahrať hlasovú správu" })).toBeEnabled();
  expect(await screen.findByRole("button", { name: "Vypočuť odpoveď" })).toBeEnabled();
  const partnerVoice = await screen.findByLabelText("Jana");
  expect(partnerVoice).toHaveAttribute("src", "https://storage.example.test/partner");
  const questionDetails = screen.getByText("Spoločná otázka", { selector: "summary" });
  expect(questionDetails.closest("details")).not.toHaveAttribute("open");
  fireEvent.click(questionDetails);
  expect(screen.getByText(pending.question)).toBeVisible();
  expect(
    partnerVoice.compareDocumentPosition(screen.getByLabelText("Tvoja odpoveď")) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Vziať odpoveď späť" })).not.toBeInTheDocument();
});

it("falls back to known duration for progress/seek when WebM audio duration is Infinity and reports playback error", async () => {
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  const playFail = vi
    .spyOn(HTMLMediaElement.prototype, "play")
    .mockRejectedValueOnce(new Error("Audio failed"));
  const onToggle = vi.fn();

  const { rerender } = render(
    <VoiceBubble
      msg={{ id: "v1", from: "them", duration: 10, audioUrl: "https://example.test/voice.webm" }}
      playing={false}
      onToggle={onToggle}
      onEnded={vi.fn()}
    />,
  );

  const audio = document.querySelector("audio")!;
  Object.defineProperty(audio, "duration", { value: Number.POSITIVE_INFINITY, configurable: true });
  Object.defineProperty(audio, "currentTime", { value: 5, writable: true, configurable: true });
  fireEvent.timeUpdate(audio);

  const slider = screen.getByRole("slider", { name: "Priebeh hlasovej správy" });
  expect(slider).toHaveAttribute("aria-valuenow", "50");

  fireEvent.keyDown(slider, { key: "End" });
  expect(audio.currentTime).toBe(10);
  expect(onToggle).toHaveBeenCalledOnce();

  rerender(
    <VoiceBubble
      msg={{ id: "v1", from: "them", duration: 10, audioUrl: "https://example.test/voice.webm" }}
      playing
      onToggle={onToggle}
      onEnded={vi.fn()}
    />,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Hlasovú správu sa nepodarilo prehrať",
  );
  expect(playFail).toHaveBeenCalledOnce();

  render(
    <RecordButton
      recording={false}
      recLen={0}
      draft={{ url: "blob:preview", duration: 8, peaks: [0.3, 0.7] }}
      disabled={false}
      maxSeconds={60}
      onStart={vi.fn()}
      onCommit={vi.fn()}
      onCancel={vi.fn()}
    />,
  );
  const previewAudio = document.querySelectorAll("audio")[1]!;
  Object.defineProperty(previewAudio, "duration", {
    value: Number.POSITIVE_INFINITY,
    configurable: true,
  });
  Object.defineProperty(previewAudio, "currentTime", {
    value: 4,
    writable: true,
    configurable: true,
  });
  fireEvent.timeUpdate(previewAudio);
  expect(screen.getByRole("slider", { name: "Priebeh nahratej ukážky" })).toHaveAttribute(
    "aria-valuenow",
    "50",
  );
});

it("cleans up an already-sent message voice draft instead of reopening the recorder", async () => {
  vi.stubGlobal("Blob", NodeBlob);
  await saveVoiceDraft(["me", "match", "message"], {
    id: "already-sent-voice",
    blob: new NodeBlob(["audio"], { type: "audio/webm" }) as unknown as Blob,
    duration: 3,
    peaks: [0.4, 0.8],
  });
  mocks.messages.mockResolvedValue(
    page([
      {
        id: "already-sent-voice",
        from: "me",
        text: "",
        ts: 1,
        media: { kind: "audio", url: "https://example.test/v.webm", duration: 3 },
      },
    ]),
  );

  render(<Thread />);

  expect(await screen.findByRole("button", { name: "Prehrať hlasovku" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Hlasová správa" })).not.toBeInTheDocument();
  await waitFor(async () => {
    expect(await readVoiceDraft(["me", "match", "message"])).toBeUndefined();
  });
});
