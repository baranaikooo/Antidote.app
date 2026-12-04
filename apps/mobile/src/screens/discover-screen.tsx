import Slider from "@expo/ui/community/slider";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  MessageCircle,
  Radar,
  RefreshCw,
  SlidersHorizontal,
  X,
} from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  PRIORITY_CATEGORIES,
  computeMatchCompatibility,
  recommendationReason,
  toRankedMatch,
  type Orientation,
  type RankedMatch,
  type RecommendationRow,
} from "@antidote/shared";
import { AntidoteLogo } from "@/components/antidote-logo";
import { MatchCardIdentity, ProfileCardDetails } from "@/components/profile-card-details";
import { useAuth } from "@/lib/auth-context";
import { fetchConversationInbox } from "@/lib/conversation-inbox";
import { fetchConversationPartners } from "@/lib/conversations";
import { useHaptic } from "@/lib/haptics";
import { getOrCreateMatch, getSignedMediaUrl, supabase } from "@/lib/supabase";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";

const WORLDWIDE_RADIUS = 500;
const MIN_SEARCH_RADIUS = 5;
const SEARCH_RADIUS_STEP = 5;
const SEARCH_TARGETS = [
  { value: "male", label: "Mužov" },
  { value: "female", label: "Ženy" },
  { value: "all", label: "Všetkých" },
] as const;

function formatSearchRange(radius: number) {
  return radius >= WORLDWIDE_RADIUS ? "Celý svet" : `Do ${radius} km`;
}

function normalizeSearchRadius(radius: number) {
  if (!Number.isFinite(radius)) return WORLDWIDE_RADIUS;
  const steppedRadius = Math.round(radius / SEARCH_RADIUS_STEP) * SEARCH_RADIUS_STEP;
  return Math.min(WORLDWIDE_RADIUS, Math.max(MIN_SEARCH_RADIUS, steppedRadius));
}

export function DiscoverScreen() {
  const { palette } = useAppTheme();
  const { user, profile, setProfile } = useAuth();
  const router = useRouter();
  const haptic = useHaptic();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const savedRadius = normalizeSearchRadius(profile?.radiusKm ?? WORLDWIDE_RADIUS);
  const savedOrientation = profile?.orientation ?? "bi";

  const [index, setIndex] = useState(0);
  const [startingChat, setStartingChat] = useState(false);
  const openingChat = useRef(false);
  const [openError, setOpenError] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftRadius, setDraftRadius] = useState(savedRadius);
  const [draftOrientation, setDraftOrientation] = useState<Orientation>(savedOrientation);
  const [savingFilters, setSavingFilters] = useState(false);
  const [filterError, setFilterError] = useState(false);
  const hasChanges = draftRadius !== savedRadius || draftOrientation !== savedOrientation;

  const matchesKey = ["discover", user?.id, savedRadius, savedOrientation];
  const matchesQuery = useQuery({
    queryKey: matchesKey,
    enabled: Boolean(user?.id && profile?.topPriority),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_recommended_profiles", { max_limit: 100 });
      if (error) throw error;
      return ((data ?? []) as RecommendationRow[]).map(toRankedMatch);
    },
  });
  const inbox = useQuery({
    queryKey: ["inbox", user?.id],
    enabled: Boolean(user?.id),
    queryFn: () => fetchConversationInbox(user!.id),
  });
  const unread = inbox.data?.conversations.find((conversation) => conversation.unread);
  const replyPartner = useQuery({
    queryKey: ["discover-reply", user?.id, unread?.matchId],
    enabled: Boolean(unread?.matchId),
    queryFn: () => fetchConversationPartners([unread!.matchId]),
  }).data?.[0];

  const conversationPartners = new Set(inbox.data?.conversations.map(({ matchId }) => matchId));
  const loadingMatches = matchesQuery.isLoading || inbox.isLoading;
  const candidates = (loadingMatches ? [] : (matchesQuery.data ?? []))
    .filter(({ id }) => !inbox.data?.excluded.has(id) && !conversationPartners.has(id))
    .slice(0, 3);
  const activeIndex = Math.max(0, Math.min(index, candidates.length - 1));
  const current: RankedMatch | undefined = candidates[activeIndex];
  const currentId = current?.id;
  useEffect(() => {
    if (!currentId || !user?.id) return;
    void supabase
      .rpc("record_matching_pilot_exposure", {
        p_candidate_id: currentId,
        p_position: activeIndex + 1,
      })
      .then(() => {});
  }, [currentId, activeIndex, user?.id]);

  const voiceQuery = useQuery({
    queryKey: ["voice-intro-url", user?.id, current?.voiceIntroPath],
    enabled: Boolean(current?.voiceIntroPath),
    queryFn: () => getSignedMediaUrl("voice-intros", current!.voiceIntroPath!),
    staleTime: 60_000,
  });

  function selectProfile(position: number) {
    if (position === activeIndex || position < 0 || position >= candidates.length) return;
    haptic("tap");
    setOpenError(false);
    setIndex(position);
  }
  const swipe = PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy }) =>
      Math.abs(dx) > 18 && Math.abs(dx) > Math.abs(dy) * 1.2,
    onPanResponderRelease: (_, { dx, dy }) => {
      if (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        selectProfile(activeIndex + (dx < 0 ? 1 : -1));
      }
    },
  });

  async function openChat(match: RankedMatch) {
    if (!user?.id || openingChat.current) return;
    openingChat.current = true;
    haptic("medium");
    setStartingChat(true);
    setOpenError(false);
    try {
      const created = await getOrCreateMatch(user.id, match.id, match.score);
      void queryClient.invalidateQueries({ queryKey: ["inbox", user.id] });
      if (!created || created.status !== "active") {
        queryClient.setQueryData<RankedMatch[]>(matchesKey, (previous) =>
          previous?.filter(({ id }) => id !== match.id),
        );
        return;
      }
      router.push(`/thread/${created.id}`);
    } catch {
      haptic("error");
      setOpenError(true);
    } finally {
      openingChat.current = false;
      setStartingChat(false);
    }
  }

  async function applyFilters() {
    if (!user?.id || savingFilters || !hasChanges) return;
    setSavingFilters(true);
    setFilterError(false);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ radius_km: draftRadius, orientation: draftOrientation })
        .eq("id", user.id);
      if (error) throw error;
      setIndex(0);
      setProfile((previous) =>
        previous?.id === user.id
          ? { ...previous, radiusKm: draftRadius, orientation: draftOrientation }
          : previous,
      );
      setFilterOpen(false);
      haptic("success");
    } catch {
      setFilterError(true);
      haptic("error");
    } finally {
      setSavingFilters(false);
    }
  }

  const sharedReason =
    current &&
    recommendationReason(profile?.topPriority, current.top_priority, undefined, current.distanceKm);
  const distanceReason =
    current &&
    recommendationReason(undefined, current.top_priority, savedRadius, current.distanceKm);
  const priorityLabel = PRIORITY_CATEGORIES.find(({ id }) => id === current?.top_priority)?.label;
  const reason =
    sharedReason ?? distanceReason ?? (priorityLabel && `Najvyššia priorita: ${priorityLabel}`);
  const compatibility = current
    ? computeMatchCompatibility({
        viewerPriorities: profile?.priorityDistribution,
        viewerTopPriority: profile?.topPriority,
        candidatePriorities: current.priorityDistribution,
        candidateTopPriority: current.top_priority,
        viewerSong: profile?.favoriteSong,
        candidateSong: current.favoriteSong,
      })
    : null;

  const panel = {
    backgroundColor: palette.surface,
    borderRadius: 24,
    borderCurve: "continuous" as const,
    borderWidth: 1,
    borderColor: palette.border,
  };
  const button = {
    backgroundColor: palette.muted,
    minHeight: 44,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderRadius: 999,
    paddingHorizontal: 12,
    flexDirection: "row" as const,
    gap: 6,
  };
  const accentButton = { ...button, backgroundColor: palette.accent, minHeight: 50 };
  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 12,
          paddingBottom: 96 + insets.bottom,
          paddingHorizontal: 18,
          gap: 14,
        }}
      >
        <AntidoteLogo size={24} />
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <Text
            accessibilityRole="header"
            style={{ color: palette.foreground, fontSize: 32, fontFamily: typography.title }}
          >
            Spojenia
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Filtre odporúčaní, aktuálne ${formatSearchRange(savedRadius)}`}
            accessibilityState={{ expanded: filterOpen }}
            onPress={() => {
              haptic("tap");
              setDraftRadius(savedRadius);
              setDraftOrientation(savedOrientation);
              setFilterError(false);
              setFilterOpen(true);
            }}
            style={{
              ...button,
              backgroundColor: palette.glassBgStrong,
              borderWidth: 1,
              borderColor: palette.glassBorder,
            }}
          >
            <SlidersHorizontal size={15} color={palette.foreground} />
            <Text style={{ color: palette.foreground, fontSize: 13, fontWeight: "700" }}>
              Filtre
            </Text>
            <Text style={{ color: palette.mutedForeground, fontSize: 13 }}>
              {formatSearchRange(savedRadius)}
            </Text>
          </Pressable>
        </View>

        {unread && replyPartner && (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(`/thread/${unread.id}`)}
            style={{ ...button, ...panel, justifyContent: "space-between", paddingVertical: 8 }}
          >
            <MessageCircle size={20} color={palette.accentInk} />
            <Text numberOfLines={1} style={{ color: palette.foreground, flex: 1 }}>
              Nová správa · {replyPartner.name}
            </Text>
            <ChevronRight size={20} color={palette.foreground} />
          </Pressable>
        )}

        {current ? (
          <View {...swipe.panHandlers} style={{ gap: 12 }}>
            {candidates.length > 1 && (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Predchádzajúci profil"
                  disabled={activeIndex === 0}
                  onPress={() => selectProfile(activeIndex - 1)}
                  style={{ ...button, opacity: activeIndex === 0 ? 0.45 : 1 }}
                >
                  <ChevronLeft size={18} color={palette.foreground} />
                  <Text style={{ color: palette.foreground }}>Predošlý</Text>
                </Pressable>
                <Text
                  accessibilityLabel={`Profil ${activeIndex + 1} z ${candidates.length}, ${current.name}`}
                  style={{ color: palette.mutedForeground }}
                >
                  {activeIndex + 1} / {candidates.length}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Ďalší profil"
                  disabled={activeIndex === candidates.length - 1}
                  onPress={() => selectProfile(activeIndex + 1)}
                  style={{ ...button, opacity: activeIndex === candidates.length - 1 ? 0.45 : 1 }}
                >
                  <Text style={{ color: palette.foreground }}>Ďalší</Text>
                  <ChevronRight size={18} color={palette.foreground} />
                </Pressable>
              </View>
            )}
            <View style={{ ...panel, overflow: "hidden" }}>
              <View style={{ backgroundColor: palette.glassBgStrong, padding: 16, gap: 12 }}>
                <MatchCardIdentity
                  name={current.name}
                  age={current.age}
                  city={current.city}
                  distanceKm={distanceReason && !sharedReason ? undefined : current.distanceKm}
                  seed={current.id}
                />
                {reason && (
                  <View
                    style={{
                      backgroundColor: palette.muted,
                      padding: 10,
                      borderRadius: 12,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <Compass size={16} color={palette.accentInk} />
                    <Text style={{ flex: 1, color: palette.foreground, fontSize: 13 }}>
                      {reason}
                    </Text>
                  </View>
                )}
              </View>
              <View style={{ padding: 16, paddingTop: 4, gap: 12 }}>
                <ProfileCardDetails
                  key={current.id}
                  answer={current.shared_reflection}
                  prompt={current.featured_prompt}
                  compatibility={compatibility}
                  favoriteSong={current.favoriteSong}
                  voiceIntroUrl={voiceQuery.data}
                  voiceIntroDuration={current.voiceIntroDuration}
                  voiceIntroLoading={voiceQuery.isLoading}
                  opener={
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void openChat(current)}
                      disabled={startingChat}
                      style={accentButton}
                    >
                      <Text
                        style={{ color: palette.accentForeground, fontWeight: "700", fontSize: 15 }}
                      >
                        {startingChat ? "Otváram rozhovor…" : "Otvoriť spoločnú otázku"}
                      </Text>
                      <MessageCircle size={18} color={palette.accentForeground} />
                    </Pressable>
                  }
                />
              </View>
            </View>
            {openError && (
              <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                Rozhovor sa nepodarilo otvoriť. Skús to znova.
              </Text>
            )}
            {activeIndex === candidates.length - 1 && (
              <Text style={{ color: palette.mutedForeground }}>
                Tu sa táto sada odporúčaní končí.
              </Text>
            )}
          </View>
        ) : (
          <View style={{ ...panel, padding: 24, gap: 10 }}>
            {loadingMatches || savingFilters ? (
              <ActivityIndicator color={palette.accent} />
            ) : (
              <Radar size={24} color={palette.accentInk} />
            )}
            <Text
              accessibilityRole="header"
              style={{ color: palette.foreground, fontSize: 18, fontWeight: "800" }}
            >
              {savingFilters
                ? "Ukladám filtre…"
                : loadingMatches
                  ? "Hľadám nové spojenia…"
                  : matchesQuery.isError
                    ? "Spojenia sa nepodarilo načítať"
                    : "Zatiaľ žiadne nové spojenia"}
            </Text>
            <Text style={{ color: palette.mutedForeground }}>
              {matchesQuery.isError
                ? "Skontroluj pripojenie a skús hľadať znova."
                : savedRadius < WORLDWIDE_RADIUS
                  ? "V tomto okruhu momentálne nemáš žiadne odporúčania."
                  : "Odporúčania sa tu objavia, keď budú dostupné."}
            </Text>
            {matchesQuery.isError && (
              <Pressable
                accessibilityRole="button"
                onPress={() => void matchesQuery.refetch()}
                style={{ ...button, alignSelf: "flex-start" }}
              >
                <RefreshCw size={17} color={palette.foreground} />
                <Text style={{ color: palette.foreground, fontWeight: "700" }}>Skúsiť znova</Text>
              </Pressable>
            )}
          </View>
        )}
      </ScrollView>

      <Modal
        visible={filterOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!savingFilters) setFilterOpen(false);
        }}
      >
        <View style={{ flex: 1, backgroundColor: "#0007", justifyContent: "flex-end" }}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={{ ...panel, flexGrow: 0, maxHeight: "85%" }}
            contentContainerStyle={{ padding: 18, paddingBottom: insets.bottom + 18, gap: 14 }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <Text
                accessibilityRole="header"
                style={{ color: palette.foreground, fontSize: 20, fontWeight: "800" }}
              >
                Filtre odporúčaní
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Zavrieť filtre"
                disabled={savingFilters}
                onPress={() => setFilterOpen(false)}
                style={button}
              >
                <X size={20} color={palette.foreground} />
              </Pressable>
            </View>
            <Text style={{ color: palette.mutedForeground }}>
              V Spojeniach uvidíš iba ľudí v nastavenej vzdialenosti.
            </Text>
            <View style={{ backgroundColor: palette.background, borderRadius: 14, padding: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text style={{ color: palette.mutedForeground, flex: 1 }}>
                  Maximálna vzdialenosť
                </Text>
                <View
                  style={{
                    backgroundColor: palette.muted,
                    borderRadius: 999,
                    paddingHorizontal: 9,
                    paddingVertical: 5,
                  }}
                >
                  <Text style={{ color: palette.accentInk, fontWeight: "700" }}>
                    {formatSearchRange(draftRadius)}
                  </Text>
                </View>
              </View>
              <Slider
                value={draftRadius}
                minimumValue={MIN_SEARCH_RADIUS}
                maximumValue={WORLDWIDE_RADIUS}
                step={SEARCH_RADIUS_STEP}
                onValueChange={(radius) => setDraftRadius(normalizeSearchRadius(radius))}
                disabled={savingFilters}
                minimumTrackTintColor={palette.accent}
                thumbTintColor={palette.accent}
                accessibilityLabel="Maximálna vzdialenosť"
              />
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ color: palette.mutedForeground }}>5 km</Text>
                <Text style={{ color: palette.mutedForeground }}>Celý svet</Text>
              </View>
            </View>
            <Text style={{ color: palette.foreground, fontWeight: "700" }}>Koho hľadáš</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {SEARCH_TARGETS.filter(
                ({ value }) => profile?.gender !== "other" || value === "all",
              ).map(({ value, label }) => {
                const orientation =
                  value === "all" ? "bi" : profile?.gender === value ? "homo" : "hetero";
                const selected = draftOrientation === orientation;
                return (
                  <Pressable
                    key={value}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    disabled={savingFilters}
                    onPress={() => setDraftOrientation(orientation)}
                    style={{
                      ...button,
                      flexGrow: 1,
                      backgroundColor: selected ? palette.foreground : palette.muted,
                    }}
                  >
                    <Text
                      style={{
                        color: selected ? palette.background : palette.foreground,
                        fontWeight: "700",
                      }}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {filterError && (
              <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                Filtre sa nepodarilo uložiť. Skús to znova.
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: savingFilters || !hasChanges }}
              onPress={() => void applyFilters()}
              disabled={savingFilters || !hasChanges}
              style={{ ...accentButton, opacity: savingFilters || !hasChanges ? 0.55 : 1 }}
            >
              <Text style={{ color: palette.accentForeground, fontWeight: "700" }}>
                {savingFilters ? "Ukladám…" : "Použiť filtre"}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={savingFilters}
              onPress={() => setFilterOpen(false)}
              style={button}
            >
              <Text style={{ color: palette.foreground, fontWeight: "700" }}>Zrušiť</Text>
            </Pressable>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}
