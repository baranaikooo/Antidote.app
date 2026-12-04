# Antidote pre Expo

Z koreňa repozitára spusti `npm.cmd ci`. V `apps/mobile` priprav `.env` podľa `.env.example` a pri lokálnom Android zostavení pridaj `google-services.json`. EAS načíta Firebase konfiguráciu cez súborovú premennú `GOOGLE_SERVICES_JSON`.

## Vývoj a overenie

V `apps/mobile` spusti `npx.cmd --yes @expo/agent-cli@latest start --dev-client` a otvor aplikáciu vo vývojovom zostavení. Pri lokálnom Androide beží ARM64 zostavenie na telefóne. Pre emulátor `medium_phone` na x86 použi pri zostavení Gradle parameter `-PreactNativeArchitectures=x86_64`.

Scenáre pre dva testovacie účty sú v [Android pilote](../../docs/android-pilot.md). Google OAuth sa cez existujúcu webovú návratovú cestu vracia na `antidote://auth`. Apple Sign-In vyžaduje povolenú funkciu pre identifikátor `com.antidote.app` v Apple Developer a pre tento identifikátor povolený Apple provider v Supabase Auth.

## OTA

EAS profily `preview` a `production` používajú rovnomenné kanály. Pred prvým OTA testom nainštaluj nové natívne zostavenie z daného profilu. Pri publikovaní používaj EAS prostredie s rovnakým názvom ako kanál.

Politika `appVersion` páruje balíky podľa hodnoty `expo.version`. Pri zmene natívnych závislostí alebo konfigurácie zvýš `expo.version` a vytvor nové zostavenie. Over OTA na kanáli `preview` dvoma úplnými štartmi aplikácie.
