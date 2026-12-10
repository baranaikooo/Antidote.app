import { FlashList, type ViewToken } from "@shopify/flash-list";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFocusEffect, useIsFocused, useRouter } from "expo-router";
import { ChevronRight, MessageCircle } from "lucide-react-native";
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
  fetchUnlockedConversationVideos,
  type ConversationPartner,
} from "@/lib/conversations";
import { useDockScroll } from "@/lib/dock-scroll";
import { useHaptic } from "@/lib/haptics";
import { useAppTheme } from "@/lib/theme-context";

const AnimatedInboxList = Animated.createAnimatedComponent(FlashList<InboxConversation>);
const avatarViewability = { itemVisiblePercentThreshold: 65, minimumViewTime: 150 };
// Inbox ranking may move the previously visible conversation all the way to the top.
const keepInboxOffset = { disabled: true };
const noConversations: InboxConversation[] = [];

function formatRelativeTime(ts?: number): string | null {
  if (!ts || !Number.isFinite(ts)) return null;
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return "teraz";
  if (diffMin < 60) return `pred ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `pred ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "včera";
  if (diffDays < 7) return `pred ${diffDays} dňami`;
  return new Date(ts).toLocaleDateString("sk-SK", { day: "numeric", month: "numeric" });
}

export function MessagesScreen() {
  const onDockScroll = useDockScroll("messages");
  const { palette } = useAppTheme();
  const { user } = useAuth();
  const router = useRouter();
  const isFocused = useIsFocused();
  const haptic = useHaptic();
  const insets = useSafeAreaInsets();
  const client = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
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
  const matchIds = useMemo(() => conversations.map((c) => c.id).sort(), [conversations]);

  const partnersQuery = useQuery({
    queryKey: ["inbox-partners", user?.id, partnerIds],
    enabled: partnerIds.length > 0,
    queryFn: () => fetchConversationPartners(partnerIds),
    placeholderData: keepPreviousData,
  });
  const unlockedVideosQuery = useQuery({
    queryKey: ["inbox-unlocked-videos", user?.id, matchIds],
    enabled: Boolean(user?.id && matchIds.length > 0),
    queryFn: () => fetchUnlockedConversationVideos(matchIds, user!.id),
    placeholderData: keepPreviousData,
    staleTime: 15 * 60_000,
    gcTime: 30 * 60_000,
  });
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
        matchIds.length ? unlockedVideosQuery.refetch() : undefined,
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  const partnersById = useMemo(
    () => new Map<string, ConversationPartner>((partnersQuery.data ?? []).map((p) => [p.id, p])),
    [partnersQuery.data],
  );

  const visibleConversations = useMemo(() => {
    const available = conversations.filter((c) => partnersById.has(c.matchId));
    return [
      ...available.filter((c) => c.hasVoiceDraft),
      ...available.filter((c) => !c.hasVoiceDraft && c.questionStage === "your_turn"),
      ...available.filter((c) => !c.hasVoiceDraft && c.questionStage !== "your_turn"),
    ];
  }, [conversations, partnersById]);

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
          borderBottomWidth: 1,
          borderBottomColor: palette.border,
        }}
      >
        <AntidoteLogo size={24} />
        <View
          style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
        >
          <Text style={{ color: palette.foreground, fontSize: 28, fontWeight: "800" }}>Správy</Text>
          <Pressable
            onPress={() => {
              haptic("tap");
              router.navigate("/(tabs)");
            }}
            style={{
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderRadius: 999,
              backgroundColor: conversations.length > 0 ? palette.surface : palette.accent,
              borderWidth: conversations.length > 0 ? 1 : 0,
              borderColor: palette.border,
            }}
          >
            <Text
              style={{
                color: conversations.length > 0 ? palette.foreground : "#ffffff",
                fontWeight: "700",
                fontSize: 13,
              }}
            >
              Nájsť spojenie
            </Text>
          </Pressable>
        </View>
      </View>

      {failed && (
        <View style={{ paddingHorizontal: 18, paddingVertical: 8, gap: 6 }}>
          <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
            Rozhovory sa nepodarilo načítať.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={refresh}
            style={{ minHeight: 44, alignSelf: "flex-start", justifyContent: "center" }}
          >
            <Text style={{ color: palette.accentInk, fontWeight: "700" }}>Skúsiť znova</Text>
          </Pressable>
        </View>
      )}
      {!failed && loading && visibleConversations.length === 0 ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="large" color={palette.accent} />
        </View>
      ) : failed && visibleConversations.length === 0 ? null : visibleConversations.length === 0 ? (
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
          <MessageCircle size={30} color={palette.accent} />
          <Text style={{ color: palette.foreground, fontSize: 18, fontWeight: "700" }}>
            Zatiaľ žiadne správy
          </Text>
          <Text
            style={{
              color: palette.mutedForeground,
              fontSize: 14,
              textAlign: "center",
              lineHeight: 20,
            }}
          >
            Keď jeden z vás odpovie na spoločnú otázku, rozhovor sa objaví tu.
          </Text>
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
          contentContainerStyle={{ padding: 14, paddingBottom: 120 + insets.bottom }}
          renderItem={({ item, target }) => {
            const partner = partnersById.get(item.matchId);
            if (!partner) return null;
            return (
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
  const last = item.preview;
  const timeLabel = formatRelativeTime(last?.ts ?? item.createdAt);
  const stageLabel = item.questionStage
    ? {
        your_turn: "Čaká na tvoju odpoveď",
        waiting: "Tvoja odpoveď je uložená · čakáš na odpoveď",
        ready: "Obaja ste odpovedali · chat je otvorený",
      }[item.questionStage]
    : "Spoločná otázka";

  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={item.unread ? partner.name + ", neprečítané" : undefined}
      onPress={() => openThread(item.id)}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        padding: 14,
        marginBottom: 10,
        borderRadius: 20,
        borderCurve: "continuous",
        backgroundColor: palette.surface,
        borderWidth: 1,
        borderColor: item.unread ? palette.accent : palette.border,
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
              fontWeight: item.unread ? "800" : "600",
            }}
          >
            {partner.name}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {timeLabel && (
              <Text style={{ color: palette.mutedForeground, fontSize: 12 }}>
                {timeLabel}
              </Text>
            )}
            {item.unread && (
              <View
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: 999,
                  backgroundColor: palette.accent,
                }}
              />
            )}
          </View>
        </View>

        <Text
          numberOfLines={1}
          style={{
            color:
              item.hasVoiceDraft || item.questionStage === "your_turn"
                ? palette.accentInk
                : palette.mutedForeground,
            fontSize: 13,
            fontWeight: item.hasVoiceDraft ? "600" : "400",
          }}
        >
          {item.hasVoiceDraft
            ? "Pokračovať v nahrávke"
            : last
              ? inboxMessageLabel(last)
              : stageLabel}
        </Text>
      </View>
      <ChevronRight size={18} color={palette.mutedForeground} />
    </MotionPressable>
  );
});
