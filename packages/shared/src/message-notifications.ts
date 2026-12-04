export type MessageAlertSettings = {
  enabled: boolean;
  quiet: boolean;
  start: string;
  end: string;
};

export const DEFAULT_MESSAGE_ALERT_SETTINGS: MessageAlertSettings = {
  enabled: false,
  quiet: false,
  start: "22:00",
  end: "08:00",
};

export const messageAlertsStorageKey = (userId: string) => "reson:message-alerts:" + userId;

export function parseClockMinutes(value: string) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  const [hours, mins] = value.split(":").map(Number);
  return hours * 60 + mins;
}

export function isQuietTime(settings: MessageAlertSettings, now: Date) {
  if (!settings.quiet) return false;
  const start = parseClockMinutes(settings.start);
  const end = parseClockMinutes(settings.end);
  if (start === null || end === null || start === end) return false;
  const current = now.getHours() * 60 + now.getMinutes();
  return start < end ? current >= start && current < end : current >= start || current < end;
}

export function parseMessageAlertSettings(raw: string | null): MessageAlertSettings {
  try {
    if (!raw) return DEFAULT_MESSAGE_ALERT_SETTINGS;
    const { enabled, quiet, start, end } = JSON.parse(raw);
    return {
      enabled: enabled === true,
      quiet: quiet === true,
      start:
        typeof start === "string" && parseClockMinutes(start) !== null
          ? start
          : DEFAULT_MESSAGE_ALERT_SETTINGS.start,
      end:
        typeof end === "string" && parseClockMinutes(end) !== null
          ? end
          : DEFAULT_MESSAGE_ALERT_SETTINGS.end,
    };
  } catch {
    return DEFAULT_MESSAGE_ALERT_SETTINGS;
  }
}

export function assertValidMessageAlertSettings(settings: MessageAlertSettings) {
  if (
    settings.quiet &&
    (parseClockMinutes(settings.start) === null ||
      parseClockMinutes(settings.end) === null ||
      settings.start === settings.end)
  ) {
    throw new RangeError("Invalid quiet hours");
  }
}
