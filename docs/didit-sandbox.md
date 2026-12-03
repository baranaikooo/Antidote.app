# Didit Sandbox

Testovacie overenie živosti v profile používa hostovaný sandbox Didit. Výsledok je simulovaný. Relácia sa ukladá v prehliadači alebo v aplikácii Android a panel zobrazuje stav načítaný zo servera. Antidote ukladá iba identifikátor testovacej relácie v zariadení. Didit dostáva pseudonym účtu a spracúva údaje zadané v hostovanom toku. Používaj iba testovacie údaje.

## Spustenie testu

1. Nasaď Supabase Edge Function `didit-sandbox`. Funkcia overuje používateľský token cez Supabase Auth.
2. V Supabase nastav `DIDIT_SANDBOX_API_KEY` na kľúč z aplikácie **Antidote (Sandbox)** s povolením zápisu relácií a čítania rozhodnutí pre workflow **Antidote – test overenia živosti**. Do `DIDIT_SANDBOX_TESTER_IDS` vlož UUID povolených testovacích účtov Supabase, oddelené čiarkou.
3. V testovacom webovom alebo Android zostavení nastav `VITE_DIDIT_SANDBOX=true`. Pre Android po zostavení webovej časti synchronizuj Capacitor. Prihlás sa ako povolený tester a v sekcii **Profil** otvor **Test overenia živosti**. Po návrate z Didit použi **Skontrolovať výsledok**.

Publikované zostavenia majú panel vypnutý. Funkcia vyžaduje parameter `sandbox_scenario`, ktorý Didit pri živých workflow odmieta. Výsledky testu sa nikdy nezapisujú do overenia profilu ani do párovania.

Organizácia Antidote je na pláne Free. Podľa kontroly z 3. decembra 2026 má zostatok 0 USD a kvôli registrácii osobným e-mailom nemá mesačný kredit. Produkčné overenie sa účtuje podľa spustených kontrol. [Cenník Didit](https://docs.didit.me/getting-started/pricing)
