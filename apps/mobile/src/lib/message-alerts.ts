import {
  assertValidMessageAlertSettings,
  isQuietTime,
  messageAlertsStorageKey,
  parseMessageAlertSettings,
  type MessageAlertSettings,
} from "@antidote/shared/message-notifications";
import { kv } from "./storage";

export function readMessageAlertSettings(userId: string) {
  return parseMessageAlertSettings(kv.get(messageAlertsStorageKey(userId)));
}

export function saveMessageAlertSettings(userId: string, settings: MessageAlertSettings) {
  assertValidMessageAlertSettings(settings);
  globalThis.localStorage.setItem(messageAlertsStorageKey(userId), JSON.stringify(settings));
}

export function isMessageAlertAllowedNow(userId: string, now = new Date()) {
  const settings = readMessageAlertSettings(userId);
  return settings.enabled && !isQuietTime(settings, now);
}
