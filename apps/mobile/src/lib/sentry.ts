import * as Sentry from "@sentry/react-native";

let initialized = false;

export function initMobileSentry() {
  if (initialized) return;
  const dsn = (process.env.EXPO_PUBLIC_SENTRY_DSN ?? "").trim();
  if (!dsn) return;
  initialized = true;
  Sentry.init({
    dsn,
    tracesSampleRate: 0.1,
    enableNativeFramesTracking: true,
    // Request URLs contain conversation and pagination identifiers.
    beforeBreadcrumb: (breadcrumb) =>
      breadcrumb.category === "xhr" || breadcrumb.category === "fetch" ? null : breadcrumb,
  });
}

export function reportMobileError(error: unknown, context?: Record<string, unknown>) {
  if (!initialized) return;
  Sentry.captureException(error, context ? { extra: context } : undefined);
}
