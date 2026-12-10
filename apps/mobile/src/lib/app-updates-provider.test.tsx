import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AppUpdatesProvider, useAppUpdates } from "./app-updates";
import { AUTO_CHECK_COOLDOWN_MS } from "./app-updates-logic";

const mocks = vi.hoisted(() => ({
  fetchAndroidRelease: vi.fn(),
  checkForUpdateAsync: vi.fn(),
  fetchUpdateAsync: vi.fn(),
  reloadAsync: vi.fn(),
  channel: null as string | null,
  active: "active",
  onAppStateChange: undefined as ((state: string) => void) | undefined,
  isChecking: true,
  isDownloading: false,
  availableId: undefined as string | undefined,
  downloadedId: undefined as string | undefined,
}));

vi.mock("expo-constants", () => ({ default: { expoConfig: { version: "1.0.0" } } }));
vi.mock("expo-application", () => ({
  nativeApplicationVersion: "1.0.95",
  nativeBuildVersion: "95",
}));
vi.mock("expo-linking", () => ({ openURL: vi.fn() }));
vi.mock("expo-updates", () => ({
  isEnabled: true,
  get channel() {
    return mocks.channel;
  },
  useUpdates: () => ({
    currentlyRunning: { isEmbeddedLaunch: true },
    isChecking: mocks.isChecking,
    isDownloading: mocks.isDownloading,
    isUpdateAvailable: Boolean(mocks.availableId),
    availableUpdate: { updateId: mocks.availableId },
    isUpdatePending: Boolean(mocks.downloadedId),
    downloadedUpdate: { updateId: mocks.downloadedId },
  }),
  checkForUpdateAsync: mocks.checkForUpdateAsync,
  fetchUpdateAsync: mocks.fetchUpdateAsync,
  reloadAsync: mocks.reloadAsync,
}));
vi.mock("react-native", () => ({
  Platform: { OS: "android" },
  AppState: {
    get currentState() {
      return mocks.active;
    },
    addEventListener: (_event: string, listener: (state: string) => void) => {
      mocks.onAppStateChange = listener;
      return { remove: vi.fn() };
    },
  },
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  mocks.channel = null;
  mocks.active = "active";
  mocks.isChecking = true;
  mocks.isDownloading = false;
  mocks.availableId = undefined;
  mocks.downloadedId = undefined;
  mocks.onAppStateChange = undefined;
});

function NoticeState() {
  const { noticeKind, readyToReload, showAndroidNotice, dismissNotice, applyUpdate } =
    useAppUpdates();
  return (
    <>
      <p>{noticeKind ?? "hidden"}</p>
      <p>{showAndroidNotice ? "APK notice" : "No APK notice"}</p>
      <button onClick={dismissNotice}>Dismiss</button>
      <button disabled={!readyToReload} onClick={() => void applyUpdate()}>
        Reload
      </button>
    </>
  );
}

it("announces OTA only once it can reload and remembers dismissal for the same update", async () => {
  vi.stubGlobal("__DEV__", false);
  mocks.channel = "production";
  mocks.fetchAndroidRelease.mockResolvedValue({ code: 96, name: "1.0.96" });
  const renderNotice = () => (
    <AppUpdatesProvider>
      <NoticeState />
    </AppUpdatesProvider>
  );
  const { rerender } = render(renderNotice());
  expect(await screen.findByText("APK notice")).toBeTruthy();

  mocks.availableId = "ota-1";
  mocks.isDownloading = true;
  rerender(renderNotice());
  expect(screen.queryByText("available")).toBeNull();
  expect(screen.getByText("APK notice")).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Reload" }).disabled).toBe(true);

  mocks.downloadedId = "ota-1";
  mocks.isDownloading = false;
  rerender(renderNotice());
  expect(screen.getByText("available")).toBeTruthy();
  expect(screen.queryByText("APK notice")).toBeNull();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Reload" }).disabled).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Reload" }));
  expect(mocks.reloadAsync).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(screen.queryByText("available")).toBeNull();
  expect(screen.getByText("APK notice")).toBeTruthy();

  mocks.availableId = undefined;
  rerender(renderNotice());
  expect(screen.queryByText("available")).toBeNull();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Reload" }).disabled).toBe(false);

  mocks.availableId = "ota-2";
  rerender(renderNotice());
  expect(screen.queryByText("available")).toBeNull();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Reload" }).disabled).toBe(true);

  mocks.downloadedId = "ota-2";
  rerender(renderNotice());
  expect(screen.getByText("available")).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Reload" }).disabled).toBe(false);
});

it("checks for OTA while open and resumes checking on return from background", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("__DEV__", false);
  mocks.channel = "production";
  mocks.isChecking = false;
  mocks.checkForUpdateAsync.mockResolvedValue({ isAvailable: false });
  mocks.fetchAndroidRelease.mockResolvedValue(null);
  await act(async () => {
    render(
      <AppUpdatesProvider>
        <NoticeState />
      </AppUpdatesProvider>,
    );
  });
  expect(mocks.checkForUpdateAsync).toHaveBeenCalledTimes(1);

  await act(async () => vi.advanceTimersByTimeAsync(AUTO_CHECK_COOLDOWN_MS));
  expect(mocks.checkForUpdateAsync).toHaveBeenCalledTimes(2);
  mocks.active = "background";
  await act(async () => vi.advanceTimersByTimeAsync(AUTO_CHECK_COOLDOWN_MS * 2));
  expect(mocks.checkForUpdateAsync).toHaveBeenCalledTimes(2);

  mocks.active = "active";
  await act(async () => mocks.onAppStateChange?.("active"));
  expect(mocks.checkForUpdateAsync).toHaveBeenCalledTimes(3);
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
