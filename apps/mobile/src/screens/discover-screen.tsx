import Slider from "@expo/ui/community/slider";
import { useDiscoveryPause } from "@/lib/discovery-pause";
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
import * as Location from "expo-location";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Linking,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  Easing,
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
  getBratislavaDateKey,
  getPriorityCategoryLabel,
  getReportReasons,
  computeMatchCompatibility,
  recommendationReason,
  toRankedMatch,
  type AppLocale,
  type Orientation,
  type RankedMatch,
  type RecommendationRow,
  type ReportReason,
} from "@antidote/shared";
import { AntidoteLogo } from "@/components/antidote-logo";
import { AppSwitch } from "@/components/app-switch";
import { MotionPressable } from "@/components/motion-pressable";
import {
  HiddenFieldNote,
  MatchCardIdentity,
  ProfileCardDetails,
} from "@/components/profile-card-details";
import { SheetModal } from "@/components/sheet-modal";
import { useAuth } from "@/lib/auth-context";
import { swipeDirection } from "@/lib/discover-swipe";
import { dockLayout } from "@/lib/dock-layout";
import { useDockScroll } from "@/lib/dock-scroll";
import { fetchConversationInbox } from "@/lib/conversation-inbox";
import { fetchConversationPartners, reportDiscoveredProfile } from "@/lib/conversations";
import { useHaptic } from "@/lib/haptics";
import { useAppLocale } from "@/lib/locale-context";
import { useRefreshLocation } from "@/lib/startup-permissions";
import { getOrCreateMatch, supabase } from "@/lib/supabase";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";
import { getPriorityTint, Radius } from "@/theme";

const WORLDWIDE_RADIUS = 500;
const MIN_SEARCH_RADIUS = 5;
const SEARCH_RADIUS_STEP = 5;
const DAILY_PROFILE_LIMIT = 3;
const cardEase = Easing.bezier(0.23, 1, 0.32, 1);
const cardEntranceRight = FadeInRight.duration(210)
  .withInitialValues({ opacity: 0.5, transform: [{ translateX: 24 }] })
  .easing(cardEase)
  .reduceMotion(ReduceMotion.System);
const cardEntranceLeft = FadeInLeft.duration(210)
  .withInitialValues({ opacity: 0.5, transform: [{ translateX: -24 }] })
  .easing(cardEase)
  .reduceMotion(ReduceMotion.System);
const SEARCH_TARGETS = [
  { value: "male", label: "Mužov" },
  { value: "female", label: "Ženy" },
  { value: "all", label: "Všetkých" },
] as const;

function formatSearchRange(radius: number, locale: AppLocale = "sk") {
  if (radius >= WORLDWIDE_RADIUS) {
    return locale === "cs" ? "Celý svět" : locale === "en" ? "Worldwide" : "Celý svet";
  }
  return locale === "en" ? `Up to ${radius} km` : `Do ${radius} km`;
}

function normalizeSearchRadius(radius: number) {
  if (!Number.isFinite(radius)) return WORLDWIDE_RADIUS;
  const steppedRadius = Math.round(radius / SEARCH_RADIUS_STEP) * SEARCH_RADIUS_STEP;
  return Math.min(WORLDWIDE_RADIUS, Math.max(MIN_SEARCH_RADIUS, steppedRadius));
}

export function DiscoverScreen() {
  const onDockScroll = useDockScroll("index");
  const { palette } = useAppTheme();
  const { locale, t } = useAppLocale();
  const reportReasons = getReportReasons(locale);
  const { user, profile, setProfile } = useAuth();
  const pause = useDiscoveryPause(user?.id);
  const router = useRouter();
  const haptic = useHaptic();
  const refreshLocation = useRefreshLocation();
  const insets = useSafeAreaInsets();
  const dock = dockLayout(useWindowDimensions().fontScale, insets.bottom);
  const queryClient = useQueryClient();
  const reduceMotion = useReducedMotion();
  const dragX = useSharedValue(0);
  const dragStyle = useAnimatedStyle(() => {
    const distance = dragX.get();
    return { transform: [{ translateX: distance }, { scale: 1 - Math.abs(distance) * 0.0005 }] };
  });
  const peekStyle = useAnimatedStyle(() => {
    const pull = Math.min(1, Math.abs(dragX.get()) / 32);
    return {
      opacity: 0.72 + pull * 0.28,
      transform: [{ translateY: -pull * 4 }, { scale: 0.96 + pull * 0.04 }],
    };
  });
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
  const [locationBlocked, setLocationBlocked] = useState(false);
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

  const [discoveryDate, setDiscoveryDate] = useState(() => getBratislavaDateKey());
  const matchesKey = [
    "discover",
    user?.id,
    savedRadius,
    savedOrientation,
    savedVerifiedOnly,
    hasCoords,
    discoveryDate,
  ];
  const matchesQuery = useQuery({
    queryKey: matchesKey,
    enabled: Boolean(user?.id && profile?.topPriority && !pause.status.data),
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
  const loadingMatches = pause.status.isLoading || matchesQuery.isLoading || inbox.isLoading;
  const rawMatches = loadingMatches || pause.status.data ? [] : (matchesQuery.data ?? []);
  const available = rawMatches.filter(
    ({ id }) => !inbox.data?.excluded.has(id) && !conversationPartners.has(id),
  );
  const candidates = available.slice(0, DAILY_PROFILE_LIMIT);
  const hasMoreBeyondDailyLimit = available.length > DAILY_PROFILE_LIMIT;
  const reachedDailyLimit = available.length === 0 && rawMatches.length >= DAILY_PROFILE_LIMIT;
  const hasNarrowFilters = savedOrientation !== "bi" || savedVerifiedOnly;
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

  function selectProfile(position: number) {
    if (position === activeIndex || position < 0 || position >= candidates.length) return;
    haptic("tick");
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
      if (direction !== 0 && (direction === 1 ? canGoForward : canGoBack)) {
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
    } catch (error) {
      haptic("error");
      if ((error as { code?: string })?.code === "P0001") {
        queryClient.setQueryData<RankedMatch[]>(matchesKey, (previous) =>
          previous?.filter(({ id }) => id !== match.id),
        );
        void pause.status.refetch();
        void matchesQuery.refetch();
      } else setOpenError(true);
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

  useEffect(() => {
    if (typeof AppState?.addEventListener !== "function") return;
    let active = true;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      const nextDate = getBratislavaDateKey();
      setDiscoveryDate((prev) => (prev === nextDate ? prev : nextDate));
      if (!locationBlocked) return;
      void Location.getForegroundPermissionsAsync()
        .then((permission) => {
          if (!active) return;
          if (permission.granted || permission.canAskAgain) {
            setLocationBlocked(false);
            setLocationError(false);
          }
        })
        .catch(() => {});
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [locationBlocked]);

  async function enableLocation() {
    if (locating) return;
    if (locationBlocked) {
      haptic("tap");
      setLocationError(false);
      try {
        await Linking.openSettings();
      } catch {
        setLocationError(true);
        haptic("error");
      }
      return;
    }
    setLocating(true);
    setLocationError(false);
    try {
      await refreshLocation();
      setLocationBlocked(false);
      await matchesQuery.refetch();
      haptic("success");
    } catch (error) {
      if (error instanceof Error && error.name === "LocationPermissionBlockedError") {
        setLocationBlocked(true);
      }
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
    recommendationReason(
      profile?.topPriority,
      current.top_priority,
      undefined,
      current.distanceKm,
      locale,
    );
  const distanceReason =
    current &&
    current.hiddenField?.field !== "city" &&
    recommendationReason(undefined, current.top_priority, savedRadius, current.distanceKm, locale);
  const priorityLabel = getPriorityCategoryLabel(current?.top_priority, locale);
  const reason =
    sharedReason ??
    distanceReason ??
    (priorityLabel &&
      t(
        `Najvyššia priorita: ${priorityLabel}`,
        `Nejvyšší priorita: ${priorityLabel}`,
        `Top priority: ${priorityLabel}`,
      ));
  const compatibility = current
    ? computeMatchCompatibility({
        viewerPriorities: profile?.priorityDistribution,
        viewerPriorityModes: profile?.customization?.priorityModes,
        viewerTopPriority: profile?.topPriority,
        candidatePriorities: current.priorityDistribution,
        candidateTopPriority: current.top_priority,
        viewerSong: profile?.favoriteSong,
        candidateSong: current.favoriteSong,
        locale,
      })
    : null;

  const panel = {
    backgroundColor: palette.surface,
    borderRadius: Radius.xl,
    borderCurve: "continuous" as const,
    borderWidth: 1,
    borderColor: palette.border,
  };
  const sheetPanel = {
    backgroundColor: palette.surface,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    borderCurve: "continuous" as const,
    flexGrow: 0,
    maxHeight: "85%" as const,
  };
  const banner = {
    backgroundColor: palette.surface,
    borderRadius: Radius.md,
    borderCurve: "continuous" as const,
    borderWidth: 1,
    borderColor: palette.border,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
  };
  const button = {
    backgroundColor: palette.muted,
    minHeight: 44,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderRadius: Radius.pill,
    paddingHorizontal: 14,
    flexDirection: "row" as const,
    gap: 6,
  };
  const arrowButton = {
    ...button,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    width: 44,
    paddingHorizontal: 0,
  };
  const accentButton = { ...button, backgroundColor: palette.accent, minHeight: 50 };
  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <Animated.ScrollView
        onScroll={onDockScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingTop: insets.top + 12,
          flexGrow: 1,
          paddingBottom: dock.height + dock.paddingBottom + 28,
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
            style={{
              color: palette.foreground,
              fontSize: 34,
              fontFamily: typography.title,
              letterSpacing: -1,
              flexShrink: 1,
            }}
          >
            {t("Spojenia", "Spojení", "Matches")}
          </Text>
          <MotionPressable
            accessibilityRole="button"
            accessibilityLabel={t(
              `Filtre odporúčaní, aktuálne ${formatSearchRange(savedRadius, locale)}`,
              `Filtry doporučení, aktuálně ${formatSearchRange(savedRadius, locale)}`,
              `Match filters, currently ${formatSearchRange(savedRadius, locale)}`,
            )}
            accessibilityState={{ expanded: filterOpen }}
            onPress={openFilters}
            style={{
              ...button,
              backgroundColor: palette.surface,
              borderWidth: 1,
              borderColor: palette.border,
            }}
          >
            <SlidersHorizontal size={15} color={palette.foreground} strokeWidth={1.9} />
            <Text style={{ color: palette.foreground, fontSize: 13, fontFamily: typography.strong }}>
              {t("Filtre", "Filtry", "Filters")}
            </Text>
            <Text style={{ color: palette.mutedForeground, fontSize: 13, fontVariant: ["tabular-nums"] }}>
              {formatSearchRange(savedRadius, locale)}
            </Text>
          </MotionPressable>
        </View>

        {unread && replyPartner ? (
          <MotionPressable
            accessibilityRole="button"
            onPress={() => router.push(`/thread/${unread.id}`)}
            style={banner}
          >
            <MessageCircle size={18} color={palette.accentInk} strokeWidth={1.9} />
            <Text numberOfLines={1} style={{ color: palette.foreground, flex: 1, fontSize: 14, fontFamily: typography.emphasis }}>
              {t("Nová správa", "Nová zpráva", "New message")} · {replyPartner.name}
            </Text>
            <ChevronRight size={18} color={palette.mutedForeground} />
          </MotionPressable>
        ) : (
          !pause.status.data && profile && !hasCoords && savedRadius >= WORLDWIDE_RADIUS && (
            <View style={{ gap: 6 }}>
              <MotionPressable
                accessibilityRole="button"
                disabled={locating}
                onPress={() => void enableLocation()}
                style={banner}
              >
                <MapPin size={18} color={palette.accentInk} strokeWidth={1.9} />
                <Text style={{ color: palette.foreground, flex: 1, fontSize: 13, lineHeight: 18 }}>
                  {locating
                    ? t("Zisťujem polohu…", "Zjišťuji polohu…", "Finding location…")
                    : locationBlocked
                      ? t(
                          "Poloha je v nastaveniach zakázaná. Ťukni pre otvorenie nastavení.",
                          "Poloha je v nastavení zakázaná. Klepni pro otevření nastavení.",
                          "Location is blocked in settings. Tap to open settings.",
                        )
                      : t(
                          "Bez polohy ťa nevidia ľudia s filtrom okruhu. Ťukni pre zapnutie.",
                          "Bez polohy tě nevidí lidé s filtrem okruhu. Klepni pro zapnutí.",
                          "Without location, people using a distance filter can't see you. Tap to enable.",
                        )}
                </Text>
                <ChevronRight size={18} color={palette.mutedForeground} />
              </MotionPressable>
              {locationError && (
                <Text accessibilityRole="alert" style={{ color: palette.destructive, fontSize: 13 }}>
                  {locationBlocked
                    ? t(
                        "Otvor nastavenia zariadenia a povoľ aplikácii Antidote prístup k polohe.",
                        "Otevři nastavení zařízení a povol aplikaci Antidote přístup k poloze.",
                        "Open device settings and allow Antidote access to location.",
                      )
                    : t(
                        "Polohu sa nepodarilo získať. Povoľ k nej prístup v nastaveniach zariadenia.",
                        "Polohu se nepodařilo získat. Povol k ní přístup v nastavení zařízení.",
                        "Could not get location. Allow access in device settings.",
                      )}
                </Text>
              )}
            </View>
          )
        )}

        {pause.status.data ? (
          <View style={{ ...panel, padding: 22, gap: 16 }}>
            <Compass size={32} color={palette.accentInk} />
            <Text
              accessibilityRole="header"
              style={{ fontFamily: typography.title, fontSize: 25, color: palette.foreground }}
            >
              {t("Objavovanie je pozastavené", "Objevování je pozastavené", "Discovery is paused")}
            </Text>
            <Text style={{ color: palette.mutedForeground, lineHeight: 22 }}>
              {t(
                "Tvoj profil sa nezobrazuje v nových odporúčaniach. Všetky svoje rozhovory nájdeš v Správach. Po obnovení dostane pôvodné spojenie správu, že objavovanie obnovuješ.",
                "Tvůj profil se nezobrazuje v nových doporučeních. Všechny své rozhovory najdeš ve Zprávách. Po obnovení dostane původní spojení zprávu, že objevování obnovuješ.",
                "Your profile is hidden from new recommendations. All your chats remain in Messages. When resumed, your previous match will be notified.",
              )}
            </Text>
            <MotionPressable
              accessibilityRole="button"
              disabled={pause.change.isPending}
              style={accentButton}
              onPress={() => pause.change.mutate(null)}
            >
              <Text style={{ color: palette.accentForeground, fontFamily: typography.strong }}>
                {pause.change.isPending
                  ? t("Obnovujem…", "Obnovuji…", "Resuming…")
                  : t("Obnoviť objavovanie", "Obnovit objevování", "Resume discovery")}
              </Text>
            </MotionPressable>
            {pause.change.isError && (
              <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                {t(
                  "Obnovenie sa nepodarilo. Skús to znova.",
                  "Obnovení se nepodařilo. Zkus to znovu.",
                  "Could not resume. Try again.",
                )}
              </Text>
            )}
          </View>
        ) : current ? (
          <View style={{ flexGrow: 1, gap: 12 }}>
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
                  accessibilityLabel={t(
                    "Predchádzajúci profil",
                    "Předchozí profil",
                    "Previous profile",
                  )}
                  disabled={!canGoBack}
                  onPress={() => selectProfile(activeIndex - 1)}
                  style={{ ...arrowButton, opacity: canGoBack ? 1 : 0.45 }}
                >
                  <ChevronLeft size={18} color={palette.foreground} />
                </MotionPressable>
                <View style={{ flex: 1, alignItems: "center", gap: 7 }}>
                  <Text
                    accessibilityLiveRegion="polite"
                    accessibilityLabel={t(
                      `Profil ${activeIndex + 1} z ${candidates.length}, ${current.name}`,
                      `Profil ${activeIndex + 1} z ${candidates.length}, ${current.name}`,
                      `Profile ${activeIndex + 1} of ${candidates.length}, ${current.name}`,
                    )}
                    style={{ color: palette.foreground, fontFamily: typography.emphasis, textAlign: "center" }}
                  >
                    {t(
                      `Dnešný výber · ${activeIndex + 1} z ${candidates.length}`,
                      `Dnešní výběr · ${activeIndex + 1} z ${candidates.length}`,
                      `Today's picks · ${activeIndex + 1} of ${candidates.length}`,
                    )}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    {candidates.map(({ id }, position) => (
                      <MotionPressable
                        key={id}
                        accessibilityRole="button"
                        accessibilityLabel={t(
                          `Profil ${position + 1} z ${candidates.length}`,
                          `Profil ${position + 1} z ${candidates.length}`,
                          `Profile ${position + 1} of ${candidates.length}`,
                        )}
                        accessibilityState={{ selected: position === activeIndex }}
                        hitSlop={{ top: 14, bottom: 14, left: 4, right: 4 }}
                        onPress={() => selectProfile(position)}
                        style={{
                          width: position === activeIndex ? 28 : 20,
                          height: 4,
                          borderRadius: Radius.pill,
                          backgroundColor: position === activeIndex ? palette.accent : palette.border,
                        }}
                      />
                    ))}
                  </View>
                </View>
                <MotionPressable
                  accessibilityRole="button"
                  accessibilityLabel={t("Ďalší profil", "Další profil", "Next profile")}
                  disabled={!canGoForward}
                  onPress={() => selectProfile(activeIndex + 1)}
                  style={{ ...arrowButton, opacity: canGoForward ? 1 : 0.45 }}
                >
                  <ChevronRight size={18} color={palette.foreground} />
                </MotionPressable>
              </View>
            )}
            <View style={{ flexGrow: 1, position: "relative", paddingBottom: canGoForward ? 8 : 0 }}>
              {canGoForward && (
                <Animated.View
                  pointerEvents="none"
                  importantForAccessibility="no-hide-descendants"
                  style={[
                    {
                      position: "absolute",
                      left: 14,
                      right: 14,
                      bottom: 0,
                      height: 24,
                      borderBottomLeftRadius: Radius.xl,
                      borderBottomRightRadius: Radius.xl,
                      borderCurve: "continuous",
                      backgroundColor: palette.surface,
                      borderWidth: 1,
                      borderColor: palette.border,
                    },
                    peekStyle,
                  ]}
                />
              )}
              <Animated.View
                key={current.id}
                style={{ flexGrow: 1 }}
                entering={reduceMotion ? undefined : forward ? cardEntranceRight : cardEntranceLeft}
              >
                <GestureDetector gesture={swipe} touchAction="pan-y">
                  <Animated.View
                    style={[{ ...panel, flexGrow: 1, overflow: "hidden" }, dragStyle]}
                  >
                  <View
                    style={{
                      padding: 20,
                      gap: 16,
                      backgroundColor:
                        getPriorityTint(current.top_priority, palette.dark) ?? "transparent",
                    }}
                  >
                    <MatchCardIdentity
                      prominent
                      name={current.name}
                      age={current.age}
                      city={current.hiddenField?.field === "city" ? null : current.city}
                      distanceKm={
                        current.hiddenField?.field === "city" ||
                        (distanceReason && !sharedReason)
                          ? undefined
                          : current.distanceKm
                      }
                      seed={current.id}
                      priority={current.top_priority}
                      verified={current.livenessVerified}
                    />
                    {current.hiddenField?.field === "city" && (
                      <HiddenFieldNote block={current.hiddenField} />
                    )}
                    {reason && (
                      <View
                        style={{
                          borderTopWidth: 1,
                          borderTopColor: palette.border,
                          paddingTop: 14,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <Compass size={16} color={palette.accentInk} />
                        <Text
                          style={{
                            flex: 1,
                            color: palette.foreground,
                            fontFamily: typography.emphasis,
                            fontSize: 15,
                            lineHeight: 21,
                          }}
                        >
                          {reason}
                        </Text>
                      </View>
                    )}
                  </View>
                  <View
                    pointerEvents="none"
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                      paddingHorizontal: 20,
                      marginBottom: 14,
                    }}
                  >
                    <View style={{ flex: 1, height: 1, backgroundColor: palette.border }} />
                    <View
                      style={{
                        width: 2,
                        height: 10,
                        backgroundColor: palette.foreground,
                        opacity: 0.25,
                        transform: [{ rotate: "20deg" }],
                      }}
                    />
                    <View
                      style={{
                        width: 5,
                        height: 5,
                        borderRadius: Radius.pill,
                        backgroundColor: palette.accent,
                      }}
                    />
                    <View
                      style={{
                        width: 2,
                        height: 10,
                        backgroundColor: palette.foreground,
                        opacity: 0.25,
                        transform: [{ rotate: "-20deg" }],
                      }}
                    />
                    <View style={{ flex: 1, height: 1, backgroundColor: palette.border }} />
                  </View>
                  <View style={{ flexGrow: 1, padding: 20, paddingTop: 0, gap: 14 }}>
                    <ProfileCardDetails
                      answer={current.shared_reflection}
                      prompt={current.featured_prompt}
                      compatibility={compatibility}
                      favoriteSong={current.favoriteSong}
                      hiddenField={current.hiddenField}
                      partnerName={current.name}
                      opener={
                        <MotionPressable
                          accessibilityRole="button"
                          onPress={() => void openChat(current)}
                          disabled={startingChat}
                          style={accentButton}
                        >
                          <Text
                            style={{
                              color: palette.accentForeground,
                              fontFamily: typography.strong,
                              flexShrink: 1,
                              textAlign: "center",
                              fontSize: 16,
                            }}
                          >
                            {startingChat
                              ? t("Otváram rozhovor…", "Otevírám rozhovor…", "Opening chat…")
                              : t(
                                  "Otvoriť spoločnú otázku",
                                  "Otevřít společnou otázku",
                                  "Open shared question",
                                )}
                          </Text>
                          <MessageCircle size={18} color={palette.accentForeground} />
                        </MotionPressable>
                      }
                    />
                  </View>
                  </Animated.View>
                </GestureDetector>
              </Animated.View>
            </View>
            {openError && (
              <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                {t(
                  "Rozhovor sa nepodarilo otvoriť. Skús to znova.",
                  "Rozhovor se nepodařilo otevřít. Zkus to znovu.",
                  "Could not open conversation. Try again.",
                )}
              </Text>
            )}
            {candidates.length > 0 && activeIndex === candidates.length - 1 && (
              <Text style={{ color: palette.mutedForeground, textAlign: "center" }}>
                {hasMoreBeyondDailyLimit
                  ? t(
                      "Dnes máš na výber najviac 3 ľudí. Ďalší sa ukážu zajtra.",
                      "Dnes máš na výběr nejvýše 3 lidi. Další se ukážou zítra.",
                      "You get up to 3 people today. More appear tomorrow.",
                    )
                  : candidates.length === 1
                    ? t(
                        "Zatiaľ je tu jeden vhodný profil.",
                        "Zatím je tu jeden vhodný profil.",
                        "One matching profile for now.",
                      )
                    : t(
                        "Tu sa končí dnešný výber.",
                        "Tady dnešní výběr končí.",
                        "That's all for today's picks.",
                      )}
              </Text>
            )}
            <MotionPressable
              accessibilityRole="button"
              accessibilityLabel={t("Nahlásiť profil", "Nahlásit profil", "Report profile")}
              hitSlop={6}
              onPress={() => {
                haptic("tap");
                setReportError(false);
                setReportTarget(current);
              }}
              style={{
                minHeight: 44,
                alignSelf: "center",
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 12,
              }}
            >
              <Flag size={14} color={palette.mutedForeground} />
              <Text style={{ color: palette.mutedForeground, fontSize: 13 }}>
                {t("Nahlásiť profil", "Nahlásit profil", "Report profile")}
              </Text>
            </MotionPressable>
          </View>
        ) : (
          <View style={{ paddingVertical: 36, gap: 14 }}>
            {loadingMatches || savingFilters ? (
              <ActivityIndicator color={palette.accent} />
            ) : needsLocation && !matchesQuery.isError ? (
              <MapPin size={24} color={palette.accentInk} />
            ) : (
              <Radar size={24} color={palette.accentInk} />
            )}
            <Text
              accessibilityRole="header"
              style={{ color: palette.foreground, fontSize: 24, fontFamily: typography.title }}
            >
              {savingFilters
                ? t("Ukladám filtre…", "Ukládám filtry…", "Saving filters…")
                : loadingMatches
                  ? t("Hľadám nové spojenia…", "Hledám nová spojení…", "Finding new matches…")
                  : matchesQuery.isError
                    ? t(
                        "Spojenia sa nepodarilo načítať",
                        "Spojení se nepodařilo načíst",
                        "Could not load matches",
                      )
                    : needsLocation
                      ? t("Chýba tvoja poloha", "Chybí tvá poloha", "Location needed")
                      : reachedDailyLimit
                        ? t(
                            "Dnešný výber je vyčerpaný",
                            "Dnešní výběr je vyčerpán",
                            "Today's picks are done",
                          )
                        : t(
                            "Zatiaľ žiadne nové spojenia",
                            "Zatím žádná nová spojení",
                            "No new matches yet",
                          )}
            </Text>
            <Text style={{ color: palette.mutedForeground }}>
              {matchesQuery.isError
                ? t(
                    "Skontroluj pripojenie a skús hľadať znova.",
                    "Zkontroluj připojení a zkus hledat znovu.",
                    "Check your connection and try again.",
                  )
                : needsLocation
                  ? t(
                      `Pre spojenia v okruhu do ${savedRadius} km potrebujeme tvoju polohu. Bez nej neuvidíš ľudí v okolí a ostatní v ich okruhu neuvidia teba.`,
                      `Pro spojení v okruhu do ${savedRadius} km potřebujeme tvou polohu. Bez ní neuvidíš lidi v okolí a ostatní v jejich okruhu neuvidí tebe.`,
                      `We need your location to show matches within ${savedRadius} km. Without it, you won't see nearby people and they won't see you.`,
                    )
                  : reachedDailyLimit
                    ? t(
                        "Dnes si už prešiel všetkých 3 ľudí. Nové profily sa zobrazia zajtra.",
                        "Dnes jsi už prošel všech 3 lidí. Nové profily se zobrazí zítra.",
                        "You've seen all 3 picks for today. New profiles arrive tomorrow.",
                      )
                    : savedRadius < WORLDWIDE_RADIUS
                      ? t(
                          "Skús vo filtroch zväčšiť okruh.",
                          "Zkus ve filtrech zvětšit okruh.",
                          "Try increasing your distance range in filters.",
                        )
                      : hasNarrowFilters
                        ? t(
                            "Skús upraviť filtre alebo sa sem vráť neskôr.",
                            "Zkus upravit filtry nebo se sem vrať později.",
                            "Try adjusting your filters or check back later.",
                          )
                        : t(
                            "Skús sa sem vrátiť neskôr.",
                            "Zkus se sem vrátit později.",
                            "Check back later.",
                          )}
            </Text>
            {!savingFilters && !loadingMatches && !matchesQuery.isError && needsLocation && (
              <>
                {locationError && (
                  <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
                    {locationBlocked
                      ? t(
                          "Prístup k polohe je v nastaveniach zakázaný. Otvor nastavenia zariadenia alebo prepni okruh na Celý svet.",
                          "Přístup k poloze je v nastavení zakázán. Otevři nastavení zařízení nebo přepni okruh na Celý svět.",
                          "Location access is blocked in settings. Open device settings or switch range to Worldwide.",
                        )
                      : t(
                          "Polohu sa nepodarilo získať. Povoľ prístup v nastaveniach zariadenia alebo prepni okruh na Celý svet.",
                          "Polohu se nepodařilo získat. Povol přístup v nastavení zařízení nebo přepni okruh na Celý svět.",
                          "Could not get location. Allow access in device settings or switch range to Worldwide.",
                        )}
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
                    <Text style={{ color: palette.accentForeground, fontFamily: typography.strong }}>
                      {locating
                        ? t("Zisťujem polohu…", "Zjišťuji polohu…", "Finding location…")
                        : locationBlocked
                          ? t("Otvoriť nastavenia", "Otevřít nastavení", "Open settings")
                          : t("Zapnúť polohu", "Zapnout polohu", "Enable location")}
                    </Text>
                  </MotionPressable>
                  <MotionPressable
                    accessibilityRole="button"
                    disabled={locating}
                    onPress={openFilters}
                    style={button}
                  >
                    <SlidersHorizontal size={16} color={palette.foreground} />
                    <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>
                      {t("Otvoriť filtre", "Otevřít filtry", "Open filters")}
                    </Text>
                  </MotionPressable>
                </View>
              </>
            )}
            {!savingFilters &&
              !loadingMatches &&
              !matchesQuery.isError &&
              !needsLocation &&
              reachedDailyLimit && (
                <MotionPressable
                  accessibilityRole="button"
                  onPress={() => {
                    haptic("tap");
                    router.navigate("/(tabs)/messages");
                  }}
                  style={accentButton}
                >
                  <MessageCircle size={18} color={palette.accentForeground} />
                  <Text style={{ color: palette.accentForeground, fontFamily: typography.strong }}>
                    {t("Prejsť do Správ", "Přejít do Zpráv", "Go to Messages")}
                  </Text>
                </MotionPressable>
              )}
            {!savingFilters &&
              !loadingMatches &&
              !matchesQuery.isError &&
              !needsLocation &&
              !reachedDailyLimit &&
              (savedRadius < WORLDWIDE_RADIUS || hasNarrowFilters) && (
                <MotionPressable
                  accessibilityRole="button"
                  onPress={openFilters}
                  style={accentButton}
                >
                  <SlidersHorizontal size={18} color={palette.accentForeground} />
                  <Text style={{ color: palette.accentForeground, fontFamily: typography.strong }}>
                    {savedRadius < WORLDWIDE_RADIUS
                      ? t("Zväčšiť okruh", "Zvětšit okruh", "Expand range")
                      : t("Upraviť filtre", "Upravit filtry", "Edit filters")}
                  </Text>
                </MotionPressable>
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
                <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>
                  {t("Skúsiť znova", "Zkusit znovu", "Try again")}
                </Text>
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
          style={sheetPanel}
          contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 20, gap: 14 }}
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
              style={{ color: palette.foreground, fontSize: 20, fontFamily: typography.title }}
            >
              {t("Filtre odporúčaní", "Filtry doporučení", "Match filters")}
            </Text>
            <MotionPressable
              accessibilityRole="button"
              accessibilityLabel={t("Zavrieť filtre", "Zavřít filtry", "Close filters")}
              disabled={savingFilters}
              onPress={() => {
                haptic("tap");
                setFilterOpen(false);
              }}
              style={{ ...button, width: 44, paddingHorizontal: 0 }}
            >
              <X size={20} color={palette.foreground} />
            </MotionPressable>
          </View>
          <Text style={{ color: palette.mutedForeground }}>
            {t(
              "V Spojeniach uvidíš iba ľudí v nastavenej vzdialenosti.",
              "Ve Spojeních uvidíš jen lidi v nastavené vzdálenosti.",
              "In Matches you'll only see people within your chosen distance.",
            )}
          </Text>
          <View style={{ backgroundColor: palette.background, borderRadius: Radius.md, padding: 14, gap: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={{ color: palette.mutedForeground, flex: 1 }}>
                {t("Maximálna vzdialenosť", "Maximální vzdálenost", "Maximum distance")}
              </Text>
              <View
                style={{
                  backgroundColor: palette.muted,
                  borderRadius: Radius.pill,
                  paddingHorizontal: 9,
                  paddingVertical: 5,
                }}
              >
                <Text style={{ color: palette.accentInk, fontFamily: typography.strong }}>
                  {formatSearchRange(draftRadius, locale)}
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
              accessibilityLabel={t("Maximálna vzdialenosť", "Maximální vzdálenost", "Maximum distance")}
            />
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ color: palette.mutedForeground }}>5 km</Text>
              <Text style={{ color: palette.mutedForeground }}>
                {t("Celý svet", "Celý svět", "Worldwide")}
              </Text>
            </View>
          </View>
          <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>
            {t("Koho hľadáš", "Koho hledáš", "Who are you looking for?")}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {SEARCH_TARGETS.filter(
              ({ value }) => profile?.gender !== "other" || value === "all",
            ).map(({ value, label }) => {
              const localizedLabel =
                value === "male"
                  ? t(label, "Muže", "Men")
                  : value === "female"
                    ? t(label, "Ženy", "Women")
                    : t(label, "Všechny", "Everyone");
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
                    if (selected) return;
                    haptic("tick");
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
                      fontFamily: typography.strong,
                    }}
                  >
                    {localizedLabel}
                  </Text>
                </MotionPressable>
              );
            })}
          </View>
          <View
            style={{
              backgroundColor: palette.background,
              borderRadius: Radius.md,
              padding: 12,
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
            }}
          >
            <ShieldCheck size={18} color={palette.accentInk} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>
                {t("Iba overené profily", "Pouze ověřené profily", "Verified profiles only")}
              </Text>
              <Text style={{ color: palette.mutedForeground, fontSize: 12 }}>
                {t(
                  "Zobrazí iba ľudí s dokončeným Didit overením.",
                  "Zobrazí pouze lidi s dokončeným Didit ověřením.",
                  "Shows only people who completed Didit verification.",
                )}
              </Text>
            </View>
            <AppSwitch
              accessibilityLabel={t(
                "Iba overené profily",
                "Pouze ověřené profily",
                "Verified profiles only",
              )}
              value={draftVerifiedOnly}
              disabled={savingFilters}
              onValueChange={(value) => {
                haptic("tick");
                setDraftVerifiedOnly(value);
              }}
            />
          </View>
          {filterError && (
            <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
              {t(
                "Filtre sa nepodarilo uložiť. Skús to znova.",
                "Filtry se nepodařilo uložit. Zkus to znovu.",
                "Could not save filters. Try again.",
              )}
            </Text>
          )}
          <MotionPressable
            accessibilityRole="button"
            accessibilityState={{ disabled: savingFilters || !hasChanges }}
            onPress={() => void applyFilters()}
            disabled={savingFilters || !hasChanges}
            style={{ ...accentButton, opacity: savingFilters || !hasChanges ? 0.55 : 1 }}
          >
            <Text style={{ color: palette.accentForeground, fontFamily: typography.strong }}>
              {savingFilters
                ? t("Ukladám…", "Ukládám…", "Saving…")
                : t("Použiť filtre", "Použít filtry", "Apply filters")}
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
            <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>
              {t("Zrušiť", "Zrušit", "Cancel")}
            </Text>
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
          style={sheetPanel}
          contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 20, gap: 12 }}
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
              style={{ color: palette.foreground, fontSize: 20, fontFamily: typography.title }}
            >
              {t("Nahlásiť profil", "Nahlásit profil", "Report profile")}
            </Text>
            <MotionPressable
              accessibilityRole="button"
              accessibilityLabel={t("Zavrieť nahlásenie", "Zavřít nahlášení", "Close report")}
              disabled={reporting}
              onPress={() => setReportTarget(null)}
              style={{ ...button, width: 44, paddingHorizontal: 0 }}
            >
              <X size={20} color={palette.foreground} />
            </MotionPressable>
          </View>
          <Text style={{ color: palette.mutedForeground }}>
            {t(
              "Profil sa ti už v Spojeniach nezobrazí a podnet zaznamenáme na kontrolu.",
              "Profil se ti už ve Spojeních nezobrazí a podnět zaznamenáme ke kontrole.",
              "This profile will no longer appear in your Matches and we'll review your report.",
            )}
          </Text>
          {Object.entries(reportReasons).map(([reason, label]) => (
            <MotionPressable
              key={reason}
              accessibilityRole="button"
              disabled={reporting}
              onPress={() => void submitProfileReport(reason as ReportReason)}
              style={{ ...button, justifyContent: "flex-start", paddingHorizontal: 14 }}
            >
              <Text style={{ color: palette.foreground, fontFamily: typography.emphasis }}>{label}</Text>
            </MotionPressable>
          ))}
          {reportError && (
            <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
              {t(
                "Profil sa nepodarilo nahlásiť. Skús to znova.",
                "Profil se nepodařilo nahlásit. Zkus to znovu.",
                "Could not report profile. Try again.",
              )}
            </Text>
          )}
          <MotionPressable
            accessibilityRole="button"
            disabled={reporting}
            onPress={() => setReportTarget(null)}
            style={button}
          >
            <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>
              {t("Zrušiť", "Zrušit", "Cancel")}
            </Text>
          </MotionPressable>
        </ScrollView>
      </SheetModal>
    </View>
  );
}
