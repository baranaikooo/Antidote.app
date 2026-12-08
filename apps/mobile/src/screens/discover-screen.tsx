import Slider from "@expo/ui/community/slider";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Flag,
  MapPin,
  MessageCircle,
  Radar,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  FadeInLeft,
  FadeInRight,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import {
  PRIORITY_CATEGORIES,
  REPORT_REASONS,
  computeMatchCompatibility,
  recommendationReason,
  toRankedMatch,
  type Orientation,
  type RankedMatch,
  type RecommendationRow,
  type ReportReason,
} from "@antidote/shared";
import { AntidoteLogo } from "@/components/antidote-logo";
import { AppSwitch } from "@/components/app-switch";
import { MotionPressable } from "@/components/motion-pressable";
import { MatchCardIdentity, ProfileCardDetails } from "@/components/profile-card-details";
import { SheetModal } from "@/components/sheet-modal";
import { useAuth } from "@/lib/auth-context";
import { swipeDirection } from "@/lib/discover-swipe";
import { useDockScroll } from "@/lib/dock-scroll";
import { fetchConversationInbox } from "@/lib/conversation-inbox";
import { fetchConversationPartners, reportDiscoveredProfile } from "@/lib/conversations";
import { useHaptic } from "@/lib/haptics";
import { useRefreshLocation } from "@/lib/startup-permissions";
import { getOrCreateMatch, getSignedMediaUrl, supabase } from "@/lib/supabase";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";

const WORLDWIDE_RADIUS = 500;
const MIN_SEARCH_RADIUS = 5;
const SEARCH_RADIUS_STEP = 5;
const cardEntranceRight = FadeInRight.duration(150).reduceMotion(ReduceMotion.System);
const cardEntranceLeft = FadeInLeft.duration(150).reduceMotion(ReduceMotion.System);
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
  const onDockScroll = useDockScroll("index");
  const { palette } = useAppTheme();
  const { user, profile, setProfile } = useAuth();
  const router = useRouter();
  const haptic = useHaptic();
  const refreshLocation = useRefreshLocation();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const reduceMotion = useReducedMotion();
  const dragX = useSharedValue(0);
  const dragStyle = useAnimatedStyle(() => ({ transform: [{ translateX: dragX.get() }] }));
  const savedRadius = normalizeSearchRadius(profile?.radiusKm ?? WORLDWIDE_RADIUS);
  const savedOrientation = profile?.orientation ?? "bi";
  const savedVerifiedOnly = Boolean(profile?.verifiedOnly);
  const hasCoords = Boolean(profile?.coords);
  const needsLocation = Boolean(profile && !hasCoords && savedRadius < WORLDWIDE_RADIUS);

  const [index, setIndex] = useState(0);
  const [forward, setForward] = useState(true);
  const [startingChat, setStartingChat] = useState(false);
  const openingChat = useRef(false);
  const [openError, setOpenError] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftRadius, setDraftRadius] = useState(savedRadius);
  const [draftOrientation, setDraftOrientation] = useState<Orientation>(savedOrientation);
  const [draftVerifiedOnly, setDraftVerifiedOnly] = useState(savedVerifiedOnly);
  const [savingFilters, setSavingFilters] = useState(false);
  const [filterError, setFilterError] = useState(false);
  const [reportTarget, setReportTarget] = useState<RankedMatch | null>(null);
  const [reporting, setReporting] = useState(false);
  const [reportError, setReportError] = useState(false);
  const hasChanges =
    draftRadius !== savedRadius ||
    draftOrientation !== savedOrientation ||
    draftVerifiedOnly !== savedVerifiedOnly;

  const matchesKey = [
    "discover",
    user?.id,
    savedRadius,
    savedOrientation,
    savedVerifiedOnly,
    hasCoords,
  ];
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
    setForward(position > activeIndex);
    setIndex(position);
  }
  const canGoBack = activeIndex > 0;
  const canGoForward = activeIndex < candidates.length - 1;
  const swipe = usePanGesture({
    enabled: candidates.length > 1,
    activeOffsetX: [-18, 18],
    failOffsetY: [-15, 15],
    onUpdate: ({ translationX }) => {
      "worklet";
      if (reduceMotion) return;
      const canMove = translationX > 0 ? canGoBack : canGoForward;
      dragX.set(Math.max(-32, Math.min(32, translationX * (canMove ? 0.35 : 0.12))));
    },
    onDeactivate: ({ canceled, translationX, translationY, velocityX }) => {
      "worklet";
      const direction = swipeDirection(translationX, translationY, velocityX, canceled);
      if (
        direction !== 0 &&
        (direction === 1 ? canGoForward : canGoBack)
      ) {
        dragX.set(0);
        scheduleOnRN(selectProfile, activeIndex + direction);
        return;
      }
      if (!reduceMotion && dragX.get() !== 0) {
        dragX.set(withSpring(0, { duration: 400, dampingRatio: 0.8, velocity: velocityX * 0.2 }));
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

  function openFilters() {
    haptic("tap");
    setDraftRadius(savedRadius);
    setDraftOrientation(savedOrientation);
    setDraftVerifiedOnly(savedVerifiedOnly);
    setFilterError(false);
    setFilterOpen(true);
  }

  async function enableLocation() {
    if (locating) return;
    haptic("tap");
    setLocating(true);
    setLocationError(false);
    try {
      await refreshLocation();
      await matchesQuery.refetch();
      haptic("success");
    } catch {
      setLocationError(true);
      haptic("error");
    } finally {
      setLocating(false);
    }
  }

  async function applyFilters() {
    if (!user?.id || savingFilters || !hasChanges) return;
    setSavingFilters(true);
    setFilterError(false);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({
          radius_km: draftRadius,
          orientation: draftOrientation,
          verified_only: draftVerifiedOnly,
        })
        .eq("id", user.id);
      if (error) throw error;
      setIndex(0);
      setProfile((previous) =>
        previous?.id === user.id
          ? {
              ...previous,
              radiusKm: draftRadius,
              orientation: draftOrientation,
              verifiedOnly: draftVerifiedOnly,
            }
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

  async function submitProfileReport(reason: ReportReason) {
    if (!reportTarget || reporting) return;
    setReporting(true);
    setReportError(false);
    try {
      await reportDiscoveredProfile(reportTarget.id, reason);
      const targetId = reportTarget.id;
      queryClient.setQueryData<RankedMatch[]>(matchesKey, (previous) =>
        previous?.filter(({ id }) => id !== targetId),
      );
      void queryClient.invalidateQueries({ queryKey: ["inbox", user?.id] });
      setReportTarget(null);
      setIndex(0);
      haptic("success");
    } catch {
      setReportError(true);
      haptic("error");
    } finally {
      setReporting(false);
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
    boxShadow: palette.dark
      ? "0 16px 36px -14px rgba(0, 0, 0, 0.55)"
      : "0 14px 32px -14px rgba(30, 24, 23, 0.14)",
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
      <Animated.ScrollView
        onScroll={onDockScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingTop: insets.top + 12,
          paddingBottom: 120 + insets.bottom,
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
          <MotionPressable
            accessibilityRole="button"
            accessibilityLabel={`Filtre odporúčaní, aktuálne ${formatSearchRange(savedRadius)}`}
            accessibilityState={{ expanded: filterOpen }}
            onPress={openFilters}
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
          </MotionPressable>
        </View>

        {unread && replyPartner && (
          <MotionPressable
            accessibilityRole="button"
            onPress={() => router.push(`/thread/${unread.id}`)}
            style={{ ...button, ...panel, justifyContent: "space-between", paddingVertical: 8 }}
          >
            <MessageCircle size={20} color={palette.accentInk} />
            <Text numberOfLines={1} style={{ color: palette.foreground, flex: 1 }}>
              Nová správa · {replyPartner.name}
            </Text>
            <ChevronRight size={20} color={palette.foreground} />
          </MotionPressable>
        )}

        {profile && !hasCoords && savedRadius >= WORLDWIDE_RADIUS && (
          <View style={{ gap: 6 }}>
            <MotionPressable
              accessibilityRole="button"
              disabled={locating}
              onPress={() => void enableLocation()}
              style={{ ...button, ...panel, justifyContent: "space-between", paddingVertical: 10 }}
            >
              <MapPin size={18} color={palette.accentInk} />
              <Text style={{ color: palette.foreground, flex: 1, fontSize: 13 }}>
                {locating
                  ? "Zisťujem polohu…"
                  : "Bez polohy ťa nevidia ľudia s filtrom okruhu. Ťukni pre zapnutie."}
              </Text>
              <ChevronRight size={18} color={palette.foreground} />
            </MotionPressable>
            {locationError && (
              <Text accessibilityRole="alert" style={{ color: palette.destructive, fontSize: 13 }}>
                Polohu sa nepodarilo získať. Povoľ k nej prístup v nastaveniach zariadenia.
              </Text>
            )}
          </View>
        )}

        {current ? (
          <View style={{ gap: 12 }}>
            {candidates.length > 1 && (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <MotionPressable
                  accessibilityRole="button"
                  accessibilityLabel="Predchádzajúci profil"
                  disabled={activeIndex === 0}
                  onPress={() => selectProfile(activeIndex - 1)}
                  style={{ ...button, opacity: activeIndex === 0 ? 0.45 : 1 }}
                >
                  <ChevronLeft size={18} color={palette.foreground} />
                  <Text style={{ color: palette.foreground }}>Predošlý</Text>
                </MotionPressable>
                <Text
                  accessibilityLabel={`Profil ${activeIndex + 1} z ${candidates.length}, ${current.name}`}
                  style={{ color: palette.mutedForeground }}
                >
                  {activeIndex + 1} / {candidates.length}
                </Text>
                <MotionPressable
                  accessibilityRole="button"
                  accessibilityLabel="Ďalší profil"
                  disabled={activeIndex === candidates.length - 1}
                  onPress={() => selectProfile(activeIndex + 1)}
                  style={{ ...button, opacity: activeIndex === candidates.length - 1 ? 0.45 : 1 }}
                >
                  <Text style={{ color: palette.foreground }}>Ďalší</Text>
                  <ChevronRight size={18} color={palette.foreground} />
                </MotionPressable>
              </View>
            )}
            <GestureDetector gesture={swipe} touchAction="pan-y">
              <Animated.View
                key={current.id}
                entering={forward ? cardEntranceRight : cardEntranceLeft}
                style={[{ ...panel, overflow: "hidden", position: "relative" }, dragStyle]}
              >
                {candidates.length > 1 && (
                  <>
                    <MotionPressable
                      accessibilityRole="button"
                      accessibilityLabel="Predchádzajúci profil"
                      disabled={!canGoBack}
                      hitSlop={8}
                      onPress={() => selectProfile(activeIndex - 1)}
                      style={{
                        position: "absolute",
                        left: 10,
                        top: "50%",
                        marginTop: -18,
                        zIndex: 10,
                        width: 36,
                        height: 36,
                        borderRadius: 18,
                        backgroundColor: palette.dark
                          ? "rgba(255, 255, 255, 0.12)"
                          : "rgba(30, 24, 23, 0.08)",
                        alignItems: "center",
                        justifyContent: "center",
                        opacity: canGoBack ? 0.85 : 0.25,
                      }}
                    >
                      <ChevronLeft size={18} color={palette.foreground} />
                    </MotionPressable>
                    <MotionPressable
                      accessibilityRole="button"
                      accessibilityLabel="Ďalší profil"
                      disabled={!canGoForward}
                      hitSlop={8}
                      onPress={() => selectProfile(activeIndex + 1)}
                      style={{
                        position: "absolute",
                        right: 10,
                        top: "50%",
                        marginTop: -18,
                        zIndex: 10,
                        width: 36,
                        height: 36,
                        borderRadius: 18,
                        backgroundColor: palette.dark
                          ? "rgba(255, 255, 255, 0.12)"
                          : "rgba(30, 24, 23, 0.08)",
                        alignItems: "center",
                        justifyContent: "center",
                        opacity: canGoForward ? 0.85 : 0.25,
                      }}
                    >
                      <ChevronRight size={18} color={palette.foreground} />
                    </MotionPressable>
                  </>
                )}
                <View style={{ backgroundColor: palette.glassBgStrong, padding: 18, gap: 12 }}>
                  <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <MatchCardIdentity
                        name={current.name}
                        age={current.age}
                        city={current.city}
                        distanceKm={distanceReason && !sharedReason ? undefined : current.distanceKm}
                        seed={current.id}
                        verified={current.livenessVerified}
                      />
                    </View>
                    <MotionPressable
                      accessibilityRole="button"
                      accessibilityLabel="Nahlásiť profil"
                      hitSlop={8}
                      onPress={() => {
                        haptic("tap");
                        setReportError(false);
                        setReportTarget(current);
                      }}
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 20,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: palette.muted,
                      }}
                    >
                      <Flag size={16} color={palette.mutedForeground} />
                    </MotionPressable>
                  </View>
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
                    answer={current.shared_reflection}
                    prompt={current.featured_prompt}
                    compatibility={compatibility}
                    favoriteSong={current.favoriteSong}
                    voiceIntroUrl={voiceQuery.data}
                    voiceIntroDuration={current.voiceIntroDuration}
                    voiceIntroLoading={voiceQuery.isLoading}
                    opener={
                      <MotionPressable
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
                      </MotionPressable>
                    }
                  />
                </View>
              </Animated.View>
            </GestureDetector>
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
            ) : needsLocation && !matchesQuery.isError ? (
              <MapPin size={24} color={palette.accentInk} />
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
                    : needsLocation
                      ? "Chýba tvoja poloha"
                      : "Zatiaľ žiadne nové spojenia"}
            </Text>
            <Text style={{ color: palette.mutedForeground }}>
              {matchesQuery.isError
                ? "Skontroluj pripojenie a skús hľadať znova."
                : needsLocation
                  ? `Pre spojenia v okruhu do ${savedRadius} km potrebujeme tvoju polohu. Bez nej neuvidíš ľudí v okolí a ostatní v ich okruhu neuvidia teba.`
                  : savedRadius < WORLDWIDE_RADIUS
                    ? "V tomto okruhu momentálne nemáš žiadne odporúčania."
                    : "Odporúčania sa tu objavia, keď budú dostupné."}
            </Text>
            {!savingFilters && !loadingMatches && !matchesQuery.isError && needsLocation && (
              <>
                {locationError && (
                  <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                    Polohu sa nepodarilo získať. Povoľ prístup v nastaveniach zariadenia alebo
                    prepni okruh na Celý svet.
                  </Text>
                )}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
                  <MotionPressable
                    accessibilityRole="button"
                    disabled={locating}
                    onPress={() => void enableLocation()}
                    style={{
                      ...accentButton,
                      minHeight: 44,
                      paddingHorizontal: 16,
                      opacity: locating ? 0.6 : 1,
                    }}
                  >
                    <MapPin size={17} color={palette.accentForeground} />
                    <Text style={{ color: palette.accentForeground, fontWeight: "700" }}>
                      {locating ? "Zisťujem polohu…" : "Zapnúť polohu"}
                    </Text>
                  </MotionPressable>
                  <MotionPressable
                    accessibilityRole="button"
                    disabled={locating}
                    onPress={openFilters}
                    style={button}
                  >
                    <SlidersHorizontal size={16} color={palette.foreground} />
                    <Text style={{ color: palette.foreground, fontWeight: "700" }}>
                      Otvoriť filtre
                    </Text>
                  </MotionPressable>
                </View>
              </>
            )}
            {matchesQuery.isError && (
              <MotionPressable
                accessibilityRole="button"
                onPress={() => {
                  haptic("tap");
                  void matchesQuery.refetch();
                }}
                style={{ ...button, alignSelf: "flex-start" }}
              >
                <RefreshCw size={17} color={palette.foreground} />
                <Text style={{ color: palette.foreground, fontWeight: "700" }}>Skúsiť znova</Text>
              </MotionPressable>
            )}
          </View>
        )}
      </Animated.ScrollView>

      <SheetModal
        visible={filterOpen}
        onRequestClose={() => {
          if (!savingFilters) setFilterOpen(false);
        }}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={{ ...panel, backgroundColor: palette.surface, flexGrow: 0, maxHeight: "85%" }}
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
            <MotionPressable
              accessibilityRole="button"
              accessibilityLabel="Zavrieť filtre"
              disabled={savingFilters}
              onPress={() => {
                haptic("tap");
                setFilterOpen(false);
              }}
              style={button}
            >
              <X size={20} color={palette.foreground} />
            </MotionPressable>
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
                <MotionPressable
                  key={value}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  disabled={savingFilters}
                  onPress={() => {
                    haptic("tap");
                    setDraftOrientation(orientation);
                  }}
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
                </MotionPressable>
              );
            })}
          </View>
          <View
            style={{
              backgroundColor: palette.background,
              borderRadius: 14,
              padding: 12,
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
            }}
          >
            <ShieldCheck size={18} color={palette.accentInk} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: palette.foreground, fontWeight: "700" }}>
                Iba overené profily
              </Text>
              <Text style={{ color: palette.mutedForeground, fontSize: 12 }}>
                Zobrazí iba ľudí s dokončeným Didit overením.
              </Text>
            </View>
            <AppSwitch
              accessibilityLabel="Iba overené profily"
              value={draftVerifiedOnly}
              disabled={savingFilters}
              onValueChange={(value) => {
                haptic("tap");
                setDraftVerifiedOnly(value);
              }}
            />
          </View>
          {filterError && (
            <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
              Filtre sa nepodarilo uložiť. Skús to znova.
            </Text>
          )}
          <MotionPressable
            accessibilityRole="button"
            accessibilityState={{ disabled: savingFilters || !hasChanges }}
            onPress={() => void applyFilters()}
            disabled={savingFilters || !hasChanges}
            style={{ ...accentButton, opacity: savingFilters || !hasChanges ? 0.55 : 1 }}
          >
            <Text style={{ color: palette.accentForeground, fontWeight: "700" }}>
              {savingFilters ? "Ukladám…" : "Použiť filtre"}
            </Text>
          </MotionPressable>
          <MotionPressable
            accessibilityRole="button"
            disabled={savingFilters}
            onPress={() => {
              haptic("tap");
              setFilterOpen(false);
            }}
            style={button}
          >
            <Text style={{ color: palette.foreground, fontWeight: "700" }}>Zrušiť</Text>
          </MotionPressable>
        </ScrollView>
      </SheetModal>

      <SheetModal
        visible={Boolean(reportTarget)}
        onRequestClose={() => {
          if (!reporting) setReportTarget(null);
        }}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={{ ...panel, backgroundColor: palette.surface, flexGrow: 0, maxHeight: "85%" }}
          contentContainerStyle={{ padding: 18, paddingBottom: insets.bottom + 18, gap: 12 }}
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
              Nahlásiť profil
            </Text>
            <MotionPressable
              accessibilityRole="button"
              accessibilityLabel="Zavrieť nahlásenie"
              disabled={reporting}
              onPress={() => setReportTarget(null)}
              style={button}
            >
              <X size={20} color={palette.foreground} />
            </MotionPressable>
          </View>
          <Text style={{ color: palette.mutedForeground }}>
            Profil sa ti už v Spojeniach nezobrazí a podnet zaznamenáme na kontrolu.
          </Text>
          {Object.entries(REPORT_REASONS).map(([reason, label]) => (
            <MotionPressable
              key={reason}
              accessibilityRole="button"
              disabled={reporting}
              onPress={() => void submitProfileReport(reason as ReportReason)}
              style={{ ...button, justifyContent: "flex-start", paddingHorizontal: 14 }}
            >
              <Text style={{ color: palette.foreground, fontWeight: "600" }}>{label}</Text>
            </MotionPressable>
          ))}
          {reportError && (
            <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
              Profil sa nepodarilo nahlásiť. Skús to znova.
            </Text>
          )}
          <MotionPressable
            accessibilityRole="button"
            disabled={reporting}
            onPress={() => setReportTarget(null)}
            style={button}
          >
            <Text style={{ color: palette.foreground, fontWeight: "700" }}>Zrušiť</Text>
          </MotionPressable>
        </ScrollView>
      </SheetModal>
    </View>
  );
}
