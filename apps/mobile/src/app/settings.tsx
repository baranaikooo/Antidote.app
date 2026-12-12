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
import { useAppTheme } from "@/lib/theme-context";

type SettingsPatch = Partial<Pick<UserProfile, "status" | "haptic_profile" | "geo_density">>;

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
    <View
      style={{
        paddingVertical: 12,
        gap: 16,
      }}
    >
      <Text
        accessibilityRole="header"
        style={{ color: palette.foreground, fontFamily: typography.title, fontSize: 22 }}
      >
        {title}
      </Text>
      {children}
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
      <Text style={{ color: palette.foreground, fontWeight: "600" }}>{label}</Text>
      <View
        accessibilityRole="radiogroup"
        style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
      >
        {options.map(([choice, name]) => (
          <Pressable
            key={choice}
            onPress={() => onChange(choice)}
            accessibilityRole="radio"
            accessibilityState={{ checked: choice === value, disabled }}
            disabled={disabled}
            style={{
              flexGrow: 1,
              minHeight: 48,
              paddingVertical: 8,
              paddingHorizontal: 10,
              justifyContent: "center",
              alignItems: "center",
              borderRadius: 999,
              backgroundColor: choice === value ? palette.foreground : palette.surface,
            }}
          >
            <Text
              style={{
                color: choice === value ? palette.background : palette.foreground,
                fontWeight: "600",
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
          fontWeight: "600",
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
    haptic("tap");
    if (deviceStatus && !deviceStatus.canAskAgain && !deviceStatus.granted) {
      await Linking.openSettings().catch(() => {
        setNotice("Otvor nastavenia zariadenia a povoľ upozornenia pre Antidote.");
      });
      return;
    }
    setPushBusy(true);
    try {
      const granted = await acceptNotificationPrimer(userId);
      await Promise.all([deviceStatusQuery.refetch(), notificationOptionsQuery.refetch()]);
      if (granted) {
        haptic("success");
        setNotice("Upozornenia boli zapnuté.");
      } else {
        haptic("warning");
        setNotice("Upozornenia nie sú v zariadení povolené.");
      }
    } catch (error) {
      haptic("error");
      setNotice(error instanceof Error ? error.message : "Upozornenia sa nepodarilo zapnúť.");
    } finally {
      setPushBusy(false);
    }
  };

  const togglePushOption = (key: keyof PushNotificationOptions, nextValue: boolean) => {
    if (!togglesInteractive) return;
    haptic("tap");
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
        if (pendingPushSavesRef.current === 1) {
          haptic("success");
        }
      } catch (error) {
        if (pendingPushSavesRef.current === 1) {
          queryClient.setQueryData(["push-options", userId], confirmedPushRef.current);
        }
        haptic("error");
        setNotice(
          error instanceof Error ? error.message : "Nastavenie upozornení sa nepodarilo uložiť.",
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
            ? "Tvoj profil je dočasne skrytý."
            : "Ostatní už znova vidia tvoj profil.",
        );
      } else if (!change.haptic_profile) {
        haptic("success");
      }
    },
    onError: () => {
      haptic("error");
      setNotice("Nastavenie sa nepodarilo uložiť. Skús to znova.");
    },
  });
  const locate = useMutation({
    mutationFn: refreshLocation,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["discover", userId] });
      haptic("success");
      setNotice("Poloha bola aktualizovaná.");
    },
    onError: () => {
      haptic("error");
      setNotice("Polohu sa nepodarilo zistiť. Zapni polohu v zariadení a povoľ k nej prístup.");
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
        "Chyba",
        error instanceof Error
          ? error.message
          : deleting
            ? "Účet sa nepodarilo zmazať."
            : "Odhlásenie sa nepodarilo. Skús to znova.",
      );
    } finally {
      setAccountBusy(false);
    }
  };

  const confirm = (deleting: boolean) => {
    Alert.alert(
      deleting ? "Naozaj chceš vymazať účet?" : "Naozaj sa chceš odhlásiť?",
      deleting
        ? "Všetky informácie, výsledky testov a správy budú natrvalo vymazané. Táto akcia je nevratná."
        : "K svojmu profilu sa môžeš kedykoľvek znova prihlásiť.",
      [
        { text: "Zrušiť", style: "cancel" },
        {
          text: deleting ? "Vymazať účet" : "Odhlásiť sa",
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
        accessibilityLabel="Späť na profil"
        onPress={() => {
          haptic("tap");
          if (router.canGoBack()) router.back();
          else router.replace("/(tabs)/profile");
        }}
        style={{
          minHeight: 48,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          alignSelf: "flex-start",
          paddingHorizontal: 8,
        }}
      >
        <ArrowLeft size={18} color={palette.foreground} />
        <Text style={{ color: palette.foreground, fontWeight: "700" }}>Profil</Text>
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
        Nastavenia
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

      <SettingsPanel title="Prispôsobenie">
        <Choices
          label="Vzhľad"
          value={mode}
          options={THEME_CHOICES}
          onChange={(next) => {
            haptic("tap");
            setMode(next);
            void supabase.auth.updateUser({ data: { theme: next } }).catch(() => {});
          }}
        />
        <Choices
          label="Odozva na dotyk"
          value={profile.haptic_profile ?? "TACTILE"}
          options={HAPTIC_CHOICES}
          disabled={save.isPending}
          onChange={(haptic_profile) => {
            triggerHapticForProfile("tap", haptic_profile);
            save.mutate({ haptic_profile });
          }}
        />
      </SettingsPanel>

      <SettingsPanel title="Súkromie a povolenia">
        <SettingsRow
          label="Mikrofón"
          detail={microphonePermission?.granted ? "Povolený" : "Nepovolený"}
        />
        <SettingsRow
          label="Kamera"
          detail={cameraPermission?.granted ? "Povolená" : "Nepovolená"}
        />
        <SettingsRow
          label={locate.isPending ? "Vyhľadávam polohu…" : "Aktualizovať polohu"}
          detail={profile.coords ? "Dostupná" : "Nezistená"}
          disabled={locate.isPending}
          onPress={() => {
            haptic("tap");
            locate.mutate();
          }}
        />
        <Choices
          label="Poloha sa aktualizuje po zmene o"
          value={profile.geo_density ?? "BALANCED_2KM"}
          options={GEO_CHOICES}
          disabled={save.isPending}
          onChange={(geo_density) => {
            haptic("tap");
            save.mutate({ geo_density });
          }}
        />
      </SettingsPanel>

      <SettingsPanel title="Upozornenia">
        {notificationOptionsQuery.isError ? (
          <View
            style={{
              backgroundColor: palette.background,
              borderColor: palette.border,
              borderWidth: 1,
              borderRadius: 16,
              padding: 12,
              gap: 10,
            }}
          >
            <Text style={{ color: palette.destructive, fontWeight: "600" }}>
              Nastavenia upozornení sa nepodarilo načítať.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                haptic("tap");
                void Promise.all([deviceStatusQuery.refetch(), notificationOptionsQuery.refetch()]);
              }}
              style={{
                minHeight: 42,
                borderRadius: 999,
                backgroundColor: palette.accent,
                alignItems: "center",
                justifyContent: "center",
                paddingHorizontal: 14,
              }}
            >
              <Text style={{ color: palette.accentForeground, fontWeight: "700" }}>
                Skúsiť znova
              </Text>
            </Pressable>
          </View>
        ) : (
          <>
            {deviceStatus && !deviceStatus.supported ? (
              <View
                style={{
                  backgroundColor: palette.background,
                  borderColor: palette.border,
                  borderWidth: 1,
                  borderRadius: 16,
                  padding: 12,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 11,
                    backgroundColor: palette.muted,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <BellOff size={17} color={palette.mutedForeground} />
                </View>
                <Text style={{ flex: 1, color: palette.mutedForeground, fontSize: 13 }}>
                  Push upozornenia nie sú v tomto zostavení zariadenia dostupné.
                </Text>
              </View>
            ) : deviceStatus &&
              (!osGranted || !pushRegistered) &&
              !notificationOptionsQuery.isLoading ? (
              <View
                style={{
                  backgroundColor: palette.background,
                  borderColor: palette.border,
                  borderWidth: 1,
                  borderRadius: 16,
                  padding: 12,
                  gap: 10,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <View
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 11,
                      backgroundColor: palette.secondary,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {osGranted ? (
                      <BellRing size={17} color={palette.accentInk} />
                    ) : (
                      <BellOff size={17} color={palette.accentInk} />
                    )}
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ color: palette.foreground, fontWeight: "700" }}>
                      {osGranted
                        ? "Dokonči aktiváciu upozornení"
                        : "Upozornenia v zariadení sú vypnuté"}
                    </Text>
                    <Text style={{ color: palette.mutedForeground, fontSize: 12 }}>
                      {osGranted
                        ? "Kliknutím nižšie alebo prepnutím kategórie aktivuješ doručovanie pre toto zariadenie."
                        : "Povoľ upozornenia, aby ti neušli hlasovky ani nové spojenia."}
                    </Text>
                  </View>
                </View>
                <Pressable
                  accessibilityRole="button"
                  disabled={pushBusy}
                  onPress={() => void enableDeviceNotifications()}
                  style={{
                    minHeight: 44,
                    borderRadius: 999,
                    backgroundColor: palette.accent,
                    alignItems: "center",
                    justifyContent: "center",
                    paddingHorizontal: 14,
                    opacity: pushBusy ? 0.6 : 1,
                  }}
                >
                  <Text style={{ color: palette.accentForeground, fontWeight: "700" }}>
                    {pushBusy
                      ? "Zapínam upozornenia…"
                      : !osGranted && !deviceStatus.canAskAgain
                        ? "Otvoriť nastavenia zariadenia"
                        : "Zapnúť upozornenia"}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            <View
              style={{
                backgroundColor: palette.background,
                borderColor: palette.border,
                borderWidth: 1,
                borderRadius: 16,
                overflow: "hidden",
              }}
            >
              {(
                [
                  [
                    "voice_replies",
                    "Hlasové odpovede",
                    "Keď druhá osoba nahrá odpoveď na otázku.",
                    Mic,
                  ],
                  [
                    "chat_messages",
                    "Nové správy",
                    "Správy a hlasovky v otvorených rozhovoroch.",
                    MessageCircle,
                  ],
                  [
                    "new_matches",
                    "Nové spojenia",
                    "Keď ti niekto otvorí prvú spoločnú otázku.",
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
                      paddingHorizontal: 12,
                      paddingVertical: 10,
                      minHeight: 56,
                      borderTopWidth: index > 0 ? 1 : 0,
                      borderTopColor: palette.border,
                      opacity: togglesInteractive ? 1 : 0.6,
                    }}
                  >
                    <View
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 11,
                        backgroundColor: checked ? palette.secondary : palette.muted,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icon
                        size={17}
                        color={checked ? palette.accentInk : palette.mutedForeground}
                      />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ color: palette.foreground, fontWeight: "600" }}>{title}</Text>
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

      <SettingsPanel title="Aktualizácie aplikácie">
        <AppUpdateSettings />
      </SettingsPanel>

      <SettingsPanel title="Informácie">
        {LEGAL_LINKS.map(([doc, label]) => (
          <Link key={doc} href={`/legal/${doc}`} asChild>
            <Pressable
              accessibilityRole="link"
              style={{ flexDirection: "row", minHeight: 48, alignItems: "center" }}
            >
              <Text style={{ color: palette.foreground, flex: 1, fontWeight: "600" }}>{label}</Text>
              <ChevronRight size={17} color={palette.mutedForeground} />
            </Pressable>
          </Link>
        ))}
      </SettingsPanel>

      <SettingsPanel title="Účet">
        {profile.status !== "BANNED" && (
          <SettingsRow
            label="Skryť profil"
            detail={frozen ? "Zapnuté" : "Vypnuté"}
            disabled={save.isPending}
            onPress={() => {
              haptic("warning");
              save.mutate({ status: frozen ? "ACTIVE" : "FROZEN" });
            }}
          />
        )}
        <SettingsRow
          label="Odhlásiť sa"
          disabled={accountBusy}
          icon={<LogOut size={18} color={palette.foreground} />}
          onPress={() => {
            haptic("tap");
            confirm(false);
          }}
        />
        <SettingsRow
          label="Vymazať účet"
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
