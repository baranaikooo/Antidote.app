import { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.antidote.app",
  appName: "Antidote",
  webDir: ".vercel/output/static", // Fallback local directory, but we will use the live server
  overrideUserAgent: "AntidoteMobile",
  server: {
    url: "https://antidotes.software/",
  },
};

export default config;
