// @lovable.dev/vite-tanstack-config already includes the following - do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsconfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { sentryVitePlugin } from "@sentry/vite-plugin";
import { randomUUID } from "node:crypto";

const buildId = process.env.VERCEL_GIT_COMMIT_SHA || randomUUID();
const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN;

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: {
      entry: "server",
    },
  },
  nitro: {
    preset: "vercel",
  },
  // KompletnĂˇ konfigurĂˇcia pre bezproblĂ©movĂ˝ chod cez ngrok tunel (VITE_TUNNEL=1)
  vite: {
    plugins:
      process.env.VERCEL_ENV === "production" && sentryAuthToken
        ? sentryVitePlugin({
            org: "antidote-vt",
            project: ["antidote-web", "antidote-android"],
            authToken: sentryAuthToken,
            telemetry: false,
            release: { name: buildId, inject: false },
            sourcemaps: { deleteSourcemapsAfterUpload: true },
          })
        : [],
    define: { __ANTIDOTE_BUILD_ID__: JSON.stringify(buildId) },
    server: {
      host: process.env.VITE_TUNNEL === "1" ? true : "localhost",
      allowedHosts: process.env.VITE_TUNNEL === "1" ? true : ["localhost"],
      ...(process.env.VITE_TUNNEL === "1" ? { hmr: { clientPort: 443 } } : {}),
    },
  },
});
