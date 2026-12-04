# Antidote pre Expo

Z koreňa repozitára spusti `npm.cmd ci`. V `apps/mobile` priprav `.env` podľa `.env.example` a pri lokálnom Android zostavení pridaj `google-services.json`. EAS načíta Firebase konfiguráciu cez súborovú premennú `GOOGLE_SERVICES_JSON`.

## Vývoj a overenie

V `apps/mobile` spusti `npx.cmd --yes @expo/agent-cli@latest start --dev-client` a otvor aplikáciu vo vývojovom zostavení. Pri lokálnom Androide beží ARM64 zostavenie na telefóne. Pre emulátor `medium_phone` na x86 použi pri zostavení Gradle parameter `-PreactNativeArchitectures=x86_64`.

Scenáre pre dva testovacie účty sú v [Android pilote](../../docs/android-pilot.md). Google OAuth sa cez existujúcu webovú návratovú cestu vracia na `antidote://auth`. Apple Sign-In vyžaduje povolenú funkciu pre identifikátor `com.antidote.app` v Apple Developer a pre tento identifikátor povolený Apple provider v Supabase Auth.

## OTA

EAS profily `preview` a `production` používajú rovnomenné kanály. Pred prvým OTA testom nainštaluj nové natívne zostavenie z daného profilu. Pri publikovaní používaj EAS prostredie s rovnakým názvom ako kanál.

Politika `fingerprint` páruje OTA s kompatibilným natívnym zostavením. Natívne zmeny vyžadujú nové APK; zmeny iba v JavaScripte a assetoch sa po mergi publikujú do produkčného kanála. Android release aj OTA workflow potrebujú rovnaký Firebase konfiguračný súbor a produkčný kanál na výpočet rovnakého fingerprintu. Lokálny release workflow vkladá do APK kanál `production`, zatiaľ čo EAS profily používajú vlastné kanály. Pri zmene natívnych závislostí cez lockfile bez zmeny `package.json` spusti Android release manuálne. Over OTA na kanáli `preview` dvoma úplnými štartmi aplikácie.
