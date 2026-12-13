import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { expect, it, vi } from "vitest";
import { ThreadSharedQuestion } from "./thread-shared-question";

const withdraw = vi.hoisted(() => vi.fn());
vi.mock("@/lib/shared-question", () => ({
  signQuestionVoice: async (path: string) => path,
  withdrawQuestionVoice: withdraw,
}));
vi.mock("@/lib/haptics", () => ({ useHaptic: () => vi.fn() }));
vi.mock("@/lib/theme-context", () => ({ useAppTheme: () => ({ palette: {} }) }));
vi.mock("@/lib/storage", () => ({ readLocalVoiceDraft: () => null }));
vi.mock("@/lib/supabase", () => ({}));
vi.mock("@/lib/uuid", () => ({}));
vi.mock("@/components/voice-pair", () => ({ VoicePair: () => null }));
vi.mock("@/components/voice-recorder-box", () => ({
  VoiceRecorderBox: ({ autoStart }: { autoStart: boolean }) => (autoStart ? "Nahrávam" : "Náhľad"),
}));
vi.mock("lucide-react-native", () => ({ ChevronDown: () => null, Mic: () => null }));
vi.mock("react-native", () => ({
  Text: ({ children }: React.PropsWithChildren) => <span>{children}</span>,
  View: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  ActivityIndicator: () => null,
  Pressable: ({ onPress, children }: React.PropsWithChildren<{ onPress: () => void }>) => (
    <button onClick={onPress}>{children}</button>
  ),
}));
vi.mock("@/components/thread-voice-player", () => ({
  ThreadVoicePlayer: ({ label }: { label: string }) => <button>Prehrať · {label}</button>,
}));

const question = {
  question: "Čo ťa teší?",
  own_answer: null,
  partner_answer: null,
  skipped: false,
  voice_required: true,
  own_voice_path: "mine",
};

function showQuestion(partner: string | null, own: string | null = "mine") {
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <ThreadSharedQuestion
        question={{ ...question, own_voice_path: own, partner_voice_path: partner }}
        matchId="match"
        userId="user"
        name="Eva"
        playingId={null}
        onPlay={vi.fn()}
        onReply={vi.fn()}
      />
    </QueryClientProvider>,
  );
  return client;
}

it("explains the gate and keeps the prompt visible while recording", () => {
  showQuestion("theirs", null);
  expect(screen.getByText(/Chat a nahrávky/)).toBeTruthy();
  fireEvent.click(screen.getByText("Nahrať odpoveď"));
  expect(screen.getByText(question.question)).toBeTruthy();
  expect(screen.getByText("Nahrávam")).toBeTruthy();
  expect(screen.queryByText("Prehrať · Eva")).toBeNull();
});

it("offers playback and withdrawal directly while waiting", async () => {
  withdraw.mockResolvedValue({ ...question, own_voice_path: null });
  const client = showQuestion(null);
  await screen.findByText("Prehrať · Tvoja odpoveď");
  fireEvent.click(screen.getByText("Vziať odpoveď späť"));
  expect(withdraw).toHaveBeenCalledWith("match", "mine");
  await waitFor(() =>
    expect(client.getQueryData(["shared-question", "match", "user"])).toMatchObject({
      own_voice_path: null,
    }),
  );
});

it("removes withdrawal when both recordings exist", async () => {
  showQuestion("theirs");
  await screen.findByText("Prehrať · Eva");
  fireEvent.click(screen.getByText("Tvoja nahrávka"));
  await screen.findByText("Prehrať · Tvoja odpoveď");
  expect(screen.queryByText("Vziať odpoveď späť")).toBeNull();
});
