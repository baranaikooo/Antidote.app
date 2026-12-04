# Agent Guidelines for Antidote

Antidote is a Slovak dating app built with React, Supabase, and Expo (React Native) in a monorepo structure.

## Architecture Overview

- **Monorepo Structure**:
    - `apps/mobile`: Primary mobile app built with Expo (React Native), Expo Router, Reanimated, Skia, `expo-camera`, and `expo-audio`.
    - `packages/shared`: Shared TypeScript business logic (resonance, compatibility, geo, legal content) used by both web and mobile.
    - `src/`: Web application (React, TanStack Start, Tailwind CSS, Vite) hosted on Vercel (`https://antidotes.software`) handling OAuth callbacks, landing, and legal pages.
- **Backend & Database**: Supabase (PostgreSQL, Auth, Storage, Edge Functions) and Python `matching_engine/`.
    - Storage buckets `media-snippets`, `voice-messages`, and `question-voices` are private and use time-limited signed URLs.
    - Authentication via Google OAuth (`antidote://auth` deep link on mobile) and Supabase Auth.
    - Database functions enforce strict RLS and cascading deletion on `delete_own_user()`.
- **Production Hosting**: Vercel (`https://antidotes.software`) for web; Expo EAS (Build & Update) for Android and iOS.

## Interface & Implementation

- Treat the Expo mobile app (`apps/mobile`) as the primary platform for UI work. Design and verify small touch viewports, keyboard handling (`react-native-keyboard-controller`), and native safe areas first.
- Install all native and Expo packages inside `apps/mobile` strictly via `npx expo install` to ensure SDK compatibility.
- Shared theme tokens (light/dark/system) are unified between `apps/mobile/src/theme.ts` and `src/styles.css`.
- For a new conversation, both people record an answer to the shared question (`VoiceChamber`). Regular chat opens after both answers are saved.

## Development & Release Rules

- Maintain linear git history. Changes must be committed and pushed through Pull Requests to `main`.
- Never commit private credentials, service role keys, or compiled binaries (`.apk`, `.aab`, `.ipa`) into the git repository.
- Keep the working tree clean, verify TypeScript (`tsc --noEmit`), and ensure Vercel deployments succeed after merges.
- **OTA Updates (Default)**: Ship standard JS/TS, UI, and business logic changes to mobile immediately via **EAS Update** (`eas update`) on `main` without triggering a full native binary build.
- **Native Builds (APK/AAB/IPA)**: Build a new native binary via **EAS Build** (or the Android release workflow) **only** when native dependencies (`package.json`), `app.config.js`, `app.json`, permissions, or native config plugins (`plugins/`) are modified.
