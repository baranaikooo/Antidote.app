const fs = require("node:fs");
const path = require("node:path");

module.exports = ({ config }) => {
  const googleServicesPath = path.join(__dirname, "google-services.json");
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON ||
    (fs.existsSync(googleServicesPath) ? "./google-services.json" : undefined);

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
