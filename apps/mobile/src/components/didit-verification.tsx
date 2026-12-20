import {
  canWithdrawLiveness,
  getLivenessCopy,
  livenessRequest,
  livenessStatus,
  type LivenessVerification,
} from "@antidote/shared/liveness-verification";
import type { AppLocale } from "@antidote/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { ScanFace, ShieldCheck } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform, Text, View } from "react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { AppSwitch } from "@/components/app-switch";
import { MotionPressable } from "@/components/motion-pressable";
import { useHaptic } from "@/lib/haptics";
import { useAppLocale } from "@/lib/locale-context";
import { supabase } from "@/lib/supabase";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";
import { Radius } from "@/theme";

const statusEntrance = FadeIn.duration(150).reduceMotion(ReduceMotion.System);

function Action({
  label,
  primary,
  disabled,
  onPress,
}: {
  label: string;
  primary?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { palette } = useAppTheme();
  const color = primary ? palette.accentForeground : palette.foreground;
  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 48,
        borderRadius: Radius.pill,
        paddingHorizontal: 16,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        backgroundColor: primary ? palette.accent : palette.secondary,
        opacity: disabled ? 0.6 : 1,
      }}
    >
      <Text style={{ color, fontFamily: typography.strong, flexShrink: 1 }}>{label}</Text>
    </MotionPressable>
  );
}

async function loadVerification(
  action: "status" | "start" | "withdraw",
  locale: AppLocale = "sk",
) {
  const { data, error } = await supabase.functions.invoke<LivenessVerification>("didit-live", {
    body: livenessRequest(action),
  });
  if (error || !data) throw new Error(getLivenessCopy(locale).messages.unavailable);
  return data;
}

const verificationKey = (userId: string) => ["didit-live", userId];

export function useLivenessStatus(userId: string) {
  const { locale } = useAppLocale();
  return useQuery({
    queryKey: verificationKey(userId),
    retry: false,
    gcTime: 0,
    queryFn: () => loadVerification("status", locale),
  });
}

export function ProfileLivenessVerification({ userId }: { userId: string }) {
  const { palette } = useAppTheme();
  const { locale, t } = useAppLocale();
  const livenessCopy = getLivenessCopy(locale);
  const haptic = useHaptic();
  const queryKey = verificationKey(userId);
  const queryClient = useQueryClient();
  const [consent, setConsent] = useState(false);
  const [confirmWithdrawal, setConfirmWithdrawal] = useState(false);
  const [openFailed, setOpenFailed] = useState(false);
  const [opening, setOpening] = useState(false);
  const browserOpen = useRef(false);
  const status = useLivenessStatus(userId);
  const { refetch } = status;
  const finishVerification = useCallback(() => {
    if (!browserOpen.current) return;
    browserOpen.current = false;
    setOpening(false);
    void refetch();
  }, [refetch]);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") finishVerification();
    });
    return () => sub.remove();
  }, [finishVerification]);

  async function openVerification(url: string) {
    if (browserOpen.current) return;
    setOpenFailed(false);
    try {
      const target = new URL(url);
      if (target.origin !== "https://verify.didit.me" || target.username || target.password) {
        setOpenFailed(true);
        return;
      }
      browserOpen.current = true;
      setOpening(true);
      const result = await WebBrowser.openBrowserAsync(target.href, {
        createTask: false,
        toolbarColor: palette.surface,
        dismissButtonStyle: "close",
      });
      if (Platform.OS !== "android" || result.type !== WebBrowser.WebBrowserResultType.OPENED) {
        finishVerification();
      }
    } catch {
      browserOpen.current = false;
      setOpening(false);
      setOpenFailed(true);
    }
  }
  const change = useMutation({
    mutationFn: async (action: "start" | "withdraw") => {
      await queryClient.cancelQueries({ queryKey });
      return loadVerification(action, locale);
    },
    onSuccess: (next) => {
      setConsent(false);
      setConfirmWithdrawal(false);
      setOpenFailed(false);
      queryClient.setQueryData(queryKey, next);
    },
  });

  const verification = status.data;
  const state = verification?.state;
  const url = verification?.url;
  const busy = change.isPending || status.isFetching || opening;
  const canStart = state === "ready";
  const verified = state === "verified";
  const message = busy
    ? t("Načítavam…", "Načítám…", "Loading…")
    : state === "pending"
      ? t(
          "Overenie prebieha. Po návrate sa stav načíta automaticky.",
          "Ověření probíhá. Po návratu se stav načte automaticky.",
          "Verification in progress. Status refreshes automatically when you return.",
        )
      : verification
        ? livenessStatus(verification, locale)
        : "";
  const showRefresh = !verified && !canStart && !confirmWithdrawal && (!!verification || status.isError);
  const StatusIcon = verified ? ShieldCheck : ScanFace;

  return (
    <View
      style={{
        backgroundColor: palette.surface,
        borderRadius: Radius.xl,
        borderWidth: 1,
        borderColor: palette.resonanceGlow,
        padding: 22,
        gap: 16,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: 16,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: palette.muted,
          }}
        >
          <StatusIcon size={25} color={verified ? palette.sage : palette.accentInk} />
        </View>
        <Text
          accessibilityRole="header"
          style={{ flex: 1, color: palette.foreground, fontSize: 23, fontFamily: typography.display }}
        >
          {t("Overenie živosti", "Ověření živosti", "Liveness verification")}
        </Text>
      </View>
      <Text style={{ color: palette.mutedForeground, fontSize: 15, lineHeight: 22 }}>
        {t(
          "Didit pomocou krátkej selfie overí, či je pred kamerou živý človek. Overenie je dobrovoľné a výsledok potvrdzuje iba živosť.",
          "Didit pomocí krátké selfie ověří, zda je před kamerou živý člověk. Ověření je dobrovolné a výsledek potvrzuje pouze živost.",
          "Didit uses a quick selfie to check that a real person is in front of the camera. It is optional and only verifies liveness.",
        )}
      </Text>
      {!!message && (
        <Animated.Text
          key={message}
          entering={statusEntrance}
          accessibilityLiveRegion="polite"
          style={{ color: verified && !busy ? palette.sage : palette.foreground, fontFamily: typography.emphasis }}
        >
          {message}
        </Animated.Text>
      )}
      {(openFailed || change.isError || status.isError) && (
        <Text accessibilityLiveRegion="polite" style={{ color: palette.destructive }}>
          {openFailed
            ? t(
                "Didit sa nepodarilo otvoriť.",
                "Didit se nepodařilo otevřít.",
                "Could not open Didit.",
              )
            : t(
                "Požiadavka sa nepodarila. Skús to znova.",
                "Požadavek se nezdařil. Zkus to znovu.",
                "Request failed. Try again.",
              )}
        </Text>
      )}
      {canStart && (
        <>
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-start",
              gap: 10,
              backgroundColor: palette.muted,
              borderRadius: 16,
              padding: 12,
            }}
          >
            <AppSwitch
              accessibilityLabel={t(
                "Súhlas so spracovaním selfie a biometrickou analýzou",
                "Souhlas se zpracováním selfie a biometrickou analýzou",
                "Consent to selfie processing and biometric analysis",
              )}
              value={consent}
              onValueChange={(next) => {
                haptic("tick");
                setConsent(next);
              }}
              disabled={busy}
            />
            <Text style={{ flex: 1, color: palette.foreground, lineHeight: 20 }}>
              {livenessCopy.consent}{" "}
              <Link
                href="/legal/privacy"
                style={{ color: palette.accentInk, textDecorationLine: "underline" }}
              >
                {t("Ochrana súkromia", "Ochrana soukromí", "Privacy policy")}
              </Link>
            </Text>
          </View>
          <Action
            label={t("Spustiť overenie", "Spustit ověření", "Start verification")}
            primary
            disabled={busy || !consent}
            onPress={() => {
              haptic("tap");
              change.mutate("start", {
                onSuccess: (next) => {
                  if (next.state === "pending" && next.url) void openVerification(next.url);
                },
              });
            }}
          />
        </>
      )}
      {state === "pending" && url && !confirmWithdrawal && (
        <Action
          label={t("Pokračovať v overení", "Pokračovat v ověření", "Continue verification")}
          primary
          disabled={busy}
          onPress={() => void openVerification(url)}
        />
      )}
      {showRefresh && (
        <Action
          label={t("Skontrolovať výsledok", "Zkontrolovat výsledek", "Check result")}
          disabled={busy}
          onPress={() => {
            haptic("tap");
            change.reset();
            setOpenFailed(false);
            void status.refetch();
          }}
        />
      )}
      {confirmWithdrawal && (
        <Text style={{ color: palette.foreground }}>
          {t(
            "Odvolaním súhlasu odstrániš výsledok overenia a rozpracovanú reláciu v Didit.",
            "Odvoláním souhlasu odstraníš výsledek ověření a rozpracovanou relaci v Didit.",
            "Withdrawing consent deletes your verification result and any active Didit session.",
          )}
        </Text>
      )}
      {canWithdrawLiveness(state) && (
        <Action
          label={
            confirmWithdrawal
              ? t(
                  "Potvrdiť odvolanie súhlasu",
                  "Potvrdit odvolání souhlasu",
                  "Confirm withdrawal",
                )
              : t("Odvolať súhlas", "Odvolat souhlas", "Withdraw consent")
          }
          disabled={busy}
          onPress={() => {
            if (confirmWithdrawal) {
              haptic("warning");
              change.mutate("withdraw");
            } else {
              haptic("tap");
              setConfirmWithdrawal(true);
            }
          }}
        />
      )}
      {confirmWithdrawal && (
        <Action
          label={t("Späť", "Zpět", "Back")}
          disabled={busy}
          onPress={() => setConfirmWithdrawal(false)}
        />
      )}
    </View>
  );
}
