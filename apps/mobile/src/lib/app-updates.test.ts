import { describe, expect, it } from "vitest";
import {
  AUTO_CHECK_COOLDOWN_MS,
  canCheckForOtaUpdates,
  didJustApplyOtaUpdate,
  formatInstalledUpdateDetail,
  resolveUpdateNoticeKind,
  shouldRunAutoUpdateCheck,
} from "./app-updates-logic";

describe("app-updates-logic", () => {
  it("only checks EAS updates when the release build has a channel", () => {
    const release = { isDev: false, platform: "android", updatesEnabled: true };
    expect(canCheckForOtaUpdates({ ...release, channel: null })).toBe(false);
    expect(canCheckForOtaUpdates({ ...release, channel: "preview" })).toBe(true);
    expect(canCheckForOtaUpdates({ ...release, channel: "preview", isDev: true })).toBe(false);
    expect(canCheckForOtaUpdates({ ...release, channel: "preview", updatesEnabled: false })).toBe(
      false,
    );
  });

  it("throttles automatic OTA update checks to the cooldown window", () => {
    expect(shouldRunAutoUpdateCheck(1_000, null)).toBe(true);
    expect(shouldRunAutoUpdateCheck(1_000 + AUTO_CHECK_COOLDOWN_MS - 1, 1_000)).toBe(false);
    expect(shouldRunAutoUpdateCheck(1_000 + AUTO_CHECK_COOLDOWN_MS, 1_000)).toBe(true);
  });

  it("detects when an OTA update replaced a previously seen updateId", () => {
    expect(
      didJustApplyOtaUpdate({
        isEmbeddedLaunch: false,
        updateId: "update-2",
        previouslySeenUpdateId: "update-1",
      }),
    ).toBe(true);

    expect(
      didJustApplyOtaUpdate({
        isEmbeddedLaunch: true,
        updateId: "update-2",
        previouslySeenUpdateId: "update-1",
      }),
    ).toBe(false);

    expect(
      didJustApplyOtaUpdate({
        isEmbeddedLaunch: false,
        updateId: "update-1",
        previouslySeenUpdateId: "update-1",
      }),
    ).toBe(false);
  });

  it("resolves update notice visibility and dismissal state", () => {
    expect(
      resolveUpdateNoticeKind({
        isUpdatePending: true,
        pendingUpdateId: "update-2",
        dismissedUpdateId: null,
        installedJustNow: false,
      }),
    ).toBe("available");

    expect(
      resolveUpdateNoticeKind({
        isUpdatePending: true,
        pendingUpdateId: "update-2",
        dismissedUpdateId: "update-2",
        installedJustNow: false,
      }),
    ).toBeNull();

    expect(
      resolveUpdateNoticeKind({
        isUpdatePending: false,
        pendingUpdateId: null,
        dismissedUpdateId: null,
        installedJustNow: true,
      }),
    ).toBe("installed");
  });

  it("formats version detail with channel and short OTA id when running OTA", () => {
    expect(
      formatInstalledUpdateDetail({
        version: "1.0.0",
        channel: "preview",
        updateId: "12345678-aaaa-bbbb-cccc-ddddeeeeffff",
        isEmbeddedLaunch: false,
      }),
    ).toBe("1.0.0 • preview • OTA 12345678");

    expect(
      formatInstalledUpdateDetail({
        version: "1.0.0",
        channel: null,
        updateId: "12345678-aaaa",
        isEmbeddedLaunch: true,
      }),
    ).toBe("1.0.0");
  });
});
