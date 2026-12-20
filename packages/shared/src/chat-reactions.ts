import { pickLocaleText, type AppLocale } from "./locale";

export const MESSAGE_REACTION_EMOJIS = ["❤️", "😂", "😮", "👍", "😢", "🔥"] as const;
export type MessageReactionEmoji = (typeof MESSAGE_REACTION_EMOJIS)[number];

export const CHAT_GIFS = [
  { id: "EKrFksrzxQxlb5ahiq", label: "Ahoj", cs: "Ahoj", en: "Hi" },
  { id: "MPxg9U887PS0B8XT4J", label: "Pozdrav", cs: "Pozdrav", en: "Hello" },
  { id: "Wj116ZszUZEwRIoz0j", label: "Mávanie", cs: "Mávání", en: "Wave" },
  {
    id: "9Ekme9q1d8rEImpvFu",
    label: "Prekvapená mačka",
    cs: "Překvapená kočka",
    en: "Surprised cat",
  },
  { id: "VHtuGwzaT0p9uc1Fyi", label: "Kuk", cs: "Kuk", en: "Peek" },
  { id: "SLhS4qdH5XsissZ7cV", label: "Šokovaná mačka", cs: "Šokovaná kočka", en: "Shocked cat" },
  {
    id: "TlK63ETpu0aX6eJBRu0",
    label: "Potlesk a konfety",
    cs: "Potlesk a konfety",
    en: "Applause and confetti",
  },
  { id: "l0K4m0mzkJDAIdhHW", label: "Potlesk", cs: "Potlesk", en: "Applause" },
  { id: "3o6Zt0KNPZgqZlCu6k", label: "Gratulujem", cs: "Gratuluji", en: "Congrats" },
  { id: "IdmZ0ECRI5OzJZwEpT", label: "Káva a žmurknutie", cs: "Káva a mrknutí", en: "Coffee wink" },
  { id: "S01epno8jedbadR94l", label: "Čas na kávu", cs: "Čas na kávu", en: "Coffee time" },
  { id: "l0K45fwBufXrJM2jK", label: "Rozmýšľam", cs: "Přemýšlím", en: "Thinking" },
  { id: "Y2VBz2SExrnyxRqGO1", label: "Wow", cs: "Wow", en: "Wow" },
  { id: "G4A47qhLk2r3jC7eSu", label: "Popcorn", cs: "Popcorn", en: "Popcorn" },
  { id: "G5MDBwmdTrVMpuRJix", label: "Ďakujem", cs: "Děkuji", en: "Thank you" },
  { id: "l0MYy2GInHvLon2jS", label: "Milé poďakovanie", cs: "Milé poděkování", en: "Sweet thanks" },
  { id: "l0HlU58VINoTOW6Fa", label: "Tanec od radosti", cs: "Tanec radostí", en: "Happy dance" },
  { id: "l2QDYGQQKKNGq6mhq", label: "Srdiečko", cs: "Srdíčko", en: "Heart" },
  { id: "XwEDiXDF4R6LLtyTFR", label: "Vďaka", cs: "Díky", en: "Thanks" },
  { id: "3ohs7Qa1M9DxGaI94A", label: "Tancujúca mačka", cs: "Tančící kočka", en: "Dancing cat" },
  { id: "QVvJOcVF7vxhOcL2N9", label: "Tancujúca kačka", cs: "Tančící kachna", en: "Dancing duck" },
  {
    id: "Yle9Yz9izeVRyiwavn",
    label: "Objatie na diaľku",
    cs: "Objetí na dálku",
    en: "Virtual hug",
  },
  {
    id: "bnOIY81AEMa4llyfFI",
    label: "Tancujúca lienka",
    cs: "Tančící beruška",
    en: "Dancing ladybug",
  },
  { id: "JRQeedL8rzLlSvimz9", label: "Mačacie trio", cs: "Kočičí trio", en: "Cat trio" },
] as const;

export type ChatGif = { url: string; previewUrl: string; label: string };
const KLIPY_GIF = /^https:\/\/static[.]klipy[.]com\/ii\/[A-Za-z0-9/_-]+[.]gif$/;

export const FEATURED_GIFS: ChatGif[] = CHAT_GIFS.map(({ id, label }) => ({
  url: `https://media.giphy.com/media/${id}/200w.gif`,
  previewUrl: `https://media.giphy.com/media/${id}/200w_s.gif`,
  label,
}));

export function getFeaturedGifs(locale: AppLocale = "sk"): ChatGif[] {
  return CHAT_GIFS.map(({ id, label, cs, en }) => ({
    url: `https://media.giphy.com/media/${id}/200w.gif`,
    previewUrl: `https://media.giphy.com/media/${id}/200w_s.gif`,
    label: pickLocaleText(locale, label, cs, en),
  }));
}

const approvedGifs = new Map(FEATURED_GIFS.map((gif) => [gif.url, gif]));

export function isKlipyGif(url: unknown): url is string {
  return typeof url === "string" && url.length <= 512 && KLIPY_GIF.test(url);
}

export function readChatGif(url?: string | null, locale: AppLocale = "sk") {
  if (!url) return undefined;
  const gif = approvedGifs.get(url);
  const localized = gif ? getFeaturedGifs(locale).find((item) => item.url === url) : undefined;
  return gif || isKlipyGif(url)
    ? { kind: "gif" as const, url, label: localized?.label ?? gif?.label ?? "GIF" }
    : undefined;
}

export function matchFeaturedGifs(query: string, locale: AppLocale = "sk") {
  const normalize = (value: string) =>
    value
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase();
  const words = normalize(query).split(/\s+/).filter(Boolean);
  return getFeaturedGifs(locale).filter(({ label }) =>
    words.every((word) => normalize(label).includes(word)),
  );
}
