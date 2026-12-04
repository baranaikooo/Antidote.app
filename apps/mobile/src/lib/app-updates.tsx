import Constants from "expo-constants";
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
  SEEN_UPDATE_ID_KEY,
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
  checkNow: () => Promise<void>;
  applyUpdate: () => Promise<void>;
  dismissNotice: () => void;
};

const AppUpdatesContext = createContext<AppUpdatesContextValue | null>(null);

export function AppUpdatesProvider({ children }: { children: React.ReactNode }) {
  const otaEnabled = !__DEV__ && Platform.OS !== "web" && Updates.isEnabled;
  const { currentlyRunning, downloadedUpdate, isChecking, isDownloading, isUpdatePending } =
    Updates.useUpdates();

  const installedVersion = Constants.expoConfig?.version ?? "1.0.0";
  const pendingUpdateId = downloadedUpdate?.updateId ?? "__pending__";

  const [manualBusy, setManualBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [dismissedPendingId, setDismissedPendingId] = useState<string | null>(null);
  const [installedJustNow, setInstalledJustNow] = useState(false);

  const autoCheckRunning = useRef(false);
  const lastAutoCheckAt = useRef<number | null>(null);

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
    if (manualBusy || isChecking || isDownloading) return;
    if (!otaEnabled) {
      setStatusMessage("Aktualizácie OTA sú dostupné vo vydanom zostavení aplikácie.");
      return;
    }

    setManualBusy(true);
    setStatusMessage("Kontrolujem aktualizácie…");
    try {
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
  }, [isChecking, isDownloading, manualBusy, otaEnabled]);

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
    if (isUpdatePending) {
      setDismissedPendingId(pendingUpdateId);
    }
    setInstalledJustNow(false);
  }, [isUpdatePending, pendingUpdateId]);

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
      busy: manualBusy || isChecking || isDownloading,
      readyToReload: isUpdatePending,
      noticeKind,
      statusMessage,
      checkNow,
      applyUpdate,
      dismissNotice,
    }),
    [
      applyUpdate,
      checkNow,
      dismissNotice,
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
