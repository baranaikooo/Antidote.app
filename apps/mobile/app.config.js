const fs = require("node:fs");
const path = require("node:path");

function readWebClientIdFromGoogleServices(filePath) {
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    for (const client of parsed.client ?? []) {
      const webClient = (client.oauth_client ?? []).find((entry) => entry.client_type === 3);
      if (webClient?.client_id) return webClient.client_id;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function deriveIosUrlScheme(clientId) {
  if (!clientId) return undefined;
  const trimmed = clientId.trim();
  if (trimmed.startsWith("com.googleusercontent.apps.")) return trimmed;
  const suffix = ".apps.googleusercontent.com";
  if (trimmed.endsWith(suffix)) {
    return `com.googleusercontent.apps.${trimmed.slice(0, -suffix.length)}`;
  }
  return undefined;
}

module.exports = ({ config }) => {
  const googleServicesPath = path.join(__dirname, "google-services.json");
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON ||
    (fs.existsSync(googleServicesPath) ? "./google-services.json" : undefined);

  const resolvedGoogleServicesPath = googleServicesFile
    ? path.resolve(__dirname, googleServicesFile)
    : googleServicesPath;
  const googleWebClientId =
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() ||
    readWebClientIdFromGoogleServices(resolvedGoogleServicesPath);
  const googleIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() || undefined;
  const iosUrlScheme = deriveIosUrlScheme(
    process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME || googleIosClientId,
  );
  const googleSignInPlugin = iosUrlScheme
    ? ["@react-native-google-signin/google-signin", { iosUrlScheme }]
    : "@react-native-google-signin/google-signin";

  const versionName = process.env.ANTIDOTE_VERSION_NAME || config.version || "1.0.0";
  const parsedVersionCode = Number(process.env.ANTIDOTE_VERSION_CODE);
  const versionCode =
    Number.isInteger(parsedVersionCode) && parsedVersionCode > 0
      ? parsedVersionCode
      : config.android?.versionCode;

  return {
    ...config,
    name: config.name ?? "Antidote",
    slug: config.slug ?? "antidote",
    version: versionName,
    plugins: [...(config.plugins ?? []), googleSignInPlugin],
    extra: {
      ...config.extra,
      ...(googleWebClientId ? { googleWebClientId } : {}),
      ...(googleIosClientId ? { googleIosClientId } : {}),
    },
    updates: {
      ...config.updates,
      ...(process.env.ANTIDOTE_UPDATE_CHANNEL
        ? {
            requestHeaders: {
              ...config.updates?.requestHeaders,
              "expo-channel-name": process.env.ANTIDOTE_UPDATE_CHANNEL,
            },
          }
        : {}),
    },
    android: {
      ...config.android,
      ...(versionCode ? { versionCode } : {}),
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
  };
};
