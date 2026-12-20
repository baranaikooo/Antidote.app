import { FlashList, type ViewToken } from "@shopify/flash-list";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFocusEffect, useIsFocused, useRouter } from "expo-router";
import { typography } from "@/typography";
import { VoicePair } from "@/components/voice-pair";
import { Clock, Mic } from "lucide-react-native";
import React, { memo, useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AntidoteLogo } from "@/components/antidote-logo";
import { MotionPressable } from "@/components/motion-pressable";
import { VideoAvatar } from "@/components/video-avatar";
import { useAuth } from "@/lib/auth-context";
import {
  fetchConversationInbox,
  inboxMessageLabel,
  type InboxConversation,
} from "@/lib/conversation-inbox";
import {
  fetchConversationPartners,
  type ConversationPartner,
} from "@/lib/conversations";
import { useDockScroll } from "@/lib/dock-scroll";
import { useHaptic } from "@/lib/haptics";
import { useInboxVideos } from "@/lib/inbox-videos";
import { useAppLocale } from "@/lib/locale-context";
import { useAppTheme } from "@/lib/theme-context";
import { Radius } from "@/theme";

const AnimatedInboxList = Animated.createAnimatedComponent(FlashList<InboxConversation>);
const avatarViewability = { itemVisiblePercentThreshold: 65, minimumViewTime: 150 };
// Inbox ranking may move the previously visible conversation all the way to the top.
const keepInboxOffset = { disabled: true };
const noConversations: InboxConversation[] = [];

function formatRelativeTime(ts?: number, locale: "sk" | "cs" | "en" = "sk"): string | null {
  if (!ts || !Number.isFinite(ts)) return null;
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return locale === "cs" ? "teď" : locale === "en" ? "now" : "teraz";
  if (diffMin < 60) {
    return locale === "cs"
      ? `před ${diffMin} min`
      : locale === "en"
        ? `${diffMin}m ago`
        : `pred ${diffMin} min`;
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return locale === "cs"
      ? `před ${diffHours} h`
      : locale === "en"
        ? `${diffHours}h ago`
        : `pred ${diffHours} h`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return locale === "cs" ? "včera" : locale === "en" ? "yesterday" : "včera";
  if (diffDays < 7) {
    return locale === "cs"
      ? `před ${diffDays} dny`
      : locale === "en"
        ? `${diffDays}d ago`
        : `pred ${diffDays} dňami`;
  }
  const tag = locale === "cs" ? "cs-CZ" : locale === "en" ? "en-US" : "sk-SK";
  return new Date(ts).toLocaleDateString(tag, { day: "numeric", month: "numeric" });
}

export function MessagesScreen() {
  const onDockScroll = useDockScroll("messages");
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
  const { user } = useAuth();
  const router = useRouter();
  const isFocused = useIsFocused();
  const haptic = useHaptic();
  const insets = useSafeAreaInsets();
  const client = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [visibleIds, setVisibleIds] = useState<Set<string>>(() => new Set());
  const pendingVisibleIds = useRef(visibleIds);
  const scrolling = useRef(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const updateVisibleAvatars = useCallback(() => {
    const next = pendingVisibleIds.current;
    setVisibleIds((previous) =>
      previous.size === next.size && [...next].every((id) => previous.has(id)) ? previous : next,
    );
  }, []);
  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<InboxConversation>[] }) => {
      pendingVisibleIds.current = new Set(viewableItems.map(({ item }) => item.id));
      if (!scrolling.current) updateVisibleAvatars();
    },
    [updateVisibleAvatars],
  );
  const beginScroll = useCallback(() => {
    clearTimeout(settleTimer.current);
    scrolling.current = true;
  }, []);
  const settleScroll = useCallback(() => {
    clearTimeout(settleTimer.current);
    scrolling.current = false;
    updateVisibleAvatars();
  }, [updateVisibleAvatars]);
  const endDrag = useCallback(() => {
    // Let a fling start before mounting video players for newly visible rows.
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(settleScroll, 160);
  }, [settleScroll]);
  useFocusEffect(
    useCallback(() => {
      settleScroll();
      return () => clearTimeout(settleTimer.current);
    }, [settleScroll]),
  );

  const openThread = useCallback(
    (id: string) => {
      haptic("tap");
      router.push(`/thread/${id}`);
    },
    [haptic, router],
  );

  const inboxQuery = useQuery({
    queryKey: ["inbox", user?.id],
    enabled: Boolean(user?.id),
    queryFn: () => fetchConversationInbox(user!.id),
  });

  const conversations = inboxQuery.data?.conversations ?? noConversations;
  const partnerIds = useMemo(() => conversations.map((c) => c.matchId).sort(), [conversations]);

  const partnersQuery = useQuery({
    queryKey: ["inbox-partners", user?.id, partnerIds],
    enabled: partnerIds.length > 0,
    queryFn: () => fetchConversationPartners(partnerIds),
    placeholderData: keepPreviousData,
  });
  const unlockedVideosQuery = useInboxVideos(user?.id, conversations);
  useFocusEffect(
    useCallback(() => {
      if (user?.id) {
        void client.invalidateQueries({ queryKey: ["inbox", user.id] });
      }
    }, [client, user?.id]),
  );

  const refresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        inboxQuery.refetch(),
        partnerIds.length ? partnersQuery.refetch() : undefined,
        conversations.length ? unlockedVideosQuery.refetch() : undefined,
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  const partnersById = useMemo(
    () => new Map<string, ConversationPartner>((partnersQuery.data ?? []).map((p) => [p.id, p])),
    [partnersQuery.data],
  );

  const availableConversations = useMemo(
    () => conversations.filter((c) => partnersById.has(c.matchId)),
    [conversations, partnersById],
  );
  const unreadCount = useMemo(
    () => availableConversations.filter((c) => c.unread).length,
    [availableConversations],
  );

  const visibleConversations = useMemo(() => {
    const filtered = unreadOnly
      ? availableConversations.filter((c) => c.unread)
      : availableConversations;
    return [
      ...filtered.filter((c) => c.hasVoiceDraft),
      ...filtered.filter((c) => !c.hasVoiceDraft && c.questionStage === "your_turn"),
      ...filtered.filter((c) => !c.hasVoiceDraft && c.questionStage !== "your_turn"),
    ];
  }, [availableConversations, unreadOnly]);

  const loading = inboxQuery.isLoading || (partnerIds.length > 0 && partnersQuery.isLoading);
  const failed = inboxQuery.isError || partnersQuery.isError;

  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <View
        style={{
          paddingTop: insets.top + 12,
          paddingBottom: 14,
          paddingHorizontal: 18,
          gap: 12,
        }}
      >
        <AntidoteLogo size={24} />
        <View
          style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
        >
          <Text
            accessibilityRole="header"
            style={{
              color: palette.foreground,
              fontSize: 34,
              fontFamily: typography.title,
              letterSpacing: -1,
            }}
          >
            {t("Správy", "Zprávy", "Messages")}
          </Text>
        </View>
        {availableConversations.length >= 3 && (
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: !unreadOnly }}
              onPress={() => {
                if (!unreadOnly) return;
                haptic("tick");
                setUnreadOnly(false);
              }}
              style={{
                minHeight: 44,
                paddingHorizontal: 14,
                justifyContent: "center",
                borderRadius: Radius.pill,
                backgroundColor: !unreadOnly ? palette.foreground : palette.surface,
                borderWidth: !unreadOnly ? 0 : 1,
                borderColor: palette.border,
              }}
            >
              <Text
                style={{
                  color: !unreadOnly ? palette.background : palette.foreground,
                  fontFamily: typography.strong,
                  fontSize: 13,
                }}
              >
                {t("Všetky", "Všechny", "All")}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: unreadOnly }}
              onPress={() => {
                if (unreadOnly) return;
                haptic("tick");
                setUnreadOnly(true);
              }}
              style={{
                minHeight: 44,
                paddingHorizontal: 14,
                justifyContent: "center",
                borderRadius: Radius.pill,
                backgroundColor: unreadOnly ? palette.foreground : palette.surface,
                borderWidth: unreadOnly ? 0 : 1,
                borderColor: palette.border,
              }}
            >
              <Text
                style={{
                  color: unreadOnly ? palette.background : palette.foreground,
                  fontFamily: typography.strong,
                  fontSize: 13,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {unreadCount > 0
                  ? t(
                      `Neprečítané (${unreadCount})`,
                      `Nepřečtené (${unreadCount})`,
                      `Unread (${unreadCount})`,
                    )
                  : t("Neprečítané", "Nepřečtené", "Unread")}
              </Text>
            </Pressable>
          </View>
        )}
      </View>

      {failed && (
        <View style={{ paddingHorizontal: 18, paddingVertical: 8, gap: 6 }}>
          <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
            {t(
              "Rozhovory sa nepodarilo načítať.",
              "Rozhovory se nepodařilo načíst.",
              "Could not load conversations.",
            )}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={refresh}
            style={{ minHeight: 44, alignSelf: "flex-start", justifyContent: "center" }}
          >
            <Text style={{ color: palette.accentInk, fontFamily: typography.strong }}>
              {t("Skúsiť znova", "Zkusit znovu", "Try again")}
            </Text>
          </Pressable>
        </View>
      )}
      {!failed && loading && availableConversations.length === 0 ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="large" color={palette.accent} />
        </View>
      ) : failed && availableConversations.length === 0 ? null : availableConversations.length === 0 ? (
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: 28,
            paddingBottom: 120 + insets.bottom,
            gap: 10,
          }}
        >
          <VoicePair width={164} />
          <Text style={{ color: palette.foreground, fontSize: 25, fontFamily: typography.title }}>
            {t("Zatiaľ žiadne správy", "Zatím žádné zprávy", "No messages yet")}
          </Text>
          <Text
            style={{
              color: palette.mutedForeground,
              fontSize: 14,
              textAlign: "center",
              lineHeight: 20,
            }}
          >
            {t(
              "Rozhovor tu uvidíš, keď jeden z vás nahrá odpoveď na spoločnú otázku.",
              "Rozhovor tady uvidíš, jakmile jeden z vás nahraje odpověď na společnou otázku.",
              "You'll see a chat here once one of you records a reply to the shared question.",
            )}
          </Text>
          <MotionPressable
            accessibilityRole="button"
            onPress={() => {
              haptic("tap");
              router.navigate("/(tabs)");
            }}
            style={{
              marginTop: 6,
              minHeight: 48,
              paddingHorizontal: 20,
              justifyContent: "center",
              borderRadius: Radius.pill,
              backgroundColor: palette.accent,
            }}
          >
            <Text style={{ color: palette.accentForeground, fontFamily: typography.strong }}>
              {t("Prejsť do Spojení", "Přejít do Spojení", "Go to Matches")}
            </Text>
          </MotionPressable>
        </View>
      ) : visibleConversations.length === 0 ? (
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: 28,
            paddingBottom: 120 + insets.bottom,
            gap: 12,
          }}
        >
          <Text style={{ color: palette.foreground, fontSize: 22, fontFamily: typography.title }}>
            {t("Žiadne neprečítané správy", "Žádné nepřečtené zprávy", "No unread messages")}
          </Text>
          <MotionPressable
            accessibilityRole="button"
            onPress={() => {
              haptic("tick");
              setUnreadOnly(false);
            }}
            style={{
              minHeight: 44,
              paddingHorizontal: 18,
              justifyContent: "center",
              borderRadius: Radius.pill,
              backgroundColor: palette.surface,
            }}
          >
            <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>
              {t("Zobraziť všetky", "Zobrazit všechny", "Show all")}
            </Text>
          </MotionPressable>
        </View>
      ) : (
        <AnimatedInboxList
          onScroll={onDockScroll}
          onScrollBeginDrag={beginScroll}
          onScrollEndDrag={endDrag}
          onMomentumScrollBegin={beginScroll}
          onMomentumScrollEnd={settleScroll}
          scrollEventThrottle={16}
          data={visibleConversations}
          maintainVisibleContentPosition={keepInboxOffset}
          viewabilityConfig={avatarViewability}
          onViewableItemsChanged={onViewableItemsChanged}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={palette.accent}
            />
          }
          contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 4, paddingBottom: 120 + insets.bottom }}
          ItemSeparatorComponent={({ leadingItem }) =>
            leadingItem?.hasVoiceDraft || leadingItem?.questionStage === "your_turn" ? (
              <View style={{ height: 8 }} />
            ) : (
              <View
                style={{
                  height: 1,
                  marginLeft: 60,
                  backgroundColor: palette.border,
                }}
              />
            )
          }
          renderItem={({ item, index, target }) => {
            const partner = partnersById.get(item.matchId);
            if (!partner) return null;
            const waitingVoice = Boolean(item.hasVoiceDraft || item.questionStage === "your_turn");
            const prev = index > 0 ? visibleConversations[index - 1] : undefined;
            const prevWaitingVoice = prev
              ? Boolean(prev.hasVoiceDraft || prev.questionStage === "your_turn")
              : null;
            const hasAnyWaiting = visibleConversations.some(
              (c) => c.hasVoiceDraft || c.questionStage === "your_turn",
            );
            const sectionTitle =
              hasAnyWaiting && waitingVoice !== prevWaitingVoice
                ? waitingVoice
                  ? t("Čaká na tvoj hlas", "Čeká na tvůj hlas", "Waiting for your voice")
                  : t("Rozhovory", "Rozhovory", "Conversations")
                : null;
            return (
              <View>
                {sectionTitle && (
                  <Text
                    accessibilityRole="header"
                    style={{
                      color: palette.mutedForeground,
                      fontFamily: typography.strong,
                      fontSize: 13,
                      paddingTop: index === 0 ? 6 : 18,
                      paddingBottom: 4,
                    }}
                  >
                    {sectionTitle}
                  </Text>
                )}
                <InboxRow
                  item={item}
                  partner={partner}
                  openThread={openThread}
                  videoUrl={
                    isFocused && target === "Cell" && visibleIds.has(item.id)
                      ? unlockedVideosQuery.data?.[partner.id]
                      : undefined
                  }
                />
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const InboxRow = memo(function InboxRow({
  item,
  partner,
  openThread,
  videoUrl,
}: {
  item: InboxConversation;
  partner: ConversationPartner;
  openThread: (id: string) => void;
  videoUrl: string | undefined;
}) {
  const { palette } = useAppTheme();
  const { locale, t } = useAppLocale();
  const last = item.preview;
  const timeLabel = formatRelativeTime(last?.ts ?? item.createdAt, locale);
  const pendingVoice = item.hasVoiceDraft || (!last && item.questionStage === "your_turn");
  const StatusIcon = pendingVoice ? Mic : !last && item.questionStage === "waiting" ? Clock : null;
  const previewColor = pendingVoice ? palette.accentInk : palette.mutedForeground;
  const stageLabel = item.questionStage
    ? {
        your_turn: t(
          "Si na rade · Nahraj odpoveď",
          "Jsi na řadě · Nahraj odpověď",
          "Your turn · Record reply",
        ),
        waiting: t("Čakáš na odpoveď", "Čekáš na odpověď", "Waiting for reply"),
        ready: t("Môžete si písať", "Můžete si psát", "You can chat now"),
      }[item.questionStage]
    : t("Spoločná otázka", "Společná otázka", "Shared question");
  const preview = item.hasVoiceDraft
    ? t("Pokračovať v nahrávke", "Pokračovat v nahrávce", "Continue recording")
    : last
      ? inboxMessageLabel(last, locale)
      : stageLabel;

  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={
        item.unread
          ? `${partner.name}, ${t("neprečítané", "nepřečtené", "unread")}, ${preview}`
          : undefined
      }
      onPress={() => openThread(item.id)}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingVertical: pendingVoice ? 12 : 14,
        paddingHorizontal: pendingVoice ? 12 : 0,
        borderRadius: pendingVoice ? Radius.lg : 0,
        borderCurve: pendingVoice ? "continuous" : undefined,
        backgroundColor: pendingVoice ? palette.muted : "transparent",
        borderWidth: pendingVoice ? 1 : 0,
        borderColor: pendingVoice ? palette.border : "transparent",
      }}
    >
      <VideoAvatar
        videoUrl={videoUrl}
        name={partner.name}
        seed={partner.id}
        unread={Boolean(item.unread)}
      />
      <View style={{ flex: 1, gap: 4 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              color: palette.foreground,
              fontSize: 16,
              fontFamily: item.unread ? typography.title : typography.emphasis,
            }}
          >
            {partner.name}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {timeLabel && (
              <Text style={{ color: palette.mutedForeground, fontSize: 12, fontVariant: ["tabular-nums"] }}>
                {timeLabel}
              </Text>
            )}
            {item.unread && (
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: Radius.pill,
                  backgroundColor: palette.accent,
                }}
              />
            )}
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {StatusIcon && <StatusIcon size={14} color={previewColor} strokeWidth={2} />}
          <Text
            numberOfLines={StatusIcon ? 2 : 1}
            style={{
              flexShrink: 1,
              color: previewColor,
              fontSize: 14,
              lineHeight: 20,
              fontFamily: pendingVoice ? typography.emphasis : typography.body,
            }}
          >
            {preview}
          </Text>
        </View>
      </View>
      {pendingVoice && (
        <View
          style={{
            paddingHorizontal: 11,
            paddingVertical: 6,
            borderRadius: Radius.pill,
            backgroundColor: palette.accent,
          }}
        >
          <Text
            style={{
              color: palette.accentForeground,
              fontSize: 12,
              fontFamily: typography.strong,
            }}
          >
            {item.hasVoiceDraft
              ? t("Dokončiť", "Dokončit", "Finish")
              : t("Nahrať", "Nahrát", "Record")}
          </Text>
        </View>
      )}
    </MotionPressable>
  );
});
