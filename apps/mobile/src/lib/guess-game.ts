import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { pickLocaleText, type AppLocale } from "@antidote/shared";
import { useAppLocale } from "./locale-context";
import { supabase } from "./supabase";

type Phase = "idle" | "sent" | "invited" | "play" | "waiting" | "done";
export type Game = {
  phase: Phase;
  round: number;
  tier: number;
  suggest: boolean;
  own: string | null;
  other: string | null;
};
type Action = "invite" | "accept" | "decline" | "dismiss" | "submit" | "cancel";

// The order is part of the shared round format. Keep it stable across app updates.
const decks = [
  [
    ["Máme voľnú sobotu. Kam ideme?", "Na hory", "Do mesta"],
    ["Čo si dáš o polnoci?", "Hranolky", "Zmrzlinu"],
    ["V aute máš na starosti…", "Hudbu", "Navigáciu"],
    ["Kvôli čomu si privstaneš?", "Hmlu nad lesom", "More za úsvitu"],
    ["Kam si sadneš v kine?", "Do stredu", "Úplne dozadu"],
    ["Prší. Čo teraz?", "Von do dažďa", "Pod deku"],
  ],
  [
    ["Ako najlepšie vypneš?", "V tichu", "Medzi ľuďmi"],
    ["Ako cestuješ?", "S plánom", "Podľa nálady"],
    ["Kedy máš najviac energie?", "Skoro ráno", "Neskoro večer"],
    ["Dobrú správu radšej…", "Zavolám hneď", "Poviem osobne"],
    ["Čo ti ide prirodzenejšie?", "Začať rozhovor", "Počúvať"],
    ["Čo ťa viac poteší?", "Prekvapenie", "Spoločný plán"],
  ],
  [
    ["Čo ti skôr zlepší zlý deň?", "Objatie", "Čas pre seba"],
    ["Čo má pre teba väčšiu cenu?", "Ručne písaný list", "Spoločný výlet"],
    ["Po nezhode potrebujem…", "Hneď sa porozprávať", "Chvíľu na rozmyslenie"],
    ["Čím skôr prejavíš náklonnosť?", "Slovami", "Drobnou pomocou"],
    ["Čo si skôr zapamätáš?", "Prvý rozhovor", "Prvý dotyk"],
    ["Ideálne rande sa končí…", "Prechádzkou", "Tancom"],
  ],
  [
    ["Kde si vieš predstaviť domov?", "Pri lese", "V centre mesta"],
    ["Na čo by sme si šetrili?", "Na bývanie", "Na cestovanie"],
    ["Akú tradíciu by sme si zaviedli?", "Nedeľné raňajky", "Piatkové rande"],
    ["Čo ťa láka skúsiť vo dvojici?", "Žiť v zahraničí", "Vytvoriť niečo vlastné"],
    ["Čo by mal mať náš domov?", "Veľký stôl pre hostí", "Tichú záhradu"],
    ["Čo si predstavíš o desať rokov?", "Pevné korene", "Nové začiatky"],
  ],
];

const decksCs = [
  [
    ["Máme volnou sobotu. Kam jdeme?", "Na hory", "Do města"],
    ["Co si dáš o půlnoci?", "Hranolky", "Zmrzlinu"],
    ["V autě máš na starosti…", "Hudbu", "Navigaci"],
    ["Kvůli čemu si přivstaneš?", "Mlhám nad lesem", "Moři za úsvitu"],
    ["Kam si sedneš v kině?", "Do středu", "Úplně dozadu"],
    ["Prší. Co teď?", "Ven do deště", "Pod deku"],
  ],
  [
    ["Jak nejlíp vypneš?", "V tichu", "Mezi lidmi"],
    ["Jak cestuješ?", "S plánem", "Podle nálady"],
    ["Kdy máš nejvíc energie?", "Brzy ráno", "Pozdě večer"],
    ["Dobrou zprávu radši…", "Zavolám hned", "Řeknu osobně"],
    ["Co ti jde přirozeněji?", "Začít rozhovor", "Poslouchat"],
    ["Co tě víc potěší?", "Překvapení", "Společný plán"],
  ],
  [
    ["Co ti dřív zlepší špatný den?", "Objetí", "Čas pro sebe"],
    ["Co má pro tebe větší cenu?", "Ručně psaný dopis", "Společný výlet"],
    ["Po neshodě potřebuju…", "Hned si promluvit", "Chvíli na rozmyšlenou"],
    ["Čím spíš projevíš náklonnost?", "Slovy", "Drobnou pomocí"],
    ["Co si spíš zapamatuješ?", "První rozhovor", "První dotek"],
    ["Ideální rande končí…", "Procházkou", "Tancem"],
  ],
  [
    ["Kde si umíš představit domov?", "U lesa", "V centru města"],
    ["Na co bychom si šetřili?", "Na bydlení", "Na cestování"],
    ["Jakou tradici bychom si zavedli?", "Nedělní snídaně", "Páteční rande"],
    ["Co tě láká zkusit ve dvojici?", "Žít v zahraničí", "Vytvořit něco vlastního"],
    ["Co by měl mít náš domov?", "Velký stůl pro hosty", "Tichou zahradu"],
    ["Co si představíš za deset let?", "Pevné kořeny", "Nové začátky"],
  ],
];

const decksEn = [
  [
    ["We have a free Saturday. Where to?", "Mountains", "City"],
    ["Midnight snack?", "Fries", "Ice cream"],
    ["In the car, you handle…", "Music", "Navigation"],
    ["What's worth waking up early for?", "Mist over the woods", "Sea at dawn"],
    ["Where do you sit at the movies?", "Middle", "Back row"],
    ["It's raining. Now what?", "Out in the rain", "Under a blanket"],
  ],
  [
    ["How do you recharge best?", "In silence", "With people"],
    ["How do you travel?", "With a plan", "By mood"],
    ["When is your energy highest?", "Early morning", "Late night"],
    ["Good news — you'd rather…", "Call right away", "Tell in person"],
    ["What comes more naturally?", "Starting a chat", "Listening"],
    ["What makes you happier?", "A surprise", "A shared plan"],
  ],
  [
    ["What fixes a bad day faster?", "A hug", "Alone time"],
    ["What means more to you?", "A handwritten letter", "A trip together"],
    ["After a disagreement, I need…", "To talk right away", "Time to think"],
    ["How do you show affection?", "With words", "Small favors"],
    ["What do you remember first?", "First conversation", "First touch"],
    ["An ideal date ends with…", "A walk", "Dancing"],
  ],
  [
    ["Where do you picture home?", "By the forest", "In the city center"],
    ["What would we save up for?", "A home", "Travel"],
    ["Which tradition would we start?", "Sunday breakfast", "Friday date night"],
    ["What excites you to try together?", "Living abroad", "Building something ours"],
    ["What should our home have?", "A big table for guests", "A quiet garden"],
    ["What do you picture in 10 years?", "Deep roots", "Fresh starts"],
  ],
];

export function dilemmas(game: Game, locale: AppLocale = "sk") {
  const source = locale === "cs" ? decksCs : locale === "en" ? decksEn : decks;
  const deck = source[game.tier];
  return [0, 1, 2].map((i) => deck[((game.round - 1) * 3 + i) % deck.length]);
}

export function useGuessGame(matchId: string, userId: string, enabled: boolean) {
  const client = useQueryClient();
  const { locale } = useAppLocale();
  const [draft, setDraft] = useState({ round: 0, bits: "" });
  const queryKey = ["guess-game", matchId, userId];
  async function request(action: Action | "read", round = 0, picks?: string): Promise<Game> {
    const { data, error } = await supabase.rpc("guess_game", {
      p_match_id: matchId,
      p_action: action,
      p_round: round,
      p_picks: picks ?? null,
    });
    if (error || !data?.phase) {
      throw new Error(
        pickLocaleText(
          locale,
          "Hra nie je dostupná",
          "Hra není dostupná",
          "Game is unavailable",
        ),
      );
    }
    return data;
  }
  const query = useQuery({
    queryKey,
    queryFn: () => request("read"),
    enabled,
    retry: false,
    refetchInterval: ({ state }) =>
      !enabled
        ? false
        : state.error
          ? 60000
          : ["waiting", "sent", "play", "invited"].includes(state.data?.phase ?? "")
            ? 5000
            : 20000,
  });
  const mutation = useMutation({
    mutationFn: ({ action, picks }: { action: Action; picks?: string }) =>
      request(action, query.data?.round, picks),
    onSuccess: async (game) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, game);
    },
    onError: () => void query.refetch(),
  });
  return {
    game: query.data,
    bits: draft.round === query.data?.round ? draft.bits : "",
    setBits: (bits: string) => setDraft({ round: query.data?.round ?? 0, bits }),
    refresh: query.refetch,
    failed: query.isError || mutation.isError,
    busy: mutation.isPending,
    act: (action: Action, picks?: string) => mutation.mutate({ action, picks }),
  };
}
