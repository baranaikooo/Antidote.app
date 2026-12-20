import { typography } from "@/typography";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCameraPermissions, useMicrophonePermissions } from "expo-camera";
import { Link, Redirect, useRouter } from "expo-router";
import {
  ArrowLeft,
  BellOff,
  BellRing,
  ChevronRight,
  Heart,
  LogOut,
  MessageCircle,
  Mic,
  Trash2,
} from "lucide-react-native";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Alert, AppState, Linking, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ThemeMode, UserProfile } from "@antidote/shared";
import { AppSwitch } from "@/components/app-switch";
import { AppUpdateSettings } from "@/components/update-notice";
import { useAuth } from "@/lib/auth-context";
import { triggerHapticForProfile, useHaptic } from "@/lib/haptics";
import {
  acceptNotificationPrimer,
  getNotificationDeviceStatus,
  readPushNotificationOptions,
  updatePushNotificationOptions,
  type PushNotificationOptions,
} from "@/lib/notifications";
import { messageAlertsStorageKey } from "@antidote/shared/message-notifications";
import {
  clearSnippetDraftFiles,
  deleteLocalVoiceDraft,
  kv,
  listLocalVoiceDraftKeys,
} from "@/lib/storage";
import { useRefreshLocation } from "@/lib/startup-permissions";
import { deleteOwnAccount, supabase } from "@/lib/supabase";
import { useAppLocale, type LocaleMode } from "@/lib/locale-context";
import { useAppTheme } from "@/lib/theme-context";
import { Radius } from "@/theme";

type SettingsPatch = Partial<Pick<UserProfile, "status" | "haptic_profile" | "geo_density">>;

const LOCALE_CHOICES: ReadonlyArray<readonly [LocaleMode, string]> = [
  ["system", "Systém"],
  ["sk", "Slovenčina"],
  ["cs", "Čeština"],
  ["en", "English"],
];
const THEME_CHOICES: ReadonlyArray<readonly [ThemeMode, string]> = [
  ["system", "Systém"],
  ["light", "Svetlý"],
  ["dark", "Tmavý"],
];
const HAPTIC_CHOICES = [
  ["STEALTH", "Vypnutá"],
  ["TACTILE", "Vyvážená"],
  ["MECHANICAL", "Výrazná"],
] as const;
const GEO_CHOICES = [
  ["ECO_5KM", "5 km"],
  ["BALANCED_2KM", "2 km"],
  ["HIGH_FREQ_500M", "500 m"],
] as const;
const LEGAL_LINKS = [
  ["terms", "Podmienky používania"],
  ["privacy", "Ochrana súkromia"],
  ["cookies", "Lokálne úložisko"],
  ["contact", "Kontakt"],
] as const;

function SettingsPanel({ title, children }: { title: string; children: ReactNode }) {
  const { palette } = useAppTheme();
  return (
    <View style={{ gap: 10 }}>
      <Text
        accessibilityRole="header"
        style={{
          color: palette.mutedForeground,
          fontFamily: typography.strong,
          fontSize: 13,
          paddingHorizontal: 4,
        }}
      >
        {title}
      </Text>
      <View
        style={{
          backgroundColor: palette.surface,
          borderRadius: Radius.lg,
          borderCurve: "continuous",
          borderWidth: 1,
          borderColor: palette.border,
          padding: 16,
          gap: 14,
        }}
      >
        {children}
      </View>
    </View>
  );
}

function Choices<T extends string>({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<readonly [T, string]>;
  disabled?: boolean;
  onChange: (choice: T) => void;
}) {
  const { palette } = useAppTheme();
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: palette.foreground, fontFamily: typography.emphasis, fontSize: 15 }}>
        {label}
      </Text>
      <View
        accessibilityRole="radiogroup"
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 4,
          padding: 3,
          borderRadius: Radius.lg,
          backgroundColor: palette.muted,
        }}
      >
        {options.map(([choice, name]) => (
          <Pressable
            key={choice}
            onPress={() => {
              if (value !== choice) onChange(choice);
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: choice === value, disabled }}
            disabled={disabled}
            style={{
              flexGrow: 1,
              minHeight: 44,
              paddingVertical: 6,
              paddingHorizontal: 10,
              justifyContent: "center",
              alignItems: "center",
              borderRadius: Radius.md,
              backgroundColor: choice === value ? palette.foreground : "transparent",
            }}
          >
            <Text
              style={{
                color: choice === value ? palette.background : palette.foreground,
                fontFamily: choice === value ? typography.strong : typography.emphasis,
                fontSize: 13,
              }}
            >
              {name}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function SettingsRow({
  label,
  detail,
  onPress,
  icon,
  disabled,
  destructive,
}: {
  label: string;
  detail?: string;
  onPress?: () => void;
  icon?: ReactNode;
  disabled?: boolean;
  destructive?: boolean;
}) {
  const { palette } = useAppTheme();
  const contents = (
    <>
      {icon}
      <Text
        style={{
          color: destructive ? palette.destructive : palette.foreground,
          flex: 1,
          fontFamily: typography.emphasis,
        }}
      >
        {label}
      </Text>
      {detail ? (
        <Text style={{ color: palette.mutedForeground }}>{detail}</Text>
      ) : (
        onPress && <ChevronRight size={17} color={palette.mutedForeground} />
      )}
    </>
  );
  const style = { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10 } as const;
  return onPress ? (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={style}>
      {contents}
    </Pressable>
  ) : (
    <View style={style}>{contents}</View>
  );
}

export default function SettingsScreen() {
  const { ready, user, profile, profileLoaded } = useAuth();
  if (!ready || (user && !profileLoaded)) return null;
  if (!user) return <Redirect href="/landing" />;
  if (!profile) return <Redirect href="/onboarding" />;
  return <SettingsForUser key={user.id} userId={user.id} profile={profile} />;
}

function SettingsForUser({ userId, profile }: { userId: string; profile: UserProfile }) {
  const { palette, mode, setMode } = useAppTheme();
  const { mode: localeMode, setMode: setLocaleMode, t } = useAppLocale();
  const { signOut, setProfile } = useAuth();
  const router = useRouter();
  const haptic = useHaptic();
  const insets = useSafeAreaInsets();
  const [cameraPermission] = useCameraPermissions();
  const [microphonePermission] = useMicrophonePermissions();
  const refreshLocation = useRefreshLocation();
  const queryClient = useQueryClient();
  const [accountBusy, setAccountBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [pushBusy, setPushBusy] = useState(false);
  const pendingPushSavesRef = useRef(0);
  const confirmedPushRef = useRef<PushNotificationOptions | null>(null);
  const pushSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const deviceStatusQuery = useQuery({
    queryKey: ["push-device-status", userId],
    queryFn: getNotificationDeviceStatus,
  });
  const notificationOptionsQuery = useQuery({
    queryKey: ["push-options", userId],
    queryFn: readPushNotificationOptions,
  });
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void deviceStatusQuery.refetch();
        void notificationOptionsQuery.refetch();
      }
    });
    return () => subscription.remove();
  }, [deviceStatusQuery, notificationOptionsQuery]);

  const deviceStatus = deviceStatusQuery.data;
  const pushSupported = deviceStatus?.supported ?? true;
  const osGranted = deviceStatus?.granted ?? false;
  const pushRegistered =
    notificationOptionsQuery.data !== null && notificationOptionsQuery.data !== undefined;
  const togglesInteractive =
    pushSupported &&
    osGranted &&
    !notificationOptionsQuery.isLoading &&
    !notificationOptionsQuery.isError;
  const defaultPushOptions: PushNotificationOptions = {
    voice_replies: true,
    chat_messages: true,
    new_matches: true,
  };
  const pushOptions: PushNotificationOptions = notificationOptionsQuery.data ?? defaultPushOptions;

  const enableDeviceNotifications = async () => {
    if (pushBusy) return;
    if (deviceStatus && !deviceStatus.canAskAgain && !deviceStatus.granted) {
      haptic("tap");
      await Linking.openSettings().catch(() => {
        setNotice(
          t(
            "Otvor nastavenia zariadenia a povoľ upozornenia pre Antidote.",
            "Otevři nastavení zařízení a povol oznámení pro Antidote.",
            "Open device settings and allow notifications for Antidote.",
          ),
        );
      });
      return;
    }
    setPushBusy(true);
    try {
      const granted = await acceptNotificationPrimer(userId);
      await Promise.all([deviceStatusQuery.refetch(), notificationOptionsQuery.refetch()]);
      if (granted) {
        haptic("success");
        setNotice(t("Upozornenia boli zapnuté.", "Oznámení byla zapnuta.", "Notifications enabled."));
      } else {
        haptic("warning");
        setNotice(
          t(
            "Upozornenia nie sú v zariadení povolené.",
            "Oznámení nejsou v zařízení povolena.",
            "Notifications are not enabled on this device.",
          ),
        );
      }
    } catch (error) {
      haptic("error");
      setNotice(
        error instanceof Error
          ? error.message
          : t(
              "Upozornenia sa nepodarilo zapnúť.",
              "Oznámení se nepodařilo zapnout.",
              "Could not enable notifications.",
            ),
      );
    } finally {
      setPushBusy(false);
    }
  };

  const togglePushOption = (key: keyof PushNotificationOptions, nextValue: boolean) => {
    if (!togglesInteractive) return;
    haptic("tick");
    const current =
      queryClient.getQueryData<PushNotificationOptions | null>(["push-options", userId]) ?? null;
    if (pendingPushSavesRef.current === 0) {
      confirmedPushRef.current = current;
    }
    const updated: PushNotificationOptions = {
      ...(current ?? defaultPushOptions),
      [key]: nextValue,
    };
    queryClient.setQueryData(["push-options", userId], updated);
    pendingPushSavesRef.current += 1;

    pushSaveQueueRef.current = pushSaveQueueRef.current.then(async () => {
      try {
        await updatePushNotificationOptions(userId, updated);
        confirmedPushRef.current = updated;
      } catch (error) {
        if (pendingPushSavesRef.current === 1) {
          queryClient.setQueryData(["push-options", userId], confirmedPushRef.current);
        }
        haptic("error");
        setNotice(
          error instanceof Error
            ? error.message
            : t(
                "Nastavenie upozornení sa nepodarilo uložiť.",
                "Nastavení oznámení se nepodařilo uložit.",
                "Could not save notification settings.",
              ),
        );
      } finally {
        pendingPushSavesRef.current = Math.max(0, pendingPushSavesRef.current - 1);
      }
    });
  };

  const save = useMutation({
    mutationFn: async (change: SettingsPatch) => {
      const { error } = await supabase.from("profiles").update(change).eq("id", userId);
      if (error) throw error;
      return change;
    },
    onSuccess: (change) => {
      setProfile((current) => (current?.id === userId ? { ...current, ...change } : current));
      if (change.status) {
        haptic("success");
        setNotice(
          change.status === "FROZEN"
            ? t(
                "Tvoj profil je dočasne skrytý.",
                "Tvůj profil je dočasně skrytý.",
                "Your profile is temporarily hidden.",
              )
            : t(
                "Ostatní už znova vidia tvoj profil.",
                "Ostatní už znovu vidí tvůj profil.",
                "Others can see your profile again.",
              ),
        );
      }
    },
    onError: () => {
      haptic("error");
      setNotice(
        t(
          "Nastavenie sa nepodarilo uložiť. Skús to znova.",
          "Nastavení se nepodařilo uložit. Zkus to znovu.",
          "Could not save setting. Try again.",
        ),
      );
    },
  });
  const locate = useMutation({
    mutationFn: refreshLocation,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["discover", userId] });
      haptic("success");
      setNotice(
        t("Poloha bola aktualizovaná.", "Poloha byla aktualizována.", "Location updated."),
      );
    },
    onError: () => {
      haptic("error");
      setNotice(
        t(
          "Polohu sa nepodarilo zistiť. Zapni polohu v zariadení a povoľ k nej prístup.",
          "Polohu se nepodařilo zjistit. Zapni polohu v zařízení a povol k ní přístup.",
          "Could not determine location. Enable location services and grant access.",
        ),
      );
    },
  });

  const leave = async (deleting: boolean) => {
    setAccountBusy(true);
    try {
      if (deleting) {
        await deleteOwnAccount();
        try {
          clearSnippetDraftFiles(userId);
        } catch {
          // Continue clearing the account session if the OS already removed the drafts.
        }
        for (const draft of listLocalVoiceDraftKeys(userId)) {
          try {
            deleteLocalVoiceDraft(...draft);
          } catch {
            /* Continue clearing the account session. */
          }
        }
        kv.remove(`antidote:didit-sandbox:${userId}`);
        kv.remove(messageAlertsStorageKey(userId));
        kv.remove(`reson:priorities:${userId}`);
      }
      await signOut();
      router.replace("/landing");
    } catch (error) {
      Alert.alert(
        t("Chyba", "Chyba", "Error"),
        error instanceof Error
          ? error.message
          : deleting
            ? t(
                "Účet sa nepodarilo zmazať.",
                "Účet se nepodařilo smazat.",
                "Could not delete account.",
              )
            : t(
                "Odhlásenie sa nepodarilo. Skús to znova.",
                "Odhlášení se nepodařilo. Zkus to znovu.",
                "Could not sign out. Try again.",
              ),
      );
    } finally {
      setAccountBusy(false);
    }
  };

  const confirm = (deleting: boolean) => {
    Alert.alert(
      deleting
        ? t("Naozaj chceš vymazať účet?", "Opravdu chceš smazat účet?", "Delete your account?")
        : t("Naozaj sa chceš odhlásiť?", "Opravdu se chceš odhlásit?", "Sign out?"),
      deleting
        ? t(
            "Všetky informácie, výsledky testov a správy budú natrvalo vymazané. Táto akcia je nevratná.",
            "Všechny informace, výsledky testů a zprávy budou trvale smazány. Tato akce je nevratná.",
            "All your profile data, test results, and messages will be permanently deleted. This cannot be undone.",
          )
        : t(
            "K svojmu profilu sa môžeš kedykoľvek znova prihlásiť.",
            "Ke svému profilu se můžeš kdykoli znovu přihlásit.",
            "You can sign back into your profile anytime.",
          ),
      [
        { text: t("Zrušiť", "Zrušit", "Cancel"), style: "cancel" },
        {
          text: deleting
            ? t("Vymazať účet", "Smazat účet", "Delete account")
            : t("Odhlásiť sa", "Odhlásit se", "Sign out"),
          style: deleting ? "destructive" : "default",
          onPress: () => void leave(deleting),
        },
      ],
    );
  };

  const frozen = profile.status === "FROZEN";
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={{
        padding: 18,
        paddingTop: insets.top + 10,
        paddingBottom: insets.bottom + 24,
        gap: 16,
      }}
      keyboardShouldPersistTaps="handled"
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("Späť na profil", "Zpět na profil", "Back to profile")}
        onPress={() => {
          haptic("tap");
          if (router.canGoBack()) router.back();
          else router.replace("/(tabs)/profile");
        }}
        style={{
          minHeight: 44,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          alignSelf: "flex-start",
          marginLeft: -4,
          paddingHorizontal: 4,
        }}
      >
        <ArrowLeft size={18} color={palette.foreground} />
        <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>
          {t("Profil", "Profil", "Profile")}
        </Text>
      </Pressable>
      <Text
        accessibilityRole="header"
        style={{
          color: palette.foreground,
          fontSize: 36,
          fontFamily: typography.title,
          letterSpacing: -1,
        }}
      >
        {t("Nastavenia", "Nastavení", "Settings")}
      </Text>
      {!!notice && (
        <Text
          selectable
          accessibilityLiveRegion="polite"
          style={{ color: palette.mutedForeground }}
        >
          {notice}
        </Text>
      )}

      <SettingsPanel title={t("Prispôsobenie", "Přizpůsobení", "Customization")}>
        <Choices
          label={t("Jazyk", "Jazyk", "Language")}
          value={localeMode}
          options={LOCALE_CHOICES.map(([value, label]) => [
            value,
            value === "system" ? t("Auto", "Auto", "Auto") : label,
          ])}
          onChange={(next) => {
            haptic("tick");
            setLocaleMode(next);
            void supabase.auth.updateUser({ data: { locale: next } }).catch(() => {});
          }}
        />
        <Choices
          label={t("Vzhľad", "Vzhled", "Appearance")}
          value={mode}
          options={THEME_CHOICES.map(([value, label]) => [
            value,
            value === "system"
              ? t(label, "Systém", "System")
              : value === "light"
                ? t(label, "Světlý", "Light")
                : t(label, "Tmavý", "Dark"),
          ])}
          onChange={(next) => {
            haptic("tick");
            setMode(next);
            void supabase.auth.updateUser({ data: { theme: next } }).catch(() => {});
          }}
        />
        <Choices
          label={t("Odozva na dotyk", "Haptická odezva", "Haptics")}
          value={profile.haptic_profile ?? "TACTILE"}
          options={HAPTIC_CHOICES.map(([value, label]) => [
            value,
            value === "STEALTH"
              ? t(label, "Vypnutá", "Off")
              : value === "TACTILE"
                ? t(label, "Vyvážená", "Balanced")
                : t(label, "Výrazná", "Strong"),
          ])}
          disabled={save.isPending}
          onChange={(haptic_profile) => {
            triggerHapticForProfile("tap", haptic_profile);
            save.mutate({ haptic_profile });
          }}
        />
      </SettingsPanel>

      <SettingsPanel title={t("Súkromie a povolenia", "Soukromí a oprávnění", "Privacy & permissions")}>
        <SettingsRow
          label={t("Mikrofón", "Mikrofon", "Microphone")}
          detail={
            microphonePermission?.granted
              ? t("Povolený", "Povolen", "Allowed")
              : t("Nepovolený", "Nepovolen", "Blocked")
          }
        />
        <SettingsRow
          label={t("Kamera", "Kamera", "Camera")}
          detail={
            cameraPermission?.granted
              ? t("Povolená", "Povolena", "Allowed")
              : t("Nepovolená", "Nepovolena", "Blocked")
          }
        />
        <SettingsRow
          label={
            locate.isPending
              ? t("Vyhľadávam polohu…", "Hledám polohu…", "Updating location…")
              : t("Aktualizovať polohu", "Aktualizovat polohu", "Update location")
          }
          detail={
            profile.coords
              ? t("Dostupná", "Dostupná", "Available")
              : t("Nezistená", "Nezjištěna", "Unknown")
          }
          disabled={locate.isPending}
          onPress={() => {
            locate.mutate();
          }}
        />
        <Choices
          label={t(
            "Poloha sa aktualizuje po zmene o",
            "Poloha se aktualizuje po změně o",
            "Update location after moving",
          )}
          value={profile.geo_density ?? "BALANCED_2KM"}
          options={GEO_CHOICES}
          disabled={save.isPending}
          onChange={(geo_density) => {
            haptic("tick");
            save.mutate({ geo_density });
          }}
        />
      </SettingsPanel>

      <SettingsPanel title={t("Upozornenia", "Oznámení", "Notifications")}>
        {notificationOptionsQuery.isError ? (
          <View
            style={{
              gap: 10,
            }}
          >
            <Text style={{ color: palette.destructive, fontFamily: typography.emphasis }}>
              {t(
                "Nastavenia upozornení sa nepodarilo načítať.",
                "Nastavení oznámení se nepodařilo načíst.",
                "Could not load notification settings.",
              )}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                haptic("tap");
                void Promise.all([deviceStatusQuery.refetch(), notificationOptionsQuery.refetch()]);
              }}
              style={{
                minHeight: 44,
                borderRadius: Radius.pill,
                backgroundColor: palette.accent,
                alignItems: "center",
                justifyContent: "center",
                paddingHorizontal: 14,
              }}
            >
              <Text style={{ color: palette.accentForeground, fontFamily: typography.strong }}>
                {t("Skúsiť znova", "Zkusit znovu", "Try again")}
              </Text>
            </Pressable>
          </View>
        ) : (
          <>
            {deviceStatus && !deviceStatus.supported ? (
              <View
                style={{
                  backgroundColor: palette.muted,
                  borderRadius: Radius.md,
                  padding: 12,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <BellOff size={17} color={palette.mutedForeground} />
                <Text style={{ flex: 1, color: palette.mutedForeground, fontSize: 13 }}>
                  {t(
                    "Push upozornenia nie sú v tomto zostavení zariadenia dostupné.",
                    "Push oznámení nejsou v tomto sestavení zařízení dostupná.",
                    "Push notifications are not available on this device build.",
                  )}
                </Text>
              </View>
            ) : deviceStatus &&
              (!osGranted || !pushRegistered) &&
              !notificationOptionsQuery.isLoading ? (
              <View
                style={{
                  backgroundColor: palette.muted,
                  borderRadius: Radius.md,
                  padding: 12,
                  gap: 10,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <View
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: Radius.sm,
                      backgroundColor: palette.surface,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {osGranted ? (
                      <BellRing size={16} color={palette.accentInk} />
                    ) : (
                      <BellOff size={16} color={palette.accentInk} />
                    )}
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ color: palette.foreground, fontFamily: typography.strong }}>
                      {osGranted
                        ? t(
                            "Dokonči aktiváciu upozornení",
                            "Dokonči aktivaci oznámení",
                            "Finish enabling notifications",
                          )
                        : t(
                            "Upozornenia v zariadení sú vypnuté",
                            "Oznámení v zařízení jsou vypnutá",
                            "Device notifications are off",
                          )}
                    </Text>
                    <Text style={{ color: palette.mutedForeground, fontSize: 12, lineHeight: 16 }}>
                      {osGranted
                        ? t(
                            "Kliknutím nižšie alebo prepnutím kategórie aktivuješ doručovanie pre toto zariadenie.",
                            "Klepnutím níže nebo přepnutím kategorie aktivuješ doručování pro toto zařízení.",
                            "Tap below or toggle a category to turn on delivery for this device.",
                          )
                        : t(
                            "Povoľ upozornenia, aby ti neušli hlasovky ani nové spojenia.",
                            "Povol oznámení, ať ti neutečou hlasovky ani nová spojení.",
                            "Allow notifications so you do not miss voice replies or new matches.",
                          )}
                    </Text>
                  </View>
                </View>
                <Pressable
                  accessibilityRole="button"
                  disabled={pushBusy}
                  onPress={() => void enableDeviceNotifications()}
                  style={{
                    minHeight: 44,
                    borderRadius: Radius.pill,
                    backgroundColor: palette.accent,
                    alignItems: "center",
                    justifyContent: "center",
                    paddingHorizontal: 14,
                    opacity: pushBusy ? 0.6 : 1,
                  }}
                >
                  <Text style={{ color: palette.accentForeground, fontFamily: typography.strong }}>
                    {pushBusy
                      ? t("Zapínam upozornenia…", "Zapínám oznámení…", "Enabling notifications…")
                      : !osGranted && !deviceStatus.canAskAgain
                        ? t(
                            "Otvoriť nastavenia zariadenia",
                            "Otevřít nastavení zařízení",
                            "Open device settings",
                          )
                        : t("Zapnúť upozornenia", "Zapnout oznámení", "Enable notifications")}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            <View>
              {(
                [
                  [
                    "voice_replies",
                    t("Hlasové odpovede", "Hlasové odpovědi", "Voice replies"),
                    t(
                      "Keď druhá osoba nahrá odpoveď na otázku.",
                      "Když druhá osoba nahraje odpověď na otázku.",
                      "When someone records an answer to the question.",
                    ),
                    Mic,
                  ],
                  [
                    "chat_messages",
                    t("Nové správy", "Nové zprávy", "New messages"),
                    t(
                      "Správy a hlasovky v otvorených rozhovoroch.",
                      "Zprávy a hlasovky v otevřených rozhovorech.",
                      "Messages and voice notes in open chats.",
                    ),
                    MessageCircle,
                  ],
                  [
                    "new_matches",
                    t("Nové spojenia", "Nová spojení", "New matches"),
                    t(
                      "Keď ti niekto otvorí prvú spoločnú otázku.",
                      "Když ti někdo otevře první společnou otázku.",
                      "When someone opens a shared question with you.",
                    ),
                    Heart,
                  ],
                ] as const
              ).map(([key, title, description, Icon], index) => {
                const checked = osGranted ? Boolean(pushOptions[key] ?? true) : false;
                return (
                  <View
                    key={key}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                      paddingVertical: 10,
                      minHeight: 54,
                      borderTopWidth: index > 0 ? 1 : 0,
                      borderTopColor: palette.border,
                      opacity: togglesInteractive ? 1 : 0.6,
                    }}
                  >
                    <View
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: Radius.sm,
                        backgroundColor: palette.muted,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icon
                        size={16}
                        color={checked ? palette.accentInk : palette.mutedForeground}
                      />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ color: palette.foreground, fontFamily: typography.emphasis }}>{title}</Text>
                      <Text
                        style={{ color: palette.mutedForeground, fontSize: 12, lineHeight: 16 }}
                      >
                        {description}
                      </Text>
                    </View>
                    <AppSwitch
                      accessibilityLabel={title}
                      value={checked}
                      disabled={!togglesInteractive}
                      onValueChange={(value) => togglePushOption(key, value)}
                    />
                  </View>
                );
              })}
            </View>
          </>
        )}
      </SettingsPanel>

      <SettingsPanel title={t("Aktualizácie aplikácie", "Aktualizace aplikace", "App updates")}>
        <AppUpdateSettings />
      </SettingsPanel>

      <SettingsPanel title={t("Informácie", "Informace", "Legal & info")}>
        {LEGAL_LINKS.map(([doc, label]) => (
          <Link key={doc} href={`/legal/${doc}`} asChild>
            <Pressable
              accessibilityRole="link"
              style={{ flexDirection: "row", minHeight: 48, alignItems: "center" }}
            >
              <Text style={{ color: palette.foreground, flex: 1, fontFamily: typography.emphasis }}>
                {doc === "terms"
                  ? t(label, "Podmínky používání", "Terms of use")
                  : doc === "privacy"
                    ? t(label, "Ochrana soukromí", "Privacy policy")
                    : doc === "cookies"
                      ? t(label, "Lokální úložiště", "Local storage")
                      : t(label, "Kontakt", "Contact")}
              </Text>
              <ChevronRight size={17} color={palette.mutedForeground} />
            </Pressable>
          </Link>
        ))}
      </SettingsPanel>

      <SettingsPanel title={t("Účet", "Účet", "Account")}>
        {profile.status !== "BANNED" && (
          <SettingsRow
            label={t("Skryť profil", "Skrýt profil", "Hide profile")}
            detail={
              frozen ? t("Zapnuté", "Zapnuto", "On") : t("Vypnuté", "Vypnuto", "Off")
            }
            disabled={save.isPending}
            onPress={() => {
              save.mutate({ status: frozen ? "ACTIVE" : "FROZEN" });
            }}
          />
        )}
        <SettingsRow
          label={t("Odhlásiť sa", "Odhlásit se", "Sign out")}
          disabled={accountBusy}
          icon={<LogOut size={18} color={palette.foreground} />}
          onPress={() => {
            haptic("tap");
            confirm(false);
          }}
        />
        <SettingsRow
          label={t("Vymazať účet", "Smazat účet", "Delete account")}
          disabled={accountBusy}
          destructive
          icon={<Trash2 size={18} color={palette.destructive} />}
          onPress={() => {
            haptic("warning");
            confirm(true);
          }}
        />
      </SettingsPanel>
    </ScrollView>
  );
}
