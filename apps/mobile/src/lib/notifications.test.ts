import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearDeliveredNotifications,
  DEFAULT_ALERT_OPTIONS,
  saveNotificationOptions,
} from "./notifications";

const mocks = vi.hoisted(() => ({
  prepare: vi.fn(),
  clear: vi.fn(),
  getDevicePushTokenAsync: vi.fn(),
  getSession: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("expo", () => ({
  requireOptionalNativeModule: () => ({
    hasFirebaseMessaging: () => true,
    prepare: mocks.prepare,
    clear: mocks.clear,
  }),
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("expo-notifications", () => ({
  getPermissionsAsync: async () => ({ granted: true }),
  getDevicePushTokenAsync: mocks.getDevicePushTokenAsync,
  setNotificationChannelAsync: vi.fn(),
  AndroidImportance: { DEFAULT: 3 },
  AndroidNotificationVisibility: { PRIVATE: 0 },
}));
vi.mock("./storage", () => ({ kv: { set: vi.fn() } }));
vi.mock("./supabase", () => ({
  supabase: { auth: { getSession: mocks.getSession }, rpc: mocks.rpc },
}));

describe("private Android push registration", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getSession.mockResolvedValue({
      data: { session: { user: { id: "my-account" }, access_token: "active-session" } },
    });
    mocks.getDevicePushTokenAsync.mockResolvedValue({ data: "fcm-token" });
    mocks.prepare.mockReturnValue("local-audience");
    mocks.rpc.mockResolvedValue({ error: null });
  });

  it("binds the FCM token to the audience returned by the native module", async () => {
    const options = { chat_messages: true, voice_replies: false };
    await expect(
      saveNotificationOptions("my-account", options, DEFAULT_ALERT_OPTIONS),
    ).resolves.toBe(true);
    expect(mocks.prepare).toHaveBeenCalledExactlyOnceWith("my-account");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("register_android_preview_device", {
      p_token: "fcm-token",
      p_chat_messages: true,
      p_voice_replies: false,
      p_preview_audience: "local-audience",
    });
  });

  it("does not restore the preview audience if sign-out interrupts token registration", async () => {
    mocks.getDevicePushTokenAsync.mockImplementationOnce(async () => {
      clearDeliveredNotifications();
      return { data: "late-fcm-token" };
    });
    const options = { chat_messages: true, voice_replies: false };
    await expect(
      saveNotificationOptions("my-account", options, DEFAULT_ALERT_OPTIONS),
    ).rejects.toThrow("Účet sa zmenil");
    expect(mocks.clear).toHaveBeenCalledOnce();
    expect(mocks.prepare).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
