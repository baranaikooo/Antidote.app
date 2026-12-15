import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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

export function dilemmas(game: Game) {
  const deck = decks[game.tier];
  return [0, 1, 2].map((i) => deck[((game.round - 1) * 3 + i) % deck.length]);
}

export function useGuessGame(matchId: string, userId: string, enabled: boolean) {
  const client = useQueryClient();
  const [draft, setDraft] = useState({ round: 0, bits: "" });
  const queryKey = ["guess-game", matchId, userId];
  async function request(action: Action | "read", round = 0, picks?: string): Promise<Game> {
    const { data, error } = await supabase.rpc("guess_game", {
      p_match_id: matchId,
      p_action: action,
      p_round: round,
      p_picks: picks ?? null,
    });
    if (error || !data?.phase) throw new Error("Hra nie je dostupná");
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
