import { Capacitor } from "@capacitor/core";
import * as SentryCapacitor from "@sentry/capacitor";
import * as SentryReact from "@sentry/react";

export function initSentry() {
  const isAndroid = Capacitor.getPlatform() === "android";
  const dsn = isAndroid
    ? import.meta.env.VITE_SENTRY_ANDROID_DSN
    : import.meta.env.VITE_SENTRY_WEB_DSN;
  if (!dsn) return;

  SentryCapacitor.init(
    {
      dsn,
      environment: import.meta.env.MODE,
      release: isAndroid ? undefined : __ANTIDOTE_BUILD_ID__,
      enableNative: isAndroid && Capacitor.isPluginAvailable("SentryCapacitor"),
      sendDefaultPii: false,
      enableAutoSessionTracking: false,
      maxBreadcrumbs: 0,
      beforeSend(event) {
        // Keep stack frames for diagnosis. Error messages and request data can
        // contain chat text, OAuth parameters or signed links to private media.
        delete event.user;
        delete event.request;
        delete event.extra;
        delete event.message;
        delete event.transaction;
        delete event.breadcrumbs;
        delete event.logentry;
        for (const exception of event.exception?.values ?? []) {
          delete exception.value;
          if (exception.mechanism) delete exception.mechanism.data;
          for (const frame of exception.stacktrace?.frames ?? []) {
            frame.filename = frame.filename?.split(/[?#]/, 1)[0];
            frame.abs_path = frame.abs_path?.split(/[?#]/, 1)[0];
            delete frame.vars;
          }
        }
        return event.exception?.values?.length ? event : null;
      },
    },
    SentryReact.init,
  );
}
