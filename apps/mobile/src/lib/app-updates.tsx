import Constants from "expo-constants";
import * as Application from "expo-application";
import * as Linking from "expo-linking";
import * as Updates from "expo-updates";
import React, {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState, Platform } from "react-native";
import {
  androidReleaseDownloadUrl,
  fetchAndroidRelease,
  type AndroidRelease,
} from "./android-release";
import {
  ANDROID_CHECK_COOLDOWN_MS,
  SEEN_UPDATE_ID_KEY,
  canCheckForOtaUpdates,
  didJustApplyOtaUpdate,
  formatInstalledUpdateDetail,
  resolveUpdateNoticeKind,
  shouldRunAutoUpdateCheck,
  type UpdateNoticeKind,
} from "./app-updates-logic";
import { kv } from "./storage";

type AppUpdatesContextValue = {
  otaEnabled: boolean;
  installedVersion: string;
  installedDetail: string;
  busy: boolean;
  readyToReload: boolean;
  noticeKind: UpdateNoticeKind;
  statusMessage: string;
  androidDownloadMessage: string;
  androidRelease: AndroidRelease | null;
  showAndroidNotice: boolean;
  checkNow: () => Promise<void>;
  applyUpdate: () => Promise<void>;
  downloadAndroidUpdate: () => Promise<void>;
  dismissNotice: () => void;
};

const AppUpdatesContext = createContext<AppUpdatesContextValue | null>(null);

export function AppUpdatesProvider({ children }: { children: React.ReactNode }) {
  const otaEnabled = canCheckForOtaUpdates({
    isDev: __DEV__,
    platform: Platform.OS,
    updatesEnabled: Updates.isEnabled,
    channel: Updates.channel,
  });
  const { currentlyRunning, downloadedUpdate, isChecking, isDownloading, isUpdatePending } =
    Updates.useUpdates();

  const installedVersion =
    Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? "1.0.0";
  const pendingUpdateId = downloadedUpdate?.updateId ?? "__pending__";

  const [manualBusy, setManualBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [androidDownloadMessage, setAndroidDownloadMessage] = useState("");
  const [dismissedPendingId, setDismissedPendingId] = useState<string | null>(null);
  const [installedJustNow, setInstalledJustNow] = useState(false);
  const [androidRelease, setAndroidRelease] = useState<AndroidRelease | null>(null);
  const [dismissedAndroidCode, setDismissedAndroidCode] = useState<number | null>(null);

  const autoCheckRunning = useRef(false);
  const lastAutoCheckAt = useRef<number | null>(null);
  const androidCheckRunning = useRef(false);
  const lastAndroidCheckAt = useRef<number | null>(null);

  useEffect(() => {
    setAndroidDownloadMessage("");
  }, [androidRelease?.code]);

  const checkAndroidRelease = useCallback(async () => {
    const release = await fetchAndroidRelease(Application.nativeBuildVersion);
    setAndroidRelease(release);
    return release;
  }, []);

  const runAndroidAutoCheck = useCallback(async () => {
    if (__DEV__ || Platform.OS !== "android" || androidCheckRunning.current) return;
    const now = Date.now();
    if (!shouldRunAutoUpdateCheck(now, lastAndroidCheckAt.current, ANDROID_CHECK_COOLDOWN_MS)) {
      return;
    }
    androidCheckRunning.current = true;
    lastAndroidCheckAt.current = now;
    try {
      await checkAndroidRelease();
    } catch (error) {
      console.warn("Android update check failed", error);
    } finally {
      androidCheckRunning.current = false;
    }
  }, [checkAndroidRelease]);

  useEffect(() => {
    void runAndroidAutoCheck();
    const interval = setInterval(() => void runAndroidAutoCheck(), ANDROID_CHECK_COOLDOWN_MS);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void runAndroidAutoCheck();
    });
    return () => {
      clearInterval(interval);
      sub.remove();
    };
  }, [runAndroidAutoCheck]);

  useEffect(() => {
    const activeUpdateId = currentlyRunning.updateId;
    if (!otaEnabled || !activeUpdateId) return;

    const previous = kv.get(SEEN_UPDATE_ID_KEY);
    if (
      didJustApplyOtaUpdate({
        isEmbeddedLaunch: currentlyRunning.isEmbeddedLaunch,
        updateId: activeUpdateId,
        previouslySeenUpdateId: previous,
      })
    ) {
      setInstalledJustNow(true);
    }
    if (previous !== activeUpdateId) {
      kv.set(SEEN_UPDATE_ID_KEY, activeUpdateId);
    }
  }, [currentlyRunning.isEmbeddedLaunch, currentlyRunning.updateId, otaEnabled]);

  const runAutoCheck = useCallback(async () => {
    if (!otaEnabled || autoCheckRunning.current || isChecking || isDownloading) return;
    const now = Date.now();
    if (!shouldRunAutoUpdateCheck(now, lastAutoCheckAt.current)) return;

    autoCheckRunning.current = true;
    lastAutoCheckAt.current = now;
    try {
      const check = await Updates.checkForUpdateAsync();
      if (check.isAvailable) {
        await Updates.fetchUpdateAsync();
      }
    } catch {
      // Transient connectivity issues should not interrupt the session.
    } finally {
      autoCheckRunning.current = false;
    }
  }, [isChecking, isDownloading, otaEnabled]);

  useEffect(() => {
    if (!otaEnabled) return;
    void runAutoCheck();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void runAutoCheck();
    });
    return () => sub.remove();
  }, [otaEnabled, runAutoCheck]);

  const checkNow = useCallback(async () => {
    if (manualBusy || (otaEnabled && (isChecking || isDownloading))) return;
    setManualBusy(true);
    setStatusMessage("Kontrolujem aktualizácie…");
    try {
      if (Platform.OS === "android" && !__DEV__) {
        const release = await checkAndroidRelease();
        lastAndroidCheckAt.current = Date.now();
        if (release) {
          setDismissedAndroidCode(null);
          setStatusMessage(`K dispozícii je verzia ${release.name}.`);
          return;
        }
        if (!otaEnabled) {
          setStatusMessage("Máš najnovšiu verziu aplikácie.");
          return;
        }
      } else if (!otaEnabled) {
        setStatusMessage("Aktualizácie OTA sú dostupné vo vydanom zostavení aplikácie.");
        return;
      }
      lastAutoCheckAt.current = Date.now();
      const result = await Updates.checkForUpdateAsync();
      if (result.isAvailable) {
        setStatusMessage("Sťahujem aktualizáciu…");
        await Updates.fetchUpdateAsync();
        setDismissedPendingId(null);
        setStatusMessage("Aktualizácia je pripravená na obnovenie.");
      } else {
        setStatusMessage("Máš najnovšiu verziu.");
      }
    } catch {
      setStatusMessage("Aktualizácie sa nepodarilo skontrolovať. Skús to znova.");
    } finally {
      setManualBusy(false);
    }
  }, [checkAndroidRelease, isChecking, isDownloading, manualBusy, otaEnabled]);

  const downloadAndroidUpdate = useCallback(async () => {
    if (!androidRelease) return;
    try {
      await Linking.openURL(androidReleaseDownloadUrl(androidRelease));
      const message = "Po stiahnutí otvor APK a potvrď aktualizáciu v Androide.";
      setAndroidDownloadMessage(message);
      setStatusMessage(message);
    } catch (error) {
      console.warn("Opening Android update failed", error);
      const message = "Stiahnutie sa nepodarilo otvoriť. Skús to znova.";
      setAndroidDownloadMessage(message);
      setStatusMessage(message);
    }
  }, [androidRelease]);

  const applyUpdate = useCallback(async () => {
    if (!otaEnabled) return;
    setManualBusy(true);
    setStatusMessage("Obnovujem aplikáciu…");
    try {
      await Updates.reloadAsync();
    } catch {
      setManualBusy(false);
      setStatusMessage("Aktualizáciu sa nepodarilo použiť. Skús aplikáciu reštartovať.");
    }
  }, [otaEnabled]);

  const noticeKind = resolveUpdateNoticeKind({
    isUpdatePending,
    pendingUpdateId,
    dismissedUpdateId: dismissedPendingId,
    installedJustNow,
  });

  const dismissNotice = useCallback(() => {
    if (androidRelease && androidRelease.code !== dismissedAndroidCode) {
      setDismissedAndroidCode(androidRelease.code);
      return;
    }
    if (isUpdatePending) {
      setDismissedPendingId(pendingUpdateId);
    }
    setInstalledJustNow(false);
  }, [androidRelease, dismissedAndroidCode, isUpdatePending, pendingUpdateId]);

  const installedDetail = useMemo(
    () =>
      formatInstalledUpdateDetail({
        version: installedVersion,
        channel: currentlyRunning.channel,
        updateId: currentlyRunning.updateId,
        isEmbeddedLaunch: currentlyRunning.isEmbeddedLaunch,
      }),
    [
      currentlyRunning.channel,
      currentlyRunning.isEmbeddedLaunch,
      currentlyRunning.updateId,
      installedVersion,
    ],
  );

  const value = useMemo<AppUpdatesContextValue>(
    () => ({
      otaEnabled,
      installedVersion,
      installedDetail,
      busy: manualBusy || (otaEnabled && (isChecking || isDownloading)),
      readyToReload: isUpdatePending,
      noticeKind,
      statusMessage,
      androidDownloadMessage,
      androidRelease,
      showAndroidNotice: Boolean(androidRelease && androidRelease.code !== dismissedAndroidCode),
      checkNow,
      applyUpdate,
      downloadAndroidUpdate,
      dismissNotice,
    }),
    [
      applyUpdate,
      androidDownloadMessage,
      androidRelease,
      checkNow,
      dismissedAndroidCode,
      dismissNotice,
      downloadAndroidUpdate,
      installedDetail,
      installedVersion,
      isChecking,
      isDownloading,
      isUpdatePending,
      manualBusy,
      noticeKind,
      otaEnabled,
      statusMessage,
    ],
  );

  return <AppUpdatesContext value={value}>{children}</AppUpdatesContext>;
}

export function useAppUpdates(): AppUpdatesContextValue {
  const ctx = use(AppUpdatesContext);
  if (!ctx) throw new Error("useAppUpdates must be used inside AppUpdatesProvider");
  return ctx;
}
