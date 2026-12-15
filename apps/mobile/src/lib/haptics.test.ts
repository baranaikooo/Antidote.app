import { beforeEach, expect, it, vi } from "vitest";
import { triggerHapticForProfile as trigger, type HapticKind } from "./haptics";

const mocks = vi.hoisted(() => ({
  platform: { OS: "android", Version: 35 },
  android: vi.fn().mockResolvedValue(undefined),
  impact: vi.fn().mockResolvedValue(undefined),
  notify: vi.fn().mockResolvedValue(undefined),
  select: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("react-native", () => ({ Platform: mocks.platform }));
vi.mock("./auth-context", () => ({ useAuth: vi.fn() }));
vi.mock("expo-haptics", () => ({
  AndroidHaptics: {
    Clock_Tick: "clock",
    Keyboard_Tap: "key",
    Context_Click: "click",
    Long_Press: "long",
    Confirm: "yes",
    Reject: "no",
  },
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
  NotificationFeedbackType: { Success: "success", Warning: "warning", Error: "error" },
  performAndroidHapticsAsync: mocks.android,
  impactAsync: mocks.impact,
  notificationAsync: mocks.notify,
  selectionAsync: mocks.select,
}));

const kinds: HapticKind[] = ["tick", "tap", "medium", "heavy", "success", "warning", "error"];
beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(mocks.platform, { OS: "android", Version: 35 });
});

it("keeps all effects silent in STEALTH", () => {
  for (const kind of kinds) trigger(kind, "STEALTH");
  for (const fn of [mocks.android, mocks.select, mocks.impact, mocks.notify])
    expect(fn).not.toHaveBeenCalled();
});
it("uses native Android touch feedback once per action", () => {
  for (const kind of kinds) trigger(kind);
  expect(mocks.android.mock.calls.flat()).toEqual([
    "clock",
    "key",
    "click",
    "long",
    "yes",
    "no",
    "no",
  ]);
  expect(mocks.impact).not.toHaveBeenCalled();
});
it("uses supported effects before Android 11", () => {
  mocks.platform.Version = 29;
  trigger("success");
  trigger("error");
  expect(mocks.android.mock.calls.flat()).toEqual(["click", "long"]);
});
it("keeps steps lighter than actions in the strong profile", () => {
  for (const kind of ["tick", "tap", "medium"] as const) trigger(kind, "MECHANICAL");
  expect(mocks.android.mock.calls.flat()).toEqual(["key", "click", "long"]);
});
it("keeps iOS selection distinct from stronger taps and notifications", () => {
  mocks.platform.OS = "ios";
  trigger("tick");
  trigger("tap");
  trigger("tick", "MECHANICAL");
  trigger("tap", "MECHANICAL");
  trigger("success");
  expect(mocks.select).toHaveBeenCalledOnce();
  expect(mocks.impact.mock.calls.flat()).toEqual(["light", "light", "medium"]);
  expect(mocks.notify).toHaveBeenCalledWith("success");
});
