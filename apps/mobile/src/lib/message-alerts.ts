import {
  isQuietTime,
  messageAlertsStorageKey,
  parseMessageAlertSettings,
} from "@antidote/shared/message-notifications";
import { kv } from "./storage";

function readMessageAlertSettings(userId: string) {
  return parseMessageAlertSettings(kv.get(messageAlertsStorageKey(userId)));
}

export function isMessageAlertAllowedNow(userId: string, now = new Date()) {
  const settings = readMessageAlertSettings(userId);
  return settings.enabled && !isQuietTime(settings, now);
}
