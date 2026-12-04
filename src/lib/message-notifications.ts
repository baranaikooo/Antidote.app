import {
  assertValidMessageAlertSettings,
  isQuietTime,
  messageAlertsStorageKey,
  parseMessageAlertSettings,
  type MessageAlertSettings,
} from "@antidote/shared/message-notifications";

export { isQuietTime, type MessageAlertSettings } from "@antidote/shared/message-notifications";

export function readMessageAlertSettings(userId: string): MessageAlertSettings {
  try {
    return parseMessageAlertSettings(localStorage.getItem(messageAlertsStorageKey(userId)));
  } catch {
    return parseMessageAlertSettings(null);
  }
}

export function saveMessageAlertSettings(userId: string, settings: MessageAlertSettings) {
  assertValidMessageAlertSettings(settings);
  localStorage.setItem(messageAlertsStorageKey(userId), JSON.stringify(settings));
}

export function shouldShowMessageAlert(userId: string, now = new Date()) {
  const settings = readMessageAlertSettings(userId);
  return settings.enabled && !isQuietTime(settings, now);
}
