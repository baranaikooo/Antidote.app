import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "expo-router";
import { MessageCircle, X } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { AppState, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isMessageAlertAllowedNow } from "@/lib/message-alerts";
import {
  presentLocalPushNotification,
  setActiveThreadMatchId,
} from "@/lib/notifications";
import { readSharedQuestion } from "@/lib/shared-question";
import { supabase } from "@/lib/supabase";
import { useAppLocale } from "@/lib/locale-context";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";
import { Radius } from "@/theme";

export function ForegroundMessageAlert({ userId }: { userId: string }) {
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
  const { top } = useSafeAreaInsets();
  const pathname = usePathname();
  const router = useRouter();
  const client = useQueryClient();
  const [alertMatchId, setAlertMatchId] = useState<string | null>(null);
  const [alertText, setAlertText] = useState(() =>
    t("Prišla nová správa", "Přišla nová zpráva", "New message"),
  );
  const [visible, setVisible] = useState(false);
  const pathnameRef = useRef(pathname);

  useEffect(() => {
    pathnameRef.current = pathname;
    const match = pathname.startsWith("/thread/") ? pathname.slice("/thread/".length) : null;
    setActiveThreadMatchId(match || null);
    if (match && alertMatchId === match) setVisible(false);
    return () => setActiveThreadMatchId(null);
  }, [alertMatchId, pathname]);

  useEffect(() => {
    let active = true;
    let dismissTimer: ReturnType<typeof setTimeout>;
    let refreshTimer: ReturnType<typeof setTimeout>;
    const showAlert = (
      text: string,
      channelId: "chat-messages-private" | "voice-replies-private" | "new-matches-private",
      matchId?: string,
    ) => {
      if (!active || !isMessageAlertAllowedNow(userId)) return;
      if (matchId && pathnameRef.current === `/thread/${matchId}`) return;
      void presentLocalPushNotification({
        title: "Antidote",
        body: text,
        matchId,
        channelId,
      }).catch(() => {});
      if (AppState.currentState === "active") {
        setAlertText(text);
        setAlertMatchId(matchId ?? null);
        setVisible(true);
        clearTimeout(dismissTimer);
        dismissTimer = setTimeout(() => setVisible(false), 4500);
      }
    };
    const refresh = () => {
      if (!active) return;
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        void client.invalidateQueries({ queryKey: ["inbox", userId] });
      }, 100);
    };
    const onMatchUpdate = ({
      new: next,
      old: previous,
    }: {
      new: Record<string, unknown>;
      old: Record<string, unknown>;
    }) => {
      refresh();
      const matchId = typeof next.id === "string" ? next.id : undefined;
      if (!matchId || next.shared_question_activity_at === previous?.shared_question_activity_at) {
        return;
      }
      if (pathnameRef.current === `/thread/${matchId}`) return;
      void readSharedQuestion(matchId)
        .then((q) => {
          if (!active || !q || q.skipped) return;
          if (q.partner_voice_path) {
            showAlert(
              t(
                "Máš novú hlasovú odpoveď",
                "Máš novou hlasovou odpověď",
                "You have a new voice reply",
              ),
              "voice-replies-private",
              matchId,
            );
          }
        })
        .catch(() => {});
    };
    const channel = supabase
      .channel("inbox:" + userId)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        ({ new: row }) => {
          refresh();
          if (!active || !row.sender_id || row.sender_id === userId) return;
          const matchId = typeof row.match_id === "string" ? row.match_id : undefined;
          const body = row.duration
            ? t("Prišla nová hlasová správa", "Přišla nová hlasová zpráva", "New voice message")
            : t("Prišla nová správa", "Přišla nová zpráva", "New message");
          showAlert(body, "chat-messages-private", matchId);
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "matches", filter: "user_p=eq." + userId },
        onMatchUpdate,
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "matches", filter: "user_q=eq." + userId },
        onMatchUpdate,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "conversation_reads",
          filter: "reader_id=eq." + userId,
        },
        refresh,
      )
      .subscribe((state) => {
        if (state === "SUBSCRIBED") refresh();
      });
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
      else setVisible(false);
    });
    return () => {
      active = false;
      clearTimeout(dismissTimer);
      clearTimeout(refreshTimer);
      appState.remove();
      void supabase.removeChannel(channel);
    };
  }, [client, t, userId]);

  if (!visible) return null;
  return (
    <View
      style={{
        position: "absolute",
        zIndex: 50,
        top: top + 8,
        left: 14,
        right: 14,
        maxWidth: 450,
        alignSelf: "center",
        backgroundColor: palette.surface,
        borderWidth: 1.5,
        borderColor: palette.glassBorder,
        borderRadius: Radius.lg,
        boxShadow: "0 8px 18px -8px #0005",
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 10,
        gap: 5,
      }}
    >
      <MessageCircle size={19} color={palette.accentInk} />
      <Text
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
        style={{ color: palette.foreground, fontFamily: typography.strong, flex: 1, paddingVertical: 8 }}
      >
        {alertText}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          setVisible(false);
          if (alertMatchId) router.push(`/thread/${alertMatchId}`);
          else router.navigate("/(tabs)/messages");
        }}
        style={{ minHeight: 44, paddingHorizontal: 8, justifyContent: "center" }}
      >
        <Text style={{ color: palette.accentInk, fontFamily: typography.strong }}>
          {alertMatchId
            ? t("Otvoriť", "Otevřít", "Open")
            : t("Správy", "Zprávy", "Messages")}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("Zavrieť upozornenie", "Zavřít upozornění", "Dismiss alert")}
        onPress={() => setVisible(false)}
        style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
      >
        <X size={18} color={palette.mutedForeground} />
      </Pressable>
    </View>
  );
}
