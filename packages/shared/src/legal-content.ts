import { pickLocaleText, type AppLocale } from "./locale";

export type LegalSection = { h: string; p: string[] };
export type LegalDocKey = "terms" | "privacy" | "cookies" | "contact";

export const TERMS_BODY: LegalSection[] = [
  {
    h: "1. O službe a veková hranica",
    p: [
      "Antidote je slovenská zoznamovacia aplikácia bez swipovania. Ľudí spája na základe životných priorít, odpovedí na profilové otázky, obľúbenej skladby a spoločnej otázky na začiatku rozhovoru.",
      "Aplikácia je určená výhradne osobám od 18 rokov. Používaním Antidote potvrdzuješ, že máš najmenej 18 rokov, si spôsobilý/á na právne úkony a uvádzaš o sebe pravdivé údaje.",
    ],
  },
  {
    h: "2. Pravidlá správania",
    p: [
      "Zaväzuješ sa nepoužívať aplikáciu na obťažovanie, spam, podvody, propagáciu nenávisti, vydávanie sa za inú osobu ani na nevyžiadané komerčné ponuky.",
      "Registrácia prebieha cez Google účet. Prihlásenie cez Google nepotvrdzuje totožnosť osoby.",
    ],
  },
  {
    h: "3. Hlasovky, videomomenty a komunikácia",
    p: [
      "Na začiatku nového spojenia si obaja účastníci najskôr odpovedia na spoločnú otázku; odpovede sa navzájom zobrazia až po tom, čo odpovedia obaja. Pred odhalením môžeš svoju odpoveď vziať späť.",
      "Dobrovoľné 3-sekundové videomomenty sa druhej osobe sprístupnia iba vtedy, ak so zdieľaním profilových videí výslovne súhlasíte obaja. Ukončený alebo nahlásený rozhovor sa už v aplikácii neotvorí.",
      "Zakazuje sa nahrávať či zdieľať obsah, ktorý je nezákonný, urážlivý, sexuálne explicitný bez súhlasu druhej strany alebo porušuje autorské či osobnostné práva tretích osôb.",
    ],
  },
  {
    h: "4. Zmazanie a ukončenie účtu",
    p: [
      "Účet môžeš kedykoľvek natrvalo zmazať priamo v sekcii Nastavenia. Vymazaním účtu sa odstránia tvoj profil, konverzácie aj súkromné hlasové a video súbory.",
      "Vyhradzujeme si právo obmedziť alebo ukončiť účet, ktorý porušuje tieto podmienky alebo ohrozuje bezpečnosť ostatných používateľov.",
    ],
  },
  {
    h: "5. Zodpovednosť a osobné stretnutia",
    p: [
      'Aplikácia je poskytovaná „tak, ako je". Snažíme sa o jej spoľahlivosť a dostupnosť, no nezodpovedáme za správanie používateľov ani za rozhodnutia prijaté mimo aplikácie.',
      "Pri prípadnom osobnom stretnutí mimo aplikácie dbaj na vlastnú bezpečnosť a obozretnosť.",
    ],
  },
  {
    h: "6. Zmeny podmienok",
    p: [
      "Tieto podmienky môžeme aktualizovať pri zmenách funkcií aplikácie alebo právnych predpisov. O podstatných zmenách ťa informujeme v aplikácii.",
    ],
  },
];

export const PRIVACY_BODY: LegalSection[] = [
  {
    h: "1. Prevádzkovateľ údajov (GDPR)",
    p: [
      "Prevádzkovateľom služby Antidote je tím vývojárov pôsobiaci v Slovenskej republike. Osobné údaje spracúvame v súlade s Nariadením (EÚ) 2016/679 (GDPR) a zákonom č. 18/2018 Z. z. o ochrane osobných údajov.",
    ],
  },
  {
    h: "2. Aké údaje spracúvame",
    p: [
      "Prihlásenie a profil: údaje z prihlásenia cez Google (e-mailová adresa a identifikátor účtu), krstné meno alebo prezývka, dátum narodenia (na kontrolu veku 18+), pohlavie, orientácia, mesto a voliteľná geografická poloha pre výpočet vzdialenosti v km.",
      "Obsah profilu a správy: rozdelenie životných priorít, odpovede na profilové otázky, obľúbená skladba, 3-sekundové profilové videá, hlasové a textové správy, vybrané GIFy a odpovede na spoločné otázky.",
      "Notifikácie a technické údaje: token zariadenia pre Android push notifikácie (Firebase Cloud Messaging), predvoľba zobrazenia súkromných náhľadov notifikácií bez mena či textu správy a nastavenie vzhľadu aplikácie.",
    ],
  },
  {
    h: "3. Právne základy a účely",
    p: [
      "Plnenie zmluvy (čl. 6 ods. 1 písm. b) GDPR): vytvorenie účtu, párovanie, zobrazovanie kompatibility, zdieľanie videí po vzájomnom súhlase a doručovanie správ.",
      "Súhlas (čl. 6 ods. 1 písm. a) GDPR): prístup k polohe, kamere, mikrofónu a push notifikáciám v systéme Android či prehliadači, ktorý môžeš kedykoľvek odvolať v nastaveniach zariadenia.",
      "Výslovný súhlas (čl. 6 ods. 1 písm. a) a čl. 9 ods. 2 písm. a) GDPR): dobrovoľné overenie živosti podľa selfie. Súhlas môžeš odvolať v sekcii Profil bez obmedzenia prístupu k párovaniu a správam.",
      "Oprávnený záujem (čl. 6 ods. 1 písm. f) GDPR): ochrana pred zneužívaním, nahlasovanie nevhodného správania, diagnostika chýb a technická bezpečnosť služby.",
    ],
  },
  {
    h: "4. Tretie strany a ukladanie dát",
    p: [
      "Databáza, prihlásenie a súkromné úložiská médií (media-snippets, voice-messages, question-voices) bežia na infraštruktúre Supabase s časovo obmedzenými podpísanými URL adresami a prísnymi pravidlami prístupu (RLS).",
      "Pri prihlásení sa využíva Google OAuth a pre doručovanie notifikácií na Androide Firebase Cloud Messaging. Webová časť beží na platforme Vercel.",
      "Na diagnostiku chýb vo webovej a Android aplikácii používame Sentry. Hlásenia obsahujú technické údaje, napríklad verziu aplikácie a miesto chyby v kóde. Sentry nepoužívame na nahrávanie obrazovky ani rozhovorov.",
      "Pri overení živosti sníma a analyzuje selfie služba Didit. Didit dostáva náhodný identifikátor pokusu. Antidote ukladá stav overenia a identifikátor rozpracovanej relácie. Didit tieto údaje spracúva v EÚ a má pre tento postup vypnuté porovnávanie s databázou tvárí.",
      "Pri živom vyhľadávaní GIFov posiela serverová funkcia službe KLIPY iba hľadaný výraz a pseudonymný jednosmerný hash identifikátora. Vyhľadávanie hudby používa verejné vyhľadávanie skladieb (Apple iTunes) s odkazom na Spotify; inštalátor Android aktualizácií overuje nové vydania cez GitHub Releases a službu Antidote.",
    ],
  },
  {
    h: "5. Doba uchovania a vymazanie",
    p: [
      "Profilové údaje a konverzácie uchovávame len počas existencie tvojho účtu. Po ukončení rozhovoru alebo stiahnutí odpovede na spoločnú otázku pred jej odhalením už nie sú druhej strane prístupné.",
      "Po načítaní konečného výsledku, odvolaní súhlasu alebo odstránení účtu požiadame Didit o vymazanie relácie vrátane selfie. Po odvolaní súhlasu zrušíme aj stav overenej živosti. Relácie, ktoré zostanú v Didit, Didit automaticky vymaže po jednom mesiaci.",
      "Keď si účet odstrániš v Nastaveniach, funkcia zmazania účtu kaskádovo odstráni tvoj profil, zhody, správy aj nahrané hlasovky a videá.",
    ],
  },
  {
    h: "6. Tvoje práva (GDPR) a bezpečnosť",
    p: [
      "Máš právo na prístup k údajom, ich opravu, výmaz, obmedzenie spracúvania, prenosnosť údajov a právo namietať proti spracúvaniu.",
      "Máš právo podať sťažnosť dozornému orgánu — Úradu na ochranu osobných údajov SR (Hraničná 12, 820 07 Bratislava, dataprotection.gov.sk).",
      "Všetka komunikácia medzi aplikáciou a servermi je šifrovaná cez TLS/HTTPS a prístup k súkromným médiám je viazaný na autorizáciu používateľa.",
    ],
  },
];

export const COOKIES_BODY: LegalSection[] = [
  {
    h: "Lokálne úložisko v zariadení",
    p: [
      "Antidote nepoužíva reklamné ani sledovacie cookies tretích strán. V zariadení ukladá len nevyhnutné technické údaje pre fungovanie aplikácie:",
      "Relačné prihlásenie (Supabase / Google OAuth), voľbu svetlého/tmavého vzhľadu (reson:theme), aktívny stav rozhrania v localStorage a lokálne koncepty ešte neodoslaných hlasových nahrávok v IndexedDB (antidote-voice-drafts), ktoré sa po odoslaní vymažú.",
    ],
  },
];

export const CONTACT_BODY: LegalSection[] = [
  {
    h: "Kontakt a uplatnenie práv GDPR",
    p: [
      "Pre otázky, žiadosti o prístup či výmaz údajov a podnety k ochrane súkromia nám napíš na: hello@antidote.app",
      "Žiadosti vybavujeme bez zbytočného odkladu, najneskôr do 30 dní podľa GDPR.",
    ],
  },
  {
    h: "Bezpečnostné incidenty a nahlasovanie",
    p: [
      "Ak narazíš na bezpečnostnú zraniteľnosť alebo technický problém, kontaktuj nás na: security@antidote.app",
      "Nevhodné správanie používateľa môžeš nahlásiť priamo v rozhovore cez menu možností, alebo svoj účet kedykoľvek odstrániť v Nastaveniach.",
    ],
  },
];

const TERMS_BODY_CS: LegalSection[] = [
  {
    h: "1. O službě a věková hranice",
    p: [
      "Antidote je slovenská seznamovací aplikace bez swipování. Lidi spojuje na základě životních priorit, odpovědí na profilové otázky, oblíbené skladby a společné otázky na začátku rozhovoru.",
      "Aplikace je určena výhradně osobám od 18 let. Používáním Antidote potvrzuješ, že ti je nejméně 18 let, jsi způsobilý/á k právním úkonům a uvádíš o sobě pravdivé údaje.",
    ],
  },
  {
    h: "2. Pravidla chování",
    p: [
      "Zavazuješ se nepoužívat aplikaci k obtěžování, spamu, podvodům, propagaci nenávisti, vydávání se za jinou osobu ani k nevyžádaným komerčním nabídkám.",
      "Registrace probíhá přes účet Google. Přihlášení přes Google nepotvrzuje totožnost osoby.",
    ],
  },
  {
    h: "3. Hlasovky, videomomenty a komunikace",
    p: [
      "Na začátku nového spojení si oba účastníci nejdříve odpovědí na společnou otázku; odpovědi se navzájem zobrazí až poté, co odpovědí oba. Před odhalením můžeš svou odpověď vzít zpět.",
      "Dobrovolné 3sekundové videomomenty se druhé osobě zpřístupní pouze tehdy, pokud se sdílením profilových videí výslovně souhlasíte oba. Ukončený nebo nahlášený rozhovor se už v aplikaci neotevře.",
      "Zakazuje se nahrávat či sdílet obsah, který je nezákonný, urážlivý, sexuálně explicitní bez souhlasu druhé strany nebo porušuje autorská či osobnostní práva třetích osob.",
    ],
  },
  {
    h: "4. Smazání a ukončení účtu",
    p: [
      "Účet můžeš kdykoli trvale smazat přímo v sekci Nastavení. Vymazáním účtu se odstraní tvůj profil, konverzace i soukromé hlasové a video soubory.",
      "Vyhrazujeme si právo omezit nebo ukončit účet, který porušuje tyto podmínky nebo ohrožuje bezpečnost ostatních uživatelů.",
    ],
  },
  {
    h: "5. Odpovědnost a osobní setkání",
    p: [
      'Aplikace je poskytována „tak, jak je". Snažíme se o její spolehlivost a dostupnost, ale neodpovídáme za chování uživatelů ani za rozhodnutí přijatá mimo aplikaci.',
      "Při případném osobním setkání mimo aplikaci dbej na vlastní bezpečnost a obezřetnost.",
    ],
  },
  {
    h: "6. Změny podmínek",
    p: [
      "Tyto podmínky můžeme aktualizovat při změnách funkcí aplikace nebo právních předpisů. O podstatných změnách tě informujeme v aplikaci.",
    ],
  },
];

const TERMS_BODY_EN: LegalSection[] = [
  {
    h: "1. About the service and age limit",
    p: [
      "Antidote is a Slovak dating app without swiping. It connects people through life priorities, profile answers, a favorite song, and a shared question at the start of each conversation.",
      "The app is strictly for people aged 18 and older. By using Antidote, you confirm that you are at least 18 years old, legally competent, and provide truthful information about yourself.",
    ],
  },
  {
    h: "2. Community rules",
    p: [
      "You agree not to use the app for harassment, spam, fraud, hate speech, impersonation, or unsolicited commercial offers.",
      "Sign-in uses your Google account. Signing in with Google does not verify a person's real-world identity.",
    ],
  },
  {
    h: "3. Voice notes, video moments, and communication",
    p: [
      "At the start of a new match, both people answer a shared question first; answers reveal only once both have replied. Before reveal, you can withdraw your answer.",
      "Optional 3-second video moments are unlocked for the other person only when both of you explicitly consent to share profile videos. A closed or reported conversation can no longer be reopened in the app.",
      "Uploading or sharing unlawful, abusive, non-consensual sexually explicit content, or material infringing third-party copyrights or privacy rights is prohibited.",
    ],
  },
  {
    h: "4. Account deletion and termination",
    p: [
      "You can permanently delete your account anytime in Settings. Deleting your account removes your profile, conversations, and private voice and video files.",
      "We reserve the right to restrict or terminate accounts that violate these terms or threaten other users' safety.",
    ],
  },
  {
    h: "5. Liability and offline meetings",
    p: [
      'The app is provided "as is". We strive for reliability and availability, but we are not responsible for user behavior or decisions made outside the app.',
      "If you meet someone in person, please prioritize your personal safety and caution.",
    ],
  },
  {
    h: "6. Changes to these terms",
    p: [
      "We may update these terms as app features or legal requirements change. We will notify you in the app about material changes.",
    ],
  },
];

const PRIVACY_BODY_CS: LegalSection[] = [
  {
    h: "1. Správce údajů (GDPR)",
    p: [
      "Správcem služby Antidote je tým vývojářů působící ve Slovenské republice. Osobní údaje zpracováváme v souladu s Nařízením (EU) 2016/679 (GDPR) a zákonem č. 18/2018 Z. z. o ochraně osobních údajů.",
    ],
  },
  {
    h: "2. Jaké údaje zpracováváme",
    p: [
      "Přihlášení a profil: údaje z přihlášení přes Google (e-mailová adresa a identifikátor účtu), křestní jméno nebo přezdívka, datum narození (pro kontrolu věku 18+), pohlaví, orientace, město a volitelná přibližná poloha pro výpočet vzdálenosti v km.",
      "Obsah profilu a zprávy: rozdělení životních priorit, odpovědi na profilové otázky, oblíbená skladba, 3sekundová profilová videa, hlasové a textové zprávy, vybrané GIFy a odpovědi na společné otázky.",
      "Notifikace a technické údaje: token zařízení pro Android push notifikace (Firebase Cloud Messaging), předvolba soukromých náhledů notifikací bez jména či textu zprávy a nastavení vzhledu i jazyka aplikace.",
    ],
  },
  {
    h: "3. Právní základy a účely",
    p: [
      "Plnění smlouvy (čl. 6 odst. 1 písm. b) GDPR): vytvoření účtu, párování, zobrazování kompatibility, sdílení videí po vzájemném souhlasu a doručování zpráv.",
      "Souhlas (čl. 6 odst. 1 písm. a) GDPR): přístup k poloze, kameře, mikrofonu a push notifikacím v systému Android či prohlížeči, který můžeš kdykoli odvolat v nastavení zařízení.",
      "Výslovný souhlas (čl. 6 odst. 1 písm. a) a čl. 9 odst. 2 písm. a) GDPR): dobrovolné ověření živosti podle selfie. Souhlas můžeš odvolat v sekci Profil bez omezení přístupu k párování a zprávám.",
      "Oprávněný zájem (čl. 6 odst. 1 písm. f) GDPR): ochrana před zneužitím, nahlašování nevhodného chování, diagnostika chyb a technická bezpečnost služby.",
    ],
  },
  {
    h: "4. Třetí strany a ukládání dat",
    p: [
      "Databáze, přihlášení a soukromá úložiště médií (media-snippets, voice-messages, question-voices) běží na infrastruktuře Supabase s časově omezenými podepsanými URL adresami a přísnými pravidly přístupu (RLS).",
      "Pro přihlášení se využívá Google OAuth a pro doručování notifikací na Androidu Firebase Cloud Messaging. Webová část běží na platformě Vercel.",
      "Pro diagnostiku chyb ve webové a Android aplikaci používáme Sentry. Hlášení obsahují technické údaje, například verzi aplikace a místo chyby v kódu. Sentry nepoužíváme k nahrávání obrazovky ani rozhovorů.",
      "Při ověření živosti snímá a analyzuje selfie služba Didit. Didit dostává náhodný identifikátor pokusu. Antidote ukládá stav ověření a identifikátor rozpracované relace. Didit tyto údaje zpracovává v EU a má pro tento postup vypnuté porovnávání s databází tváří.",
      "Při živém vyhledávání GIFů posílá serverová funkce službě KLIPY pouze hledaný výraz a pseudonymní jednosměrný hash identifikátoru. Vyhledávání hudby používá veřejné vyhledávání skladeb (Apple iTunes) s odkazem na Spotify; instalátor Android aktualizací ověřuje nová vydání přes GitHub Releases a službu Antidote.",
    ],
  },
  {
    h: "5. Doba uchování a vymazání",
    p: [
      "Profilové údaje a konverzace uchováváme jen po dobu existence tvého účtu. Po ukončení rozhovoru nebo stažení odpovědi na společnou otázku před jejím odhalením už nejsou druhé straně přístupné.",
      "Po načtení konečného výsledku, odvolání souhlasu nebo odstranění účtu požádáme Didit o vymazání relace včetně selfie. Po odvolání souhlasu zrušíme i stav ověřené živosti. Relace, které zůstanou v Didit, Didit automaticky vymaže po jednom měsíci.",
      "Když si účet odstraníš v Nastavení, funkce smazání účtu kaskádově odstraní tvůj profil, shody, zprávy i nahrané hlasovky a videa.",
    ],
  },
  {
    h: "6. Tvá práva (GDPR) a bezpečnost",
    p: [
      "Máš právo na přístup k údajům, jejich opravu, výmaz, omezení zpracování, přenositelnost údajů a právo vznést námitku proti zpracování.",
      "Máš právo podat stížnost dozorovému úřadu — Úradu na ochranu osobných údajov SR (Hraničná 12, 820 07 Bratislava, dataprotection.gov.sk).",
      "Veškerá komunikace mezi aplikací a servery je šifrována přes TLS/HTTPS a přístup k soukromým médiím je vázán na autorizaci uživatele.",
    ],
  },
];

const PRIVACY_BODY_EN: LegalSection[] = [
  {
    h: "1. Data controller (GDPR)",
    p: [
      "Antidote is operated by a development team based in the Slovak Republic. We process personal data in accordance with Regulation (EU) 2016/679 (GDPR) and Slovak Act No. 18/2018 Coll. on Personal Data Protection.",
    ],
  },
  {
    h: "2. What data we process",
    p: [
      "Sign-in and profile: Google sign-in details (email address and account identifier), first name or nickname, date of birth (to enforce 18+ age verification), gender, orientation, city, and optional approximate location to calculate distance in km.",
      "Profile content and messages: life priority distribution, profile prompt answers, favorite song, 3-second profile videos, voice and text messages, selected GIFs, and shared question replies.",
      "Notifications and technical data: Android push notification device token (Firebase Cloud Messaging), private notification preview preference (without sender name or message text), and theme/language settings.",
    ],
  },
  {
    h: "3. Legal bases and purposes",
    p: [
      "Contract performance (Art. 6(1)(b) GDPR): account creation, matching, compatibility display, mutual-consent video sharing, and message delivery.",
      "Consent (Art. 6(1)(a) GDPR): access to location, camera, microphone, and push notifications on Android or web, which you can revoke anytime in device settings.",
      "Explicit consent (Art. 6(1)(a) and Art. 9(2)(a) GDPR): optional selfie liveness verification. You can withdraw consent in Profile without losing access to matching or messaging.",
      "Legitimate interest (Art. 6(1)(f) GDPR): abuse prevention, reporting inappropriate behavior, error diagnostics, and technical security.",
    ],
  },
  {
    h: "4. Third parties and data storage",
    p: [
      "Database, authentication, and private media buckets (media-snippets, voice-messages, question-voices) run on Supabase with short-lived signed URLs and strict Row-Level Security (RLS).",
      "Google OAuth handles sign-in and Firebase Cloud Messaging delivers Android push notifications. The web app is hosted on Vercel.",
      "We use Sentry for error diagnostics on web and Android. Reports contain technical data such as app version and crash location. We never use Sentry to record screens or conversations.",
      "For optional liveness checks, Didit captures and analyzes the selfie. Didit receives a random attempt ID while Antidote stores only verification status and session ID. Didit processes data in the EU with face-database matching disabled.",
      "Live GIF search sends only the query and a pseudonymous one-way hash to KLIPY. Song search uses public Apple iTunes lookup with Spotify links; Android updates check GitHub Releases and the Antidote update service.",
    ],
  },
  {
    h: "5. Retention and deletion",
    p: [
      "We retain profile data and conversations only while your account exists. Closed conversations and withdrawn shared-question answers are no longer accessible to the other person.",
      "Once a final result is fetched, consent is withdrawn, or an account is deleted, we ask Didit to delete the session including the selfie. Withdrawing consent also clears your verified badge. Remaining sessions are deleted by Didit after one month.",
      "Deleting your account in Settings cascades removal of your profile, matches, messages, voice notes, and videos.",
    ],
  },
  {
    h: "6. Your GDPR rights and security",
    p: [
      "You have the right to access, rectify, erase, restrict processing, port your data, and object to processing.",
      "You may lodge a complaint with the Slovak Data Protection Office (Hraničná 12, 820 07 Bratislava, dataprotection.gov.sk).",
      "All traffic between the app and servers is encrypted via TLS/HTTPS, and access to private media requires user authorization.",
    ],
  },
];

const COOKIES_BODY_CS: LegalSection[] = [
  {
    h: "Lokální úložiště v zařízení",
    p: [
      "Antidote nepoužívá reklamní ani sledovací cookies třetích stran. V zařízení ukládá jen nezbytné technické údaje pro fungování aplikace:",
      "Relační přihlášení (Supabase / Google OAuth), volbu světlého/tmavého vzhledu (reson:theme) a jazyka (reson:locale), aktivní stav rozhraní a lokální koncepty neodeslaných hlasových nahrávek, které se po odeslání vymažou.",
    ],
  },
];

const COOKIES_BODY_EN: LegalSection[] = [
  {
    h: "Local device storage",
    p: [
      "Antidote does not use advertising or third-party tracking cookies. Only essential technical data is stored on your device:",
      "Session sign-in tokens (Supabase / Google OAuth), appearance (reson:theme) and language (reson:locale) preferences, active UI state, and unsent local voice recording drafts that are deleted once sent.",
    ],
  },
];

const CONTACT_BODY_CS: LegalSection[] = [
  {
    h: "Kontakt a uplatnění práv GDPR",
    p: [
      "Pro otázky, žádosti o přístup či výmaz údajů a podněty k ochraně soukromí nám napiš na: hello@antidote.app",
      "Žádosti vyřizujeme bez zbytečného odkladu, nejpozději do 30 dnů podle GDPR.",
    ],
  },
  {
    h: "Bezpečnostní incidenty a nahlašování",
    p: [
      "Pokud narazíš na bezpečnostní zranitelnost nebo technický problém, kontaktuj nás na: security@antidote.app",
      "Nevhodné chování uživatele můžeš nahlásit přímo v rozhovoru přes menu možností, nebo svůj účet kdykoli odstranit v Nastavení.",
    ],
  },
];

const CONTACT_BODY_EN: LegalSection[] = [
  {
    h: "Contact and GDPR requests",
    p: [
      "For questions, data access or erasure requests, and privacy inquiries, email us at: hello@antidote.app",
      "We respond without undue delay, within 30 days under GDPR.",
    ],
  },
  {
    h: "Security incidents and reporting",
    p: [
      "If you spot a security vulnerability or technical issue, contact us at: security@antidote.app",
      "You can report inappropriate behavior directly inside a conversation menu, or delete your account anytime in Settings.",
    ],
  },
];

export function getLegalContent(
  doc: LegalDocKey,
  locale: AppLocale = "sk",
): { title: string; body: LegalSection[] } {
  switch (doc) {
    case "terms":
      return {
        title: pickLocaleText(locale, "Podmienky používania", "Podmínky používání", "Terms of use"),
        body: pickLocaleText(locale, TERMS_BODY, TERMS_BODY_CS, TERMS_BODY_EN),
      };
    case "cookies":
      return {
        title: pickLocaleText(
          locale,
          "Cookies a úložisko",
          "Cookies a úložiště",
          "Cookies & storage",
        ),
        body: pickLocaleText(locale, COOKIES_BODY, COOKIES_BODY_CS, COOKIES_BODY_EN),
      };
    case "contact":
      return {
        title: pickLocaleText(
          locale,
          "Kontakt a podpora",
          "Kontakt a podpora",
          "Contact & support",
        ),
        body: pickLocaleText(locale, CONTACT_BODY, CONTACT_BODY_CS, CONTACT_BODY_EN),
      };
    case "privacy":
    default:
      return {
        title: pickLocaleText(locale, "Ochrana súkromia", "Ochrana soukromí", "Privacy policy"),
        body: pickLocaleText(locale, PRIVACY_BODY, PRIVACY_BODY_CS, PRIVACY_BODY_EN),
      };
  }
}
