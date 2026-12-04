const fs = require("node:fs");
const path = require("node:path");

module.exports = ({ config }) => {
  const googleServicesPath = path.join(__dirname, "google-services.json");
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON ||
    (fs.existsSync(googleServicesPath) ? "./google-services.json" : undefined);

  return {
    ...config,
    name: config.name ?? "Antidote",
    slug: config.slug ?? "antidote",
    android: {
      ...config.android,
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
  };
};
