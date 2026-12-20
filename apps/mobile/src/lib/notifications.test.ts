import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  acceptNotificationPrimer,
  clearDeliveredNotifications,
  dismissNotificationPrimer,
  presentLocalPushNotification,
  refreshNotificationRegistration,
  shouldShowNotificationPrimer,
  updatePushNotificationOptions,
} from "./notifications";

const mocks = vi.hoisted(() => ({
  prepare: vi.fn(),
  clear: vi.fn(),
  getDevicePushTokenAsync: vi.fn(),
  getSession: vi.fn(),
  rpc: vi.fn(),
  preferences: new Map<string, string>(),
  getPermissionsAsync: vi.fn(),
  scheduleNotificationAsync: vi.fn(),
}));

vi.mock("expo", () => ({
  requireOptionalNativeModule: () => ({
    hasFirebaseMessaging: () => true,
    prepare: mocks.prepare,
    clear: mocks.clear,
  }),
}));
vi.mock("expo-constants", () => ({
  default: { expoConfig: { extra: { eas: { projectId: "test-eas-id" } } } },
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("expo-notifications", () => ({
  getPermissionsAsync: mocks.getPermissionsAsync,
  getDevicePushTokenAsync: mocks.getDevicePushTokenAsync,
  setNotificationChannelAsync: vi.fn(),
  setNotificationHandler: vi.fn(),
  scheduleNotificationAsync: mocks.scheduleNotificationAsync,
  AndroidImportance: { DEFAULT: 3, HIGH: 4 },
  AndroidNotificationPriority: { HIGH: "high" },
  AndroidNotificationVisibility: { PRIVATE: 0, PUBLIC: 1 },
}));
vi.mock("./storage", () => ({
  kv: {
    get: (key: string) => mocks.preferences.get(key),
    set: (key: string, value: string) => mocks.preferences.set(key, value),
    remove: (key: string) => mocks.preferences.delete(key),
  },
}));
vi.mock("./supabase", () => ({
  supabase: { auth: { getSession: mocks.getSession }, rpc: mocks.rpc },
}));

describe("private Android push registration", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.preferences.clear();
    mocks.getPermissionsAsync.mockResolvedValue({ granted: true });
    mocks.getSession.mockResolvedValue({
      data: { session: { user: { id: "my-account" }, access_token: "active-session" } },
    });
    mocks.getDevicePushTokenAsync.mockResolvedValue({ data: "fcm-token" });
    mocks.prepare.mockReturnValue("local-audience");
    mocks.rpc.mockImplementation(async (name: string) => {
      if (name === "notification_options") {
        return { error: { code: "PGRST202" } };
      }
      return { data: null, error: null };
    });
  });

  it("binds the FCM token to the native audience when accepting the first-launch prompt", async () => {
    await expect(acceptNotificationPrimer("my-account")).resolves.toBe(true);
    expect(mocks.prepare).toHaveBeenCalledExactlyOnceWith("my-account");
    expect(mocks.rpc).toHaveBeenNthCalledWith(3, "register_push_device", {
      p_token: "fcm-token",
      p_platform: "android",
      p_chat_messages: true,
      p_voice_replies: true,
      p_new_matches: true,
      p_preview_audience: "local-audience",
    });
  });

  it("re-enables device registration after previous dismissal", async () => {
    mocks.preferences.set("antidote:voice-alerts:my-account", "dismissed");
    await expect(acceptNotificationPrimer("my-account")).resolves.toBe(true);
    expect(mocks.rpc).toHaveBeenCalledWith("register_push_device", {
      p_token: "fcm-token",
      p_platform: "android",
      p_chat_messages: true,
      p_voice_replies: true,
      p_new_matches: true,
      p_preview_audience: "local-audience",
    });
  });

  it("does not restore the preview audience if sign-out interrupts token registration", async () => {
    mocks.getDevicePushTokenAsync.mockImplementationOnce(async () => {
      clearDeliveredNotifications();
      return { data: "late-fcm-token" };
    });
    await expect(acceptNotificationPrimer("my-account")).rejects.toThrow(
      /Účet sa zmenil|Account changed/,
    );
    expect(mocks.clear).toHaveBeenCalledOnce();
    expect(mocks.prepare).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledWith("android_notification_options");
  });

  it("keeps the first-launch prompt dismissed even if Android still allows permission requests", async () => {
    mocks.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true });
    await expect(shouldShowNotificationPrimer()).resolves.toBe(true);
    dismissNotificationPrimer();
    await expect(shouldShowNotificationPrimer()).resolves.toBe(false);
  });

  it("updates granular push notification preferences via set_notification_options", async () => {
    await updatePushNotificationOptions("my-account", {
      voice_replies: true,
      chat_messages: false,
      new_matches: true,
    });
    expect(mocks.rpc).toHaveBeenCalledWith("set_notification_options", {
      p_voice_replies: true,
      p_chat_messages: false,
      p_new_matches: true,
    });
  });

  it("registers the device with chosen preferences when set_notification_options reports unregistered (42501)", async () => {
    mocks.rpc.mockImplementationOnce(async () => ({ error: { code: "42501" } }));
    await updatePushNotificationOptions("my-account", {
      voice_replies: true,
      chat_messages: false,
      new_matches: false,
    });
    expect(mocks.rpc).toHaveBeenLastCalledWith("register_push_device", {
      p_token: "fcm-token",
      p_platform: "android",
      p_voice_replies: true,
      p_chat_messages: false,
      p_new_matches: false,
      p_preview_audience: "local-audience",
    });
  });

  it("auto-registers when OS permission is already granted without a prior local flag", async () => {
    await refreshNotificationRegistration("my-account");
    expect(mocks.rpc).toHaveBeenCalledWith("register_push_device", {
      p_token: "fcm-token",
      p_platform: "android",
      p_chat_messages: true,
      p_voice_replies: true,
      p_new_matches: true,
      p_preview_audience: "local-audience",
    });
  });

  it("schedules an OS heads-up push notification when permissions are granted", async () => {
    await presentLocalPushNotification({
      title: "Antidote",
      body: "Prišla nová správa",
      matchId: "match-1",
      channelId: "chat-messages-private",
    });
    expect(mocks.scheduleNotificationAsync).toHaveBeenCalledWith({
      content: {
        title: "Antidote",
        body: "Prišla nová správa",
        sound: "default",
        data: { match_id: "match-1" },
      },
      trigger: { channelId: "chat-messages-private" },
    });
  });
});
