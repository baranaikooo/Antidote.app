# Antidote

Antidote is a dating app for Android, iOS, and the web built around values and voice instead of swiping. You get up to three recommendations a day based on how you prioritize five life areas, your answers to short questions, and distance. The first recommendation hides profile photos so the conversation starts with what someone cares about and how they sound.

Live web app: [antidotes.software](https://antidotes.software)

## Screenshots

| Welcome (light) | Option selected (light) | Dark theme |
| :---: | :---: | :---: |
| ![Antidote welcome screen in light theme](docs/screenshots/welcome-mobile.png) | ![Antidote welcome screen with a choice selected](docs/screenshots/welcome-light-selected.png) | ![Antidote welcome screen in dark theme](docs/screenshots/welcome-dark.png) |

## What makes Antidote different

- **No swipe deck**: Profiles appear as daily recommendations (up to three per day) ranked by value priorities across Family, Career, Stability, Creativity, and Freedom, plus location preferences.
- **Voice-first opening question**: Every new conversation begins with one shared question (`VoiceChamber`). Each person records an answer up to 20 seconds long. Regular chat opens only after both recordings are saved and unlocked.
- **Photos come later**: Your first recommendation does not show a profile photo. Profile video moments stay private and are shared only after mutual consent.
- **Profiles built for conversation**: Record a voice intro, answer up to three reflection prompts, pick a favorite song with preview and Spotify link, and post a weekly expiring note.
- **Built-in dilemma game**: Inside a thread, both people can play **Guess me** (`Odhadni ma`) to predict each other's choices on quick dilemmas and compare results.
- **Languages and automatic detection**: Supports Slovak (`sk`), Czech (`cs`), and English (`en`). The app follows the device or browser language by default, syncs your preference to Supabase `user_metadata.locale` on sign-in, and lets you override it in Settings.
- **Privacy and safety**: Audio and video buckets (`media-snippets`, `voice-messages`, `question-voices`) are private and served with time-limited signed URLs. Accounts use Google OAuth (plus Apple Sign-In on iOS), Row Level Security, optional liveness verification, and cascading deletion via `delete_own_user()`.
- **Light, dark, and system themes**: The warm light theme and navy dark theme match the device setting across both conversations and the voice recorder.

## Architecture

| Path | Role |
| :--- | :--- |
| `apps/mobile` | Primary app built with Expo (React Native), Expo Router, Reanimated, Skia, `expo-camera`, and `expo-audio`. JS/TS changes ship through EAS Update on `main`. |
| `packages/shared` | Shared TypeScript modules for locale detection (`locale.ts`), compatibility, resonance, priorities, shared questions, favorite songs, and legal copy. |
| `src/` | Web app built with React, TanStack Start, Vite, and Tailwind CSS, deployed on Vercel for OAuth callbacks, the welcome screen, and legal pages. |
| `supabase/` | PostgreSQL migrations, RLS policies, RPCs (`get_recommended_matches`, `get_shared_conversation_question`, `respond_shared_conversation_question`), and Edge Functions. |
| `matching_engine/` | Python matching model and tests. |

## Development and releases

- **Local setup**: See [SETUP.md](SETUP.md).
- **Android device verification**: See [docs/android-pilot.md](docs/android-pilot.md).
- **Pull requests and history**: Changes merge into `main` through pull requests with linear git history.
- **OTA updates**: Pushing changes in `apps/mobile/**` or `packages/shared/**` to `main` triggers `.github/workflows/mobile-ota.yml`, which publishes an Android production update via `eas update`.
- **Native builds**: Triggered only when native dependencies, `app.json` / `app.config.js`, permissions, or config plugins change.
- **Web origin transition**: Keep the legacy web origin available during the Android domain transition because existing installations still use it for sign-in state, local drafts, and updates.

Copyright © 2026 baranaikooo. All rights reserved.
