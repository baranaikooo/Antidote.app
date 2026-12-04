import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AppUpdatesProvider, useAppUpdates } from "./app-updates";

const mocks = vi.hoisted(() => ({
  fetchAndroidRelease: vi.fn(),
  checkForUpdateAsync: vi.fn(),
}));

vi.mock("expo-constants", () => ({ default: { expoConfig: { version: "1.0.0" } } }));
vi.mock("expo-application", () => ({
  nativeApplicationVersion: "1.0.95",
  nativeBuildVersion: "95",
}));
vi.mock("expo-linking", () => ({ openURL: vi.fn() }));
vi.mock("expo-updates", () => ({
  isEnabled: true,
  channel: null,
  useUpdates: () => ({
    currentlyRunning: { isEmbeddedLaunch: true },
    isChecking: true,
    isDownloading: false,
    isUpdatePending: false,
  }),
  checkForUpdateAsync: mocks.checkForUpdateAsync,
}));
vi.mock("react-native", () => ({
  Platform: { OS: "android" },
  AppState: { addEventListener: () => ({ remove: vi.fn() }) },
}));
vi.mock("./storage", () => ({ kv: { get: vi.fn(), set: vi.fn() } }));
vi.mock("./android-release", () => ({
  fetchAndroidRelease: mocks.fetchAndroidRelease,
  androidReleaseDownloadUrl: vi.fn(),
}));

function Settings() {
  const { busy, checkNow, statusMessage } = useAppUpdates();
  return (
    <>
      <button disabled={busy} onClick={() => void checkNow()}>
        Check
      </button>
      <p>{statusMessage}</p>
    </>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("offers an available APK without checking an unconfigured OTA channel", async () => {
  vi.stubGlobal("__DEV__", false);
  mocks.fetchAndroidRelease.mockResolvedValue({ code: 96, name: "1.0.96" });
  render(
    <AppUpdatesProvider>
      <Settings />
    </AppUpdatesProvider>,
  );
  await waitFor(() => expect(mocks.fetchAndroidRelease).toHaveBeenCalled());
  fireEvent.click(screen.getByRole("button", { name: "Check" }));
  expect(await screen.findByText("K dispozícii je verzia 1.0.96.")).toBeTruthy();
  expect(mocks.checkForUpdateAsync).not.toHaveBeenCalled();
});

it("checks the APK even when an unconfigured OTA check is running", async () => {
  vi.stubGlobal("__DEV__", false);
  mocks.fetchAndroidRelease.mockResolvedValue(null);
  render(
    <AppUpdatesProvider>
      <Settings />
    </AppUpdatesProvider>,
  );
  await waitFor(() => expect(mocks.fetchAndroidRelease).toHaveBeenCalled());
  fireEvent.click(screen.getByRole("button", { name: "Check" }));
  expect(await screen.findByText("Máš najnovšiu verziu aplikácie.")).toBeTruthy();
  expect(mocks.fetchAndroidRelease).toHaveBeenCalledTimes(2);
  expect(mocks.checkForUpdateAsync).not.toHaveBeenCalled();
});

it("reports APK check failures instead of claiming the app is up to date", async () => {
  vi.stubGlobal("__DEV__", false);
  mocks.fetchAndroidRelease.mockRejectedValue(new Error("offline"));
  render(
    <AppUpdatesProvider>
      <Settings />
    </AppUpdatesProvider>,
  );
  await waitFor(() => expect(mocks.fetchAndroidRelease).toHaveBeenCalled());
  fireEvent.click(screen.getByRole("button", { name: "Check" }));
  expect(
    await screen.findByText("Aktualizácie sa nepodarilo skontrolovať. Skús to znova."),
  ).toBeTruthy();
});
