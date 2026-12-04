import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { MessageCircle, X } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { AppState, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isMessageAlertAllowedNow } from "@/lib/message-alerts";
import { supabase } from "@/lib/supabase";
import { useAppTheme } from "@/lib/theme-context";

export function ForegroundMessageAlert({ userId }: { userId: string }) {
  const { palette } = useAppTheme();
  const { top } = useSafeAreaInsets();
  const router = useRouter();
  const client = useQueryClient();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let active = true;
    let dismissTimer: ReturnType<typeof setTimeout>;
    let refreshTimer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      if (!active) return;
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        void client.invalidateQueries({ queryKey: ["inbox", userId] });
      }, 100);
    };
    const channel = supabase
      .channel("inbox:" + userId)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        ({ new: row }) => {
          refresh();
          if (
            !active ||
            !row.sender_id ||
            row.sender_id === userId ||
            AppState.currentState !== "active" ||
            !isMessageAlertAllowedNow(userId)
          )
            return;
          setVisible(true);
          clearTimeout(dismissTimer);
          dismissTimer = setTimeout(() => setVisible(false), 4500);
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "matches", filter: "user_p=eq." + userId },
        refresh,
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "matches", filter: "user_q=eq." + userId },
        refresh,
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
  }, [client, userId]);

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
        borderRadius: 20,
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
        style={{ color: palette.foreground, fontWeight: "700", flex: 1, paddingVertical: 8 }}
      >
        Prišla nová správa
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          setVisible(false);
          router.navigate("/(tabs)/messages");
        }}
        style={{ minHeight: 44, paddingHorizontal: 8, justifyContent: "center" }}
      >
        <Text style={{ color: palette.accentInk, fontWeight: "700" }}>Správy</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Zavrieť upozornenie"
        onPress={() => setVisible(false)}
        style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
      >
        <X size={18} color={palette.mutedForeground} />
      </Pressable>
    </View>
  );
}
