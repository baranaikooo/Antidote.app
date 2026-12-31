# Antidote

Antidote is a dating app for Android and iOS built around values and voice instead of swiping. You get up to three recommendations a day based on how you prioritize five life areas, your answers to short questions, and distance. The first recommendation hides profile photos so the conversation starts with what someone cares about and how they sound.

## What makes Antidote different

- **No swipe deck**: Profiles appear as daily recommendations (up to three per day) ranked by value priorities across Family, Career, Stability, Creativity, and Freedom, plus location preferences.
- **Voice-first opening question**: Every new conversation begins with one shared question (`VoiceChamber`). Each person records an answer up to 20 seconds long. Regular chat opens only after both recordings are saved and unlocked.
- **Photos come later**: Your first recommendation does not show a profile photo. Profile video moments stay private and are shared only after mutual consent.
- **Profiles built for conversation**: Answer up to three reflection prompts, pick a favorite song with preview and Spotify link, and post a weekly expiring note (`Stopa`).
- **Built-in dilemma game**: Inside a thread, both people can play **Guess me** (`Odhadni ma`) to predict each other's choices on quick dilemmas and compare results.
- **Languages and automatic detection**: Supports Slovak (`sk`), Czech (`cs`), and English (`en`). The app follows the device language by default, syncs your preference to Supabase `user_metadata.locale` on sign-in, and lets you override it in Settings.
- **Privacy and safety**: Audio and video buckets (`media-snippets`, `voice-messages`, `question-voices`) are private and served with time-limited signed URLs. Accounts use Google OAuth (plus Apple Sign-In on iOS), Row Level Security, optional liveness verification, and cascading deletion via `delete_own_user()`.
- **Light, dark, and system themes**: The warm paper light theme (`#f3f1ee`) and warm espresso dark theme (`#141110`) match the device setting across conversations, illustrations, avatars, and the voice recorder.

## Matching algorithm

Antidote combines strict eligibility filtering (orientation, mutual range/radius, pause state, and daily caps) with a psychometric Expected Value (EV) scoring model in [`matching_engine/`](matching_engine/) and Postgres matching functions in [`supabase/migrations/`](supabase/migrations/).

### 1. Pairwise score (`engine.py`, `scoring.py`)

For two users $p$ and $q$, the base compatibility score blends similarity and complementarity:

$$\text{base} = w_{\text{sim}} \cdot s_{\text{sim}} + w_{\text{comp}} \cdot s_{\text{comp}}$$

- **Similarity (`calculate_similarity`, default weight $w_{\text{sim}} = 0.6$)**: Minimizes normalized Euclidean distance over Cognitive Depth and Conscientiousness in $[0, 1]^2$:
  $$s_{\text{sim}} = 1 - \frac{\sqrt{(\text{depth}_p - \text{depth}_q)^2 + (\text{cons}_p - \text{cons}_q)^2}}{\sqrt{2}}$$
- **Complementarity (`calculate_complementarity`, default weight $w_{\text{comp}} = 0.4$)**: Evaluates the extraversion sum $E_p + E_q$ against a dynamic target $\text{target} = \text{clip}(2 \cdot \bar{E}_{\text{candidates}}, 0.6, 1.4)$ (default `1.0`). Two introverts below target receive half the distance penalty (`0.5 * (target - sum)`) of two extroverts above target (`1.0 * (sum - target)`).

### 2. Safety, calibration, and accountability multipliers (`penalties.py`, `calibration.py`)

The base score is multiplied by behavioral and attachment safeguards:

$$\text{score} = \text{base} \cdot m_{\text{tox}} \cdot m_{\text{cheat}} \cdot m_{\text{red},p} \cdot m_{\text{red},q} \cdot m_{\text{ghost},p} \cdot m_{\text{ghost},q}$$

- **Attachment EV toxicity (`get_toxicity_multiplier`)**: Applies a pairwise penalty matrix across `Secure`, `Anxious`, `Avoidant`, and `Fearful` (e.g., `Secure`–`Secure` = `0.00`, `Secure`–`Anxious` = `-0.15`, `Secure`–`Avoidant` = `-0.20`, `Anxious`–`Anxious` = `-0.40`, `Avoidant`–`Avoidant` = `-0.50`, `Fearful`–`Fearful` = `-0.70`, and `Anxious`–`Avoidant` = `-1.00` hard veto). Ghosting-derived `avoidant_bias` amplifies `Anxious`–`Avoidant` penalties by `-(bias * 0.4)`. Once `coop_count >= 100`, penalties are softened by 25% to avoid overfitting. Multiplier is clipped to `[0.0, 1.0]`.
- **Anti-cheat response calibration (`get_calibration_multiplier`)**: Penalizes rushing below `t_min = 2.0s` proportionally (`avg_rt / t_min`) and applies an extra 30% discount (`* 0.7`) when gyroscopic hesitation is flagged. Each user's factor is clipped to `[0.1, 1.0]` and both factors are multiplied together.
- **Redemption & ghosting penalties**: Users with an active `redemption_quota > 0` receive a `0.5` multiplier (50% penalty). Active ghosting records apply `1.00` (0), `0.70` (1), or `0.40` (2+) per side.

### 3. Empirical mutual reply probability (`reply_probability.py`)

To favor matches where both people are likely to actually start a conversation, historical outcomes are tracked in `profile_private.user_reply_stats` and `profile_private.style_pair_coop_stats` using Beta(2, 2) / Laplace smoothing:

$$P_{\text{reply}}(u) = \frac{\text{replied\_openers} + 2}{\text{received\_openers} + 4}$$

The estimated mutual reply probability blends both directional reply rates with the smoothed attachment-style pair cooperation rate (neutral default `0.5` each, giving a neutral mutual prior of `0.325`), with optional L2-regularized logistic regression support (`fit_logistic_reply_model`):

$$P_{\text{mutual}} = \text{clip}\!\left(0.7 \cdot P(u)P(v) + 0.3 \cdot P_{\text{coop}}(s_u, s_v), \; 0.05, \; 1.0\right)$$

This maps to a ranking multiplier centered at `1.0` for the neutral prior:

$$m_{\text{reply}} = \text{clip}(0.675 + P_{\text{mutual}}, \; 0.4, \; 1.5)$$

### 4. Exposure load balancing & daily global b-matching (`global_match.py`)

Instead of greedily showing the same popular profiles to everyone, Antidote distributes attention across the pool:

- **Soft load balancing (`exposure_load_multiplier`)**: Down-weights candidates who are already receiving many daily picks or juggling active chats:
  $$m_{\text{load}} = \frac{1}{1 + 0.15 \cdot \text{inbound\_picks} + 0.25 \cdot \text{active\_matches}}$$
- **Hard caps**: Each viewer receives at most `3` daily recommendations (`out_cap = 3`), while each candidate is capped at `10` daily inbound picks (`inbound_cap = 10`) and `5` active conversations (`active_cap = 5`).
- **Global assignment**: Daily batches recorded in `profile_private.daily_global_match_runs` solve maximum-weight b-matching rather than independent per-user top-K picks. In Python, `max_weight_bipartite_matching` runs iterative exact Kuhn–Munkres (Hungarian) rounds for bipartite pools, and `max_weight_b_matching` handles mixed-orientation pools with deterministic greedy selection followed by 2-opt cross-swap improvement.

### 5. Life-area priorities & explanations (`packages/shared/`)

On the client, discovery cards explain matches in plain language using the five life-area priority allocations (`Family`, `Career`, `Stability`, `Creativity`, `Freedom`), distance/radius rules, and shared favorite song or artist metadata. Profiles without photos use a subtle header tint and avatar motif mapped to the candidate's top priority.

## Architecture

| Path | Role |
| :--- | :--- |
| `apps/mobile` | Primary app built with Expo (React Native), Expo Router, Reanimated, Skia, `expo-camera`, and `expo-audio`. JS/TS changes ship through EAS Update on `main`. |
| `packages/shared` | Shared TypeScript modules for locale detection (`locale.ts`), compatibility, resonance, priorities, shared questions, favorite songs, and legal copy. |
| `supabase/` | PostgreSQL migrations, RLS policies, RPCs (`get_recommended_matches`, `get_shared_conversation_question`, `respond_shared_conversation_question`), and Edge Functions. |
| `matching_engine/` | Python matching model and tests. |

## Development and releases

- **Local setup**: See [SETUP.md](SETUP.md).
- **Android device verification**: See [docs/android-pilot.md](docs/android-pilot.md).
- **Pull requests and history**: Changes merge into `main` through pull requests with linear git history.
- **OTA updates**: Pushing changes in `apps/mobile/**` or `packages/shared/**` to `main` triggers `.github/workflows/mobile-ota.yml`, which publishes an Android production update via `eas update`.
- **Native builds**: Triggered only when native dependencies, `app.json` / `app.config.js`, permissions, or config plugins change.

Copyright © 2026 baranaikooo. All rights reserved.
