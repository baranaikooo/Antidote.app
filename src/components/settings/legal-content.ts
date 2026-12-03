export type LegalSection = { h: string; p: string[] };

export const TERMS_BODY: LegalSection[] = [
  {
    h: "1. O službe a veková hranica",
    p: [
      "Antidote je slovenská zoznamovacia aplikácia bez swipovania. Ľudí spája na základe životných priorít, odpovedí na profilové otázky, voliteľnej 10-sekundovej hlasovej vizitky, obľúbenej skladby a spoločnej otázky na začiatku rozhovoru.",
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
      "Obsah profilu a správy: rozdelenie životných priorít, odpovede na profilové otázky, obľúbená skladba, voliteľná hlasová vizitka (do 10 s), 3-sekundové profilové videá, hlasové a textové správy, vybrané GIFy a odpovede na spoločné otázky.",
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
      "Databáza, prihlásenie a súkromné úložiská médií (media-snippets, voice-messages, question-voices, voice-intros) bežia na infraštruktúre Supabase s časovo obmedzenými podpísanými URL adresami a prísnymi pravidlami prístupu (RLS).",
      "Pri prihlásení sa využíva Google OAuth a pre doručovanie notifikácií na Androide Firebase Cloud Messaging. Webová časť beží na platforme Vercel.",
      "Na diagnostiku chýb vo webovej a Android aplikácii používame Sentry. Hlásenia obsahujú technické údaje, napríklad verziu aplikácie a miesto chyby v kóde. Sentry nepoužívame na nahrávanie obrazovky ani rozhovorov.",
      "Pri overení živosti sníma a analyzuje selfie služba Didit. Didit dostáva náhodný identifikátor pokusu. Antidote ukladá stav overenia a identifikátor rozpracovanej relácie. Didit tieto údaje spracúva v EÚ a má pre tento postup vypnuté porovnávanie s databázou tvárí.",
      "Pri živom vyhľadávaní GIFov posiela serverová funkcia službe KLIPY iba hľadaný výraz a pseudonymný jednosmerný hash identifikátora. Vyhľadávanie hudby používa verejné vyhľadávanie skladieb (Apple iTunes) s odkazom na Spotify; inštalátor Android aktualizácií overuje nové vydania cez GitHub Releases a antidotesk.vercel.app.",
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
