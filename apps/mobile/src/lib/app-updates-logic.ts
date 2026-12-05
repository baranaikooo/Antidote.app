export const SEEN_UPDATE_ID_KEY = "antidote:seen-update-id";
export const AUTO_CHECK_COOLDOWN_MS = 30 * 60 * 1000;

export type UpdateNoticeKind = "available" | "installed" | null;

export function canCheckForOtaUpdates({
  isDev,
  platform,
  updatesEnabled,
  channel,
}: {
  isDev: boolean;
  platform: string;
  updatesEnabled: boolean;
  channel: string | null;
}): boolean {
  return !isDev && platform !== "web" && updatesEnabled && Boolean(channel);
}

export const ANDROID_CHECK_COOLDOWN_MS = 60 * 1000;

export function shouldRunAutoUpdateCheck(
  now: number,
  lastCheckedAt: number | null,
  cooldownMs = AUTO_CHECK_COOLDOWN_MS,
): boolean {
  if (lastCheckedAt === null) return true;
  return now - lastCheckedAt >= cooldownMs;
}

export function didJustApplyOtaUpdate({
  isEmbeddedLaunch,
  updateId,
  previouslySeenUpdateId,
}: {
  isEmbeddedLaunch: boolean;
  updateId?: string | null;
  previouslySeenUpdateId: string | null;
}): boolean {
  if (isEmbeddedLaunch || !updateId || !previouslySeenUpdateId) return false;
  return previouslySeenUpdateId !== updateId;
}

export function resolveUpdateNoticeKind({
  isUpdatePending,
  pendingUpdateId,
  dismissedUpdateId,
  installedJustNow,
}: {
  isUpdatePending: boolean;
  pendingUpdateId?: string | null;
  dismissedUpdateId?: string | null;
  installedJustNow: boolean;
}): UpdateNoticeKind {
  if (isUpdatePending) {
    const key = pendingUpdateId ?? "__pending__";
    if (key !== dismissedUpdateId) return "available";
  }
  if (installedJustNow) return "installed";
  return null;
}

export function formatInstalledUpdateDetail({
  version,
  channel,
  updateId,
  isEmbeddedLaunch,
}: {
  version: string;
  channel?: string | null;
  updateId?: string | null;
  isEmbeddedLaunch: boolean;
}): string {
  const parts = [version];
  if (channel) parts.push(channel);
  if (!isEmbeddedLaunch && updateId) parts.push(`OTA ${updateId.slice(0, 8)}`);
  return parts.join(" • ");
}
