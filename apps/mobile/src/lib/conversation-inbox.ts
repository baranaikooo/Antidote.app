import { pickLocaleText, type AppLocale } from "@antidote/shared";
import type { Conversation } from "@antidote/shared/resonance";
import { listLocalVoiceDraftKeys } from "./storage";
import { supabase } from "./supabase";

export type InboxMessage = {
  id: string;
  from: "me" | "them";
  text: string;
  kind: "voice" | "media" | "text";
  ts: number;
};

type QuestionStage = "your_turn" | "waiting" | "ready";

export type InboxConversation = Conversation & {
  hasVoiceDraft?: boolean;
  preview?: InboxMessage;
  questionStage?: QuestionStage;
};

type InboxRow = {
  match_id: string;
  partner_id: string;
  status: "active" | "deleted";
  created_at: string;
  message_id: string | null;
  sender_id: string | null;
  message_text: string | null;
  duration: number | null;
  has_media: boolean;
  message_at: string | null;
  unread: boolean;
  question_stage?: QuestionStage | null;
};

export async function fetchConversationInbox(userId: string) {
  const result = await supabase.rpc("get_conversation_inbox_with_question_stage");
  const draftKeys = listLocalVoiceDraftKeys(userId);
  const { data, error } =
    result.error?.code === "PGRST202" ? await supabase.rpc("get_conversation_inbox") : result;
  if (error) throw error;

  const rows = (data ?? []) as InboxRow[];
  const conversations: InboxConversation[] = [];
  const excluded = new Set<string>();
  const answerDrafts = new Set(draftKeys.filter((k) => k[2] === "answer").map((k) => k[1]));
  const messageDrafts = new Set(draftKeys.filter((k) => k[2] === "message").map((k) => k[1]));

  for (const row of rows) {
    const hasAnswerDraft = answerDrafts.delete(row.match_id);
    if (row.status === "deleted") {
      excluded.add(row.partner_id);
    } else {
      conversations.push({
        id: row.match_id,
        matchId: row.partner_id,
        status: "active",
        messages: [],
        unread: row.unread,
        hasVoiceDraft:
          messageDrafts.has(row.match_id) ||
          (hasAnswerDraft &&
            (row.question_stage === "your_turn" || (!row.question_stage && !row.message_id))),
        questionStage: row.question_stage ?? undefined,
        createdAt: Date.parse(row.created_at),
        preview:
          row.message_id && row.message_at
            ? {
                id: row.message_id,
                from: row.sender_id === userId ? "me" : "them",
                text: row.message_text ?? "",
                kind: row.duration !== null ? "voice" : row.has_media ? "media" : "text",
                ts: Date.parse(row.message_at),
              }
            : undefined,
      });
    }
  }

  if (answerDrafts.size) {
    const { data: matches, error: matchesErr } = await supabase
      .from("matches")
      .select("id, user_p, user_q, created_at")
      .in("id", [...answerDrafts])
      .eq("status", "active");
    if (matchesErr) throw matchesErr;
    for (const match of matches ?? []) {
      const partner =
        match.user_p === userId ? match.user_q : match.user_q === userId ? match.user_p : null;
      if (!partner) continue;
      conversations.push({
        id: match.id,
        matchId: partner,
        status: "active",
        messages: [],
        unread: false,
        createdAt: Date.parse(match.created_at),
        questionStage: "your_turn",
        hasVoiceDraft: true,
      });
    }
  }

  return { conversations, excluded };
}

export async function markConversationRead(matchId: string, messageId: string) {
  const { error } = await supabase.rpc("mark_conversation_read", {
    p_match_id: matchId,
    p_message_id: messageId,
  });
  if (error) throw error;
}

export async function hasConversationPilotResponse(matchId: string) {
  const { data, error } = await supabase
    .from("conversation_pilot_responses")
    .select("match_id")
    .eq("match_id", matchId)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export async function submitConversationPilotResponse(matchId: string, wouldContinue: boolean) {
  const { data, error } = await supabase.rpc("submit_conversation_pilot_response", {
    p_match_id: matchId,
    p_would_continue: wouldContinue,
  });
  if (error || data !== true) throw error ?? new Error("Feedback unavailable");
}

export function inboxMessageLabel(message: InboxMessage, locale: AppLocale = "sk") {
  return (
    (message.from === "me" ? pickLocaleText(locale, "Ty: ", "Ty: ", "You: ") : "") +
    (message.text ||
      (message.kind === "voice"
        ? pickLocaleText(locale, "Hlasová správa", "Hlasová zpráva", "Voice message")
        : pickLocaleText(locale, "Príloha", "Příloha", "Attachment")))
  );
}
