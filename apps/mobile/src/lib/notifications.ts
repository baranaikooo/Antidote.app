import { requireOptionalNativeModule } from "expo";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import {
  detectSystemLocale,
  normalizeLocaleMode,
  pickLocaleText,
  resolveLocale,
} from "@antidote/shared";
import { kv } from "./storage";
import { supabase } from "./supabase";

type PreviewModule = {
  hasFirebaseMessaging(): boolean;
  prepare(userId: string): string;
  clearForOtherAccount(userId: string | null): void;
  clear(): void;
};

const previews =
  Platform.OS === "android"
    ? requireOptionalNativeModule<PreviewModule>("AntidoteNotificationPreviews")
    : null;

export type PushNotificationOptions = {
  voice_replies: boolean;
  chat_messages: boolean;
  new_matches?: boolean;
};

export type NotificationDeviceStatus = {
  supported: boolean;
  granted: boolean;
  canAskAgain: boolean;
};

const PRIMER_CHOICE_KEY = "antidote:primer:notifications";
const PRIMER_PENDING_KEY = "antidote:primer:notifications:pending";
const choiceKey = (userId: string) => `antidote:voice-alerts:${userId}`;
let registrationGeneration = 0;
let refresh: { userId: string; promise: Promise<void> } | undefined;
let activeThreadMatchId: string | null = null;

export function setActiveThreadMatchId(matchId: string | null) {
  activeThreadMatchId = matchId;
}

if (typeof Notifications.setNotificationHandler === "function") {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const matchId = notification.request.content.data?.match_id;
      const inSameThread = typeof matchId === "string" && activeThreadMatchId === matchId;
      return {
        shouldShowBanner: !inSameThread,
        shouldShowList: !inSameThread,
        shouldPlaySound: !inSameThread,
        shouldSetBadge: true,
        priority: Notifications.AndroidNotificationPriority?.HIGH,
      };
    },
  });
}

function hasPushSupport() {
  if (Platform.OS === "ios") return true;
  return previews?.hasFirebaseMessaging() ?? false;
}

export async function getNotificationDeviceStatus(): Promise<NotificationDeviceStatus> {
  if (!hasPushSupport()) {
    return { supported: false, granted: false, canAskAgain: false };
  }
  const permission = await Notifications.getPermissionsAsync().catch(() => null);
  return {
    supported: true,
    granted: Boolean(permission?.granted),
    canAskAgain: Boolean(permission?.canAskAgain ?? true),
  };
}

function currentLocale() {
  const mode = normalizeLocaleMode(kv.get("reson:locale")) ?? "system";
  return resolveLocale(mode, detectSystemLocale("en"), "en");
}

async function setupNotificationChannels() {
  if (Platform.OS !== "android") return;
  const locale = currentLocale();
  const voiceName = pickLocaleText(locale, "Hlasové odpovede", "Hlasové odpovědi", "Voice replies");
  const msgName = pickLocaleText(locale, "Správy", "Zprávy", "Messages");
  const matchName = pickLocaleText(locale, "Nové spojenia", "Nová spojení", "New matches");
  const importance = Notifications.AndroidImportance.HIGH ?? Notifications.AndroidImportance.DEFAULT;
  await Promise.all([
    Notifications.setNotificationChannelAsync("voice-replies-private", {
      name: voiceName,
      importance,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    }),
    Notifications.setNotificationChannelAsync("chat-messages-private", {
      name: msgName,
      importance,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    }),
    Notifications.setNotificationChannelAsync("new-matches-private", {
      name: matchName,
      importance,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    }),
    Notifications.setNotificationChannelAsync("voice-replies", {
      name: voiceName,
      importance,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    }),
    Notifications.setNotificationChannelAsync("chat-messages", {
      name: msgName,
      importance,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    }),
    Notifications.setNotificationChannelAsync("new-matches", {
      name: matchName,
      importance,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    }),
  ]);
}

async function requestPushPermission() {
  if (!hasPushSupport()) return false;
  await setupNotificationChannels();
  const existing = await Notifications.getPermissionsAsync();
  if (existing.granted || !existing.canAskAgain) return existing.granted;
  return (await Notifications.requestPermissionsAsync()).granted;
}

async function obtainPushToken(): Promise<string> {
  if (Platform.OS === "ios") {
    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
    const { data: token } = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined,
    );
    if (typeof token !== "string" || !token) {
      const locale = currentLocale();
      throw new Error(
        pickLocaleText(
          locale,
          "iOS zariadenie sa nepodarilo zaregistrovať.",
          "iOS zařízení se nepodařilo zaregistrovat.",
          "Could not register iOS device.",
        ),
      );
    }
    return token;
  }
  const { data: token } = await Notifications.getDevicePushTokenAsync();
  if (typeof token !== "string" || !token) {
    const locale = currentLocale();
    throw new Error(
      pickLocaleText(
        locale,
        "Zariadenie sa nepodarilo zaregistrovať.",
        "Zařízení se nepodařilo zaregistrovat.",
        "Could not register device.",
      ),
    );
  }
  return token;
}

async function registerDevice(userId: string, options?: PushNotificationOptions) {
  const locale = currentLocale();
  if (!hasPushSupport()) {
    throw new Error(
      pickLocaleText(
        locale,
        "Upozornenia sú nedostupné.",
        "Oznámení jsou nedostupná.",
        "Notifications are unavailable.",
      ),
    );
  }
  if (Platform.OS === "android" && !previews) {
    throw new Error(
      pickLocaleText(
        locale,
        "Android upozornenia sú nedostupné.",
        "Android oznámení jsou nedostupná.",
        "Android notifications are unavailable.",
      ),
    );
  }
  const generation = registrationGeneration;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (session?.user.id !== userId) {
    throw new Error(
      pickLocaleText(locale, "Účet sa zmenil.", "Účet se změnil.", "Account changed."),
    );
  }

  const token = await obtainPushToken();
  const {
    data: { session: active },
  } = await supabase.auth.getSession();
  if (active?.access_token !== session.access_token || generation !== registrationGeneration) {
    throw new Error(
      pickLocaleText(locale, "Účet sa zmenil.", "Účet se změnil.", "Account changed."),
    );
  }

  const platform = Platform.OS === "ios" ? "ios" : "android";
  const audience = platform === "ios" ? userId : previews!.prepare(userId);
  const preferred = await supabase.rpc("register_push_device", {
    p_token: token,
    p_platform: platform,
    p_voice_replies: options?.voice_replies ?? null,
    p_chat_messages: options?.chat_messages ?? null,
    p_new_matches: options?.new_matches ?? null,
    p_preview_audience: audience,
  });
  if (!preferred.error) return;
  if (
    platform === "ios" ||
    (preferred.error.code !== "PGRST202" && preferred.error.code !== "42883")
  ) {
    throw preferred.error;
  }
  const { error } = await supabase.rpc("register_android_preview_device", {
    p_token: token,
    p_voice_replies: options?.voice_replies ?? null,
    p_chat_messages: options?.chat_messages ?? null,
    p_preview_audience: audience,
  });
  if (error) throw error;
}

export async function readPushNotificationOptions(): Promise<PushNotificationOptions | null> {
  if (Platform.OS === "ios") {
    const { data, error } = await supabase.rpc("notification_options");
    if (error) throw error;
    return data as PushNotificationOptions | null;
  }
  const preferred = await supabase.rpc("notification_options");
  if (!preferred.error) return preferred.data as PushNotificationOptions | null;
  if (preferred.error.code !== "PGRST202" && preferred.error.code !== "42883") {
    throw preferred.error;
  }
  const { data, error } = await supabase.rpc("android_notification_options");
  if (error) throw error;
  return data as PushNotificationOptions | null;
}

export async function updatePushNotificationOptions(
  userId: string,
  options: PushNotificationOptions,
): Promise<void> {
  const result = await supabase.rpc("set_notification_options", {
    p_voice_replies: options.voice_replies,
    p_chat_messages: options.chat_messages,
    p_new_matches: options.new_matches ?? true,
  });
  if (!result.error) return;
  if (result.error.code === "42501") {
    if (!(await requestPushPermission())) {
      const locale = currentLocale();
      throw new Error(
        pickLocaleText(
          locale,
          "Upozornenia nie sú v zariadení povolené.",
          "Oznámení nejsou v zařízení povolena.",
          "Notifications are not enabled on this device.",
        ),
      );
    }
    await registerDevice(userId, options);
    kv.set(PRIMER_CHOICE_KEY, "granted");
    kv.set(choiceKey(userId), "enabled");
    kv.remove(PRIMER_PENDING_KEY);
    return;
  }
  if (
    Platform.OS === "android" &&
    (result.error.code === "PGRST202" || result.error.code === "42883")
  ) {
    const legacy = await supabase.rpc("set_android_notification_options", {
      p_voice_replies: options.voice_replies,
      p_chat_messages: options.chat_messages,
      p_show_sender: true,
    });
    if (legacy.error) throw legacy.error;
    return;
  }
  throw result.error;
}

export async function shouldShowNotificationPrimer() {
  if (!hasPushSupport() || kv.get(PRIMER_CHOICE_KEY)) return false;
  const permission = await Notifications.getPermissionsAsync().catch(() => null);
  return Boolean(permission && !permission.granted && permission.canAskAgain);
}

export async function acceptNotificationPrimer(userId?: string | null) {
  kv.set(PRIMER_CHOICE_KEY, "granted");
  if (!(await requestPushPermission())) return false;
  kv.set(PRIMER_PENDING_KEY, "1");
  if (userId) {
    if (kv.get(choiceKey(userId)) === "dismissed") {
      kv.remove(choiceKey(userId));
    }
    if (refresh?.userId === userId) {
      await refresh.promise.catch(() => {});
    }
    await refreshNotificationRegistration(userId);
  }
  return true;
}

export function dismissNotificationPrimer() {
  kv.set(PRIMER_CHOICE_KEY, "dismissed");
}

export function refreshNotificationRegistration(userId: string) {
  if (!hasPushSupport()) return;
  if (refresh?.userId === userId) return refresh.promise;
  const promise = (async () => {
    const pending = kv.get(PRIMER_PENDING_KEY) === "1";
    const choice = kv.get(choiceKey(userId));
    if (choice === "dismissed" || !(await Notifications.getPermissionsAsync()).granted) return;
    await setupNotificationChannels();
    if (pending || !choice) {
      const current = await readPushNotificationOptions();
      const options = current ?? { voice_replies: true, chat_messages: true, new_matches: true };
      if (options.voice_replies || options.chat_messages || options.new_matches) {
        await registerDevice(userId, current ? undefined : options);
        kv.set(choiceKey(userId), "enabled");
      } else {
        kv.set(choiceKey(userId), "dismissed");
      }
    } else if (choice === "enabled") {
      await registerDevice(userId);
    }
    if (pending) kv.remove(PRIMER_PENDING_KEY);
  })().finally(() => {
    if (refresh?.promise === promise) refresh = undefined;
  });
  refresh = { userId, promise };
  return promise;
}

export async function presentLocalPushNotification({
  title,
  body,
  matchId,
  channelId,
}: {
  title: string;
  body: string;
  matchId?: string;
  channelId: "chat-messages-private" | "voice-replies-private" | "new-matches-private";
}) {
  if (!hasPushSupport() || typeof Notifications.scheduleNotificationAsync !== "function") return;
  const permission = await Notifications.getPermissionsAsync().catch(() => null);
  if (!permission?.granted) return;
  await setupNotificationChannels();
  await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: "default",
      data: matchId ? { match_id: matchId } : {},
    },
    trigger: Platform.OS === "android" ? { channelId } : null,
  });
}

export function clearNotificationsForOtherAccount(userId: string | null) {
  registrationGeneration++;
  previews?.clearForOtherAccount(userId);
}

export function clearDeliveredNotifications() {
  registrationGeneration++;
  previews?.clear();
}
