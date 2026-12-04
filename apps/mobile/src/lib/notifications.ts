import { requireOptionalNativeModule } from "expo";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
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

export type NativeAlertOptions = {
  voice_replies: boolean;
  chat_messages: boolean;
};

export const DEFAULT_ALERT_OPTIONS: NativeAlertOptions = {
  voice_replies: false,
  chat_messages: false,
};

const PRIMER_CHOICE_KEY = "antidote:primer:notifications";
const PRIMER_PENDING_KEY = "antidote:primer:notifications:pending";
const choiceKey = (userId: string) => `antidote:voice-alerts:${userId}`;
let registrationGeneration = 0;
let refresh: { userId: string; promise: Promise<void> } | undefined;

export function hasAndroidPush() {
  return previews?.hasFirebaseMessaging() ?? false;
}

async function setupNotificationChannels() {
  await Promise.all([
    Notifications.setNotificationChannelAsync("voice-replies-private", {
      name: "Hlasové odpovede",
      importance: Notifications.AndroidImportance.DEFAULT,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    }),
    Notifications.setNotificationChannelAsync("chat-messages-private", {
      name: "Správy",
      importance: Notifications.AndroidImportance.DEFAULT,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    }),
  ]);
}

async function requestPushPermission() {
  if (!hasAndroidPush()) return false;
  await setupNotificationChannels();
  const existing = await Notifications.getPermissionsAsync();
  if (existing.granted || !existing.canAskAgain) return existing.granted;
  return (await Notifications.requestPermissionsAsync()).granted;
}

async function registerDevice(userId: string, options?: NativeAlertOptions) {
  if (!previews) throw new Error("Android upozornenia sú nedostupné.");
  const generation = registrationGeneration;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (session?.user.id !== userId) throw new Error("Účet sa zmenil.");

  const { data: token } = await Notifications.getDevicePushTokenAsync();
  if (typeof token !== "string" || !token)
    throw new Error("Zariadenie sa nepodarilo zaregistrovať.");
  const {
    data: { session: active },
  } = await supabase.auth.getSession();
  if (active?.access_token !== session.access_token || generation !== registrationGeneration) {
    throw new Error("Účet sa zmenil.");
  }

  const { error } = await supabase.rpc("register_android_preview_device", {
    p_token: token,
    p_voice_replies: options?.voice_replies ?? null,
    p_chat_messages: options?.chat_messages ?? null,
    p_preview_audience: previews.prepare(userId),
  });
  if (error) throw error;
}

export async function readNotificationOptions(): Promise<NativeAlertOptions | null> {
  const { data, error } = await supabase.rpc("android_notification_options");
  if (error) throw error;
  return data as NativeAlertOptions | null;
}

export async function saveNotificationOptions(
  userId: string,
  options: NativeAlertOptions,
  previous: NativeAlertOptions,
) {
  if (!hasAndroidPush()) return false;
  await refresh?.promise.catch(() => {});
  const enabling =
    (options.voice_replies && !previous.voice_replies) ||
    (options.chat_messages && !previous.chat_messages);
  const enabled = options.voice_replies || options.chat_messages;
  if (enabling) {
    if (!(await requestPushPermission())) return false;
    await registerDevice(userId, options);
  } else {
    const { error } = await supabase.rpc("set_android_notification_options", {
      p_voice_replies: options.voice_replies,
      p_chat_messages: options.chat_messages,
      p_show_sender: false,
    });
    if (error) throw error;
  }
  if (!enabled) clearDeliveredNotifications();
  kv.set(choiceKey(userId), enabled ? "enabled" : "dismissed");
  return true;
}

export async function shouldShowNotificationPrimer() {
  if (!hasAndroidPush() || kv.get(PRIMER_CHOICE_KEY)) return false;
  const permission = await Notifications.getPermissionsAsync().catch(() => null);
  return Boolean(permission && !permission.granted && permission.canAskAgain);
}

export async function acceptNotificationPrimer(userId?: string | null) {
  kv.set(PRIMER_CHOICE_KEY, "granted");
  if (!(await requestPushPermission())) return false;
  kv.set(PRIMER_PENDING_KEY, "1");
  if (userId) await refreshNotificationRegistration(userId);
  return true;
}

export function dismissNotificationPrimer() {
  kv.set(PRIMER_CHOICE_KEY, "dismissed");
}

export function refreshNotificationRegistration(userId: string) {
  if (!hasAndroidPush()) return;
  if (refresh?.userId === userId) return refresh.promise;
  const promise = (async () => {
    const pending = kv.get(PRIMER_PENDING_KEY) === "1";
    const choice = kv.get(choiceKey(userId));
    if ((!pending && choice !== "enabled") || !(await Notifications.getPermissionsAsync()).granted)
      return;
    if (pending && !choice) {
      const current = await readNotificationOptions();
      const options = current ?? { voice_replies: true, chat_messages: true };
      if (options.voice_replies || options.chat_messages) {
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

export function clearNotificationsForOtherAccount(userId: string | null) {
  registrationGeneration++;
  previews?.clearForOtherAccount(userId);
}

export function clearDeliveredNotifications() {
  registrationGeneration++;
  previews?.clear();
}
