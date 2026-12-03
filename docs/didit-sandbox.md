# Didit Sandbox

Testovacie overenie živosti v profile používa hostovaný sandbox Didit. Výsledok je simulovaný. Relácia sa ukladá v prehliadači alebo v aplikácii Android a panel zobrazuje stav načítaný zo servera. Antidote ukladá iba identifikátor testovacej relácie v zariadení. Didit dostáva pseudonym účtu a spracúva údaje zadané v hostovanom toku. Používaj iba testovacie údaje.

## Spustenie testu

1. Nasaď Supabase Edge Function `didit-sandbox`. Funkcia overuje používateľský token cez Supabase Auth.
2. V Supabase nastav `DIDIT_SANDBOX_API_KEY` na kľúč z aplikácie **Antidote (Sandbox)** s povolením zápisu relácií a čítania rozhodnutí pre workflow **Antidote – test overenia živosti**. Do `DIDIT_SANDBOX_TESTER_IDS` vlož UUID povolených testovacích účtov Supabase, oddelené čiarkou.
3. Prihlás sa na webe alebo v aplikácii Android ako povolený tester a v sekcii **Profil** otvor **Test overenia živosti**. Po návrate z Didit použi **Skontrolovať výsledok**.

Panel sa zobrazuje iba účtom, ktoré povolil server. Funkcia vyžaduje parameter `sandbox_scenario`, ktorý Didit pri živých workflow odmieta. Výsledky testu sa nikdy nezapisujú do overenia profilu ani do párovania.

Organizácia Antidote je na pláne Free. Podľa kontroly z 3. decembra 2026 má zostatok 0 USD a kvôli registrácii osobným e-mailom nemá mesačný kredit. Produkčné overenie sa účtuje podľa spustených kontrol. [Cenník Didit](https://docs.didit.me/getting-started/pricing)

## Živé overenie

Produkčný workflow **Antidote – overenie živosti selfie** v novej organizácii Antidote na pracovnom účte používa iba Passive Liveness. Didit účtuje 0,10 USD za dokončenú kontrolu. Aplikácia sprístupní najviac jednu reláciu na účet za 24 hodín. Automatické dobíjanie v Didit je vypnuté.

Nasaď migráciu pre súkromné stavy relácií a funkcie `didit-live` a `delete-account`. Do Supabase nastav `DIDIT_LIVE_API_KEY` so zápisom relácií a čítaním rozhodnutí výhradne pre tento workflow a `DIDIT_LIVE_WORKFLOW_ID` na jeho stabilné ID. V živej aplikácii Didit je nastavený jeden mesiac uchovávania a vždy vyžadovaný súhlas so selfie. Workflow má vypnuté vyhľadávanie tvárí.

V Antidote otvor **Profil → Overenie živosti**. Po súhlase spusti reláciu, urob selfie na webe Didit a po návrate skontroluj výsledok. Antidote ukladá potvrdenie živosti pre majiteľa profilu. Po zaznamenaní výsledku odstraňuje reláciu v Didit aj so selfie.
