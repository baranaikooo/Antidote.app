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
  AUTO_CHECK_COOLDOWN_MS,
  SEEN_UPDATE_ID_KEY,
  canCheckForOtaUpdates,
  didJustApplyOtaUpdate,
  resolveUpdateNoticeKind,
  shouldRunAutoUpdateCheck,
  type UpdateNoticeKind,
} from "./app-updates-logic";
import { useAppLocale } from "./locale-context";
import { kv } from "./storage";

type AppUpdatesContextValue = {
  otaEnabled: boolean;
  installedVersion: string;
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
  const { t } = useAppLocale();
  const otaEnabled = canCheckForOtaUpdates({
    isDev: __DEV__,
    platform: Platform.OS,
    updatesEnabled: Updates.isEnabled,
    channel: Updates.channel,
  });
  const {
    availableUpdate,
    currentlyRunning,
    downloadedUpdate,
    isChecking,
    isDownloading,
    isUpdateAvailable,
    isUpdatePending,
  } = Updates.useUpdates();

  const installedVersion =
    Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? "1.0.0";
  const pendingUpdateId = isUpdatePending ? downloadedUpdate?.updateId || "__pending__" : null;
  const availableUpdateId = isUpdateAvailable ? availableUpdate?.updateId : undefined;
  const readyUpdateId =
    otaEnabled && (!availableUpdateId || availableUpdateId === pendingUpdateId)
      ? pendingUpdateId
      : null;
  const readyToReload = Boolean(readyUpdateId);

  const [manualBusy, setManualBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [androidDownloadMessage, setAndroidDownloadMessage] = useState("");
  const [dismissedOtaId, setDismissedOtaId] = useState<string | null>(null);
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
    if (!otaEnabled || manualBusy || autoCheckRunning.current || isChecking || isDownloading) {
      return;
    }
    if (AppState.currentState && AppState.currentState !== "active") return;
    const now = Date.now();
    if (!shouldRunAutoUpdateCheck(now, lastAutoCheckAt.current)) return;

    autoCheckRunning.current = true;
    lastAutoCheckAt.current = now;
    try {
      const check = await Updates.checkForUpdateAsync();
      if (check.isAvailable && check.manifest.id !== pendingUpdateId) {
        await Updates.fetchUpdateAsync();
      }
    } catch {
      // Transient connectivity issues should not interrupt the session.
    } finally {
      autoCheckRunning.current = false;
    }
  }, [isChecking, isDownloading, manualBusy, otaEnabled, pendingUpdateId]);

  useEffect(() => {
    if (!otaEnabled) return;
    void runAutoCheck();
    const interval = setInterval(() => void runAutoCheck(), AUTO_CHECK_COOLDOWN_MS);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void runAutoCheck();
    });
    return () => {
      clearInterval(interval);
      sub.remove();
    };
  }, [otaEnabled, runAutoCheck]);

  const checkNow = useCallback(async () => {
    if (manualBusy || (otaEnabled && (autoCheckRunning.current || isChecking || isDownloading))) {
      return;
    }
    setManualBusy(true);
    setStatusMessage(t("Kontrolujem aktualizácie…", "Kontroluji aktualizace…", "Checking for updates…"));
    try {
      if (Platform.OS === "android" && !__DEV__) {
        const release = await checkAndroidRelease();
        lastAndroidCheckAt.current = Date.now();
        if (release) {
          setDismissedAndroidCode(null);
          setStatusMessage(
            t(
              `K dispozícii je verzia ${release.name}.`,
              `K dispozici je verze ${release.name}.`,
              `Version ${release.name} is available.`,
            ),
          );
          return;
        }
        if (!otaEnabled) {
          setStatusMessage(
            t(
              "Máš najnovšiu verziu aplikácie.",
              "Máš nejnovější verzi aplikace.",
              "You have the latest version of the app.",
            ),
          );
          return;
        }
      } else if (!otaEnabled) {
        setStatusMessage(
          t(
            "Aktualizácie OTA sú dostupné vo vydanom zostavení aplikácie.",
            "Aktualizace OTA jsou dostupné ve vydaném sestavení aplikace.",
            "OTA updates are available in release builds.",
          ),
        );
        return;
      }
      lastAutoCheckAt.current = Date.now();
      const result = await Updates.checkForUpdateAsync();
      if (result.isAvailable) {
        setDismissedOtaId(null);
        setStatusMessage(t("Sťahujem aktualizáciu…", "Stahuji aktualizaci…", "Downloading update…"));
        await Updates.fetchUpdateAsync();
        setStatusMessage(
          t(
            "Aktualizácia je pripravená na obnovenie.",
            "Aktualizace je připravena k obnovení.",
            "Update is ready to reload.",
          ),
        );
      } else {
        setStatusMessage(
          t("Máš najnovšiu verziu.", "Máš nejnovější verzi.", "You are up to date."),
        );
      }
    } catch {
      setStatusMessage(
        t(
          "Aktualizácie sa nepodarilo skontrolovať. Skús to znova.",
          "Aktualizace se nepodařilo zkontrolovat. Zkus to znovu.",
          "Could not check for updates. Try again.",
        ),
      );
    } finally {
      setManualBusy(false);
    }
  }, [checkAndroidRelease, isChecking, isDownloading, manualBusy, otaEnabled, t]);

  const downloadAndroidUpdate = useCallback(async () => {
    if (!androidRelease) return;
    try {
      await Linking.openURL(androidReleaseDownloadUrl(androidRelease));
      const message = t(
        "Po stiahnutí otvor APK a potvrď aktualizáciu v Androide.",
        "Po stažení otevři APK a potvrď aktualizaci v Androidu.",
        "After downloading, open the APK to confirm the update on Android.",
      );
      setAndroidDownloadMessage(message);
      setStatusMessage(message);
    } catch (error) {
      console.warn("Opening Android update failed", error);
      const message = t(
        "Stiahnutie sa nepodarilo otvoriť. Skús to znova.",
        "Stažení se nepodařilo otevřít. Zkus to znovu.",
        "Could not open download. Try again.",
      );
      setAndroidDownloadMessage(message);
      setStatusMessage(message);
    }
  }, [androidRelease, t]);

  const applyUpdate = useCallback(async () => {
    if (!readyToReload) return;
    setManualBusy(true);
    setStatusMessage(t("Obnovujem aplikáciu…", "Obnovuji aplikaci…", "Reloading app…"));
    try {
      await Updates.reloadAsync();
    } catch {
      setManualBusy(false);
      setStatusMessage(
        t(
          "Aktualizáciu sa nepodarilo použiť. Skús aplikáciu reštartovať.",
          "Aktualizaci se nepodařilo použít. Zkus aplikaci restartovat.",
          "Could not apply update. Try restarting the app.",
        ),
      );
    }
  }, [readyToReload, t]);

  const noticeKind = resolveUpdateNoticeKind({
    availableUpdateId: readyUpdateId,
    dismissedUpdateId: dismissedOtaId,
    installedJustNow,
  });
  const showAndroidNotice = Boolean(
    noticeKind !== "available" && androidRelease && androidRelease.code !== dismissedAndroidCode,
  );

  const dismissNotice = useCallback(() => {
    if (showAndroidNotice && androidRelease) {
      setDismissedAndroidCode(androidRelease.code);
      return;
    }
    if (noticeKind === "available") {
      setDismissedOtaId(readyUpdateId);
    }
    setInstalledJustNow(false);
  }, [androidRelease, noticeKind, readyUpdateId, showAndroidNotice]);

  const value = useMemo<AppUpdatesContextValue>(
    () => ({
      otaEnabled,
      installedVersion,
      busy: manualBusy || (otaEnabled && (isChecking || isDownloading)),
      readyToReload,
      noticeKind,
      statusMessage,
      androidDownloadMessage,
      androidRelease,
      showAndroidNotice,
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
      dismissNotice,
      downloadAndroidUpdate,
      installedVersion,
      isChecking,
      isDownloading,
      manualBusy,
      noticeKind,
      otaEnabled,
      readyToReload,
      showAndroidNotice,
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
