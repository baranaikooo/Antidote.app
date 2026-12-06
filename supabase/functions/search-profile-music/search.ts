const SPOTIFY_TRACK_PATTERN =
  /(?:https?:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/|spotify:track:)([A-Za-z0-9]{10,40})/i;
const ALLOWED_ARTWORK_PATTERN =
  /^https:\/\/(?:[a-z0-9-]+\.)?(?:mzstatic\.com|spotifycdn\.com|scdn\.co)\/\S+$/i;
const ALLOWED_PREVIEW_PATTERN = /^https:\/\/audio-ssl\.itunes\.apple\.com\/\S+$/i;

const NOISE_PATTERN =
  /\b(?:live|cover|karaoke|tribute|originally performed by|originally by|made popular by|backing version|backing track|lullaby|instrumental|sped up|slowed|reverb|nightcore|ringtone|club edit|hardstyle|lofi|8d|acoustic(?:\s+version)?|piano version|8-bit|16-bit|emulation|soundalike|orchestra|string quartet|remix)\b|カラオケ|原曲歌手/i;
const HARD_NOISE_PATTERN =
  /\b(?:cover|karaoke|tribute|originally performed by|originally by|made popular by|backing version|backing track|lullaby|nightcore|ringtone|8d|8-bit|16-bit|emulation|soundalike|orchestra|string quartet)\b|カラオケ|原曲歌手/i;
const STOP_TOKENS = new Set(["feat", "ft", "featuring", "vs", "x"]);

export type ItunesTrack = {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
};

export type DeezerTrack = {
  id?: number;
  title?: string;
  title_short?: string;
  rank?: number;
  artist?: { name?: string };
  album?: { title?: string };
};

export type MusicResult = {
  id: string;
  title: string;
  artist: string;
  artworkUrl: string | null;
  previewUrl: string | null;
  spotifyUrl: string;
};

export type FetchLike = typeof fetch;

export function sanitizeArtwork(url: unknown): string | null {
  if (typeof url !== "string" || url.length > 400) return null;
  const trimmed = url.trim();
  if (!ALLOWED_ARTWORK_PATTERN.test(trimmed)) return null;
  return trimmed.replace("/100x100bb.jpg", "/300x300bb.jpg");
}

export function sanitizePreview(url: unknown): string | null {
  if (typeof url !== "string" || url.length > 400) return null;
  const trimmed = url.trim();
  return ALLOWED_PREVIEW_PATTERN.test(trimmed) ? trimmed : null;
}

export function spotifySearchUrl(artist: string, title: string): string {
  return `https://open.spotify.com/search/${encodeURIComponent(`${artist} ${title}`.trim())}`;
}

export function extractSpotifyTrackId(query: string): string | null {
  const match = query.trim().match(SPOTIFY_TRACK_PATTERN);
  return match ? match[1] : null;
}

export function foldText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function stripTitleDecorators(title: string): string {
  return title
    .replace(
      /\s*[[(](?:feat\.?|ft\.?|with|(?:(?:19|20)\d{2}\s+)?remaster(?:ed)?|explicit|deluxe|bonus|single|ep|version|edit|radio|live)[^)\]]*[\])]/gi,
      "",
    )
    .replace(/\s*[-–—]\s*(?:(?:(?:19|20)\d{2}\s+)?remaster(?:ed)?|single|ep|live|radio edit|acoustic).*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function primaryArtistKey(artist: string): string {
  const primary = artist.split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|\bx\b)\s*/i)[0] ?? artist;
  return foldText(primary);
}

function tokenize(value: string): string[] {
  return foldText(value)
    .split(/\s+/)
    .filter((token) => token && !STOP_TOKENS.has(token));
}

export function normalizeSearchQuery(query: string): string {
  return query
    .replace(/\s*[-–—/]+\s*/g, " ")
    .replace(/\b(?:feat\.?|ft\.?)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenMatchStrength(queryToken: string, candidateTokens: string[]): number {
  let best = 0;
  for (const cand of candidateTokens) {
    if (cand === queryToken) return 1;
    if (cand.startsWith(queryToken) || (queryToken.length >= 3 && queryToken.startsWith(cand))) {
      best = Math.max(best, 0.78);
    } else if (queryToken.length >= 3 && cand.includes(queryToken)) {
      best = Math.max(best, 0.55);
    }
  }
  return best;
}

type RankedCandidate = {
  track: MusicResult;
  score: number;
  coverage: number;
  dedupeKey: string;
};

function hasNoiseMarker(text: string): { any: boolean; hard: boolean } {
  return {
    any: NOISE_PATTERN.test(text),
    hard: HARD_NOISE_PATTERN.test(text),
  };
}

export function parseSpotifyEmbedEntity(html: string): {
  title: string;
  artists: string[];
  artworkUrl: string | null;
} | null {
  const match = html.match(/<script[^>]+id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1]) as {
      props?: {
        pageProps?: {
          state?: {
            data?: {
              entity?: {
                name?: unknown;
                title?: unknown;
                artists?: Array<{ name?: unknown }>;
                visualIdentity?: { image?: Array<{ url?: unknown }> };
              };
            };
          };
        };
      };
    };
    const entity = parsed?.props?.pageProps?.state?.data?.entity;
    if (!entity) return null;
    const rawTitle = typeof entity.name === "string" ? entity.name : entity.title;
    const title = typeof rawTitle === "string" ? rawTitle.trim().slice(0, 140) : "";
    if (!title) return null;
    const artists = Array.isArray(entity.artists)
      ? entity.artists
          .map((item) => (typeof item?.name === "string" ? item.name.trim().slice(0, 140) : ""))
          .filter(Boolean)
      : [];
    const artworkUrl = sanitizeArtwork(entity.visualIdentity?.image?.[0]?.url);
    return { title, artists, artworkUrl };
  } catch {
    return null;
  }
}

export async function searchItunes(
  term: string,
  limit = 25,
  country = "SK",
  fetchFn: FetchLike = fetch,
): Promise<ItunesTrack[]> {
  const url = new URL("https://itunes.apple.com/search");
  url.search = new URLSearchParams({
    term,
    media: "music",
    entity: "song",
    limit: String(limit),
    country,
  }).toString();
  const response = await fetchFn(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) return [];
  const data = await response.json().catch(() => null);
  return Array.isArray(data?.results) ? (data.results as ItunesTrack[]) : [];
}

export async function searchDeezer(
  term: string,
  limit = 25,
  fetchFn: FetchLike = fetch,
): Promise<DeezerTrack[]> {
  const url = new URL("https://api.deezer.com/search");
  url.search = new URLSearchParams({
    q: term,
    order: "RANKING",
    limit: String(limit),
  }).toString();
  const response = await fetchFn(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) return [];
  const data = await response.json().catch(() => null);
  return Array.isArray(data?.data) ? (data.data as DeezerTrack[]) : [];
}

export function matchItunesForSpotifyTrack(
  candidates: ItunesTrack[],
  title: string,
  artists: string[],
): { artist: string | null; artworkUrl: string | null; previewUrl: string | null } {
  const targetTitleTokens = tokenize(stripTitleDecorators(title));
  const targetTitleFolded = foldText(stripTitleDecorators(title));
  const targetArtistTokens = tokenize(artists.join(" "));
  const primaryArtistFolded = artists[0] ? foldText(artists[0]) : "";

  let bestScore = -1;
  let best: ItunesTrack | null = null;

  for (const item of candidates) {
    const candTitle = typeof item.trackName === "string" ? item.trackName.trim() : "";
    const candArtist = typeof item.artistName === "string" ? item.artistName.trim() : "";
    if (!candTitle || !candArtist) continue;

    const candTitleFolded = foldText(stripTitleDecorators(candTitle));
    const candTitleTokens = tokenize(stripTitleDecorators(candTitle));
    const candArtistTokens = tokenize(candArtist);
    const candArtistFolded = primaryArtistKey(candArtist);

    const titleMatches =
      targetTitleTokens.length > 0
        ? targetTitleTokens.reduce((sum, t) => sum + tokenMatchStrength(t, candTitleTokens), 0) /
          targetTitleTokens.length
        : 0;
    if (titleMatches < 0.75) continue;

    if (targetArtistTokens.length > 0) {
      const artistOverlap = targetArtistTokens.some(
        (t) => tokenMatchStrength(t, candArtistTokens) >= 0.78,
      );
      if (!artistOverlap) continue;
    }

    let score = titleMatches * 100;
    if (candTitleFolded === targetTitleFolded) score += 30;
    if (primaryArtistFolded && candArtistFolded === primaryArtistFolded) score += 25;
    if (!NOISE_PATTERN.test(candTitle) || NOISE_PATTERN.test(title)) score += 15;
    if (sanitizePreview(item.previewUrl)) score += 10;

    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  return {
    artist: best?.artistName?.trim().slice(0, 140) || null,
    artworkUrl: sanitizeArtwork(best?.artworkUrl100),
    previewUrl: sanitizePreview(best?.previewUrl),
  };
}

export async function resolveSpotifyTrack(
  trackId: string,
  fetchFn: FetchLike = fetch,
): Promise<MusicResult | null> {
  const canonicalUrl = `https://open.spotify.com/track/${trackId}`;
  const embedUrl = `https://open.spotify.com/embed/track/${trackId}`;
  const oembedUrl = new URL("https://open.spotify.com/oembed");
  oembedUrl.searchParams.set("url", canonicalUrl);

  const [embedRes, oembedRes] = await Promise.all([
    fetchFn(embedUrl, { signal: AbortSignal.timeout(5000), redirect: "error" }).catch(() => null),
    fetchFn(oembedUrl, { signal: AbortSignal.timeout(5000), redirect: "error" }).catch(() => null),
  ]);

  const embedHtml = embedRes?.ok ? await embedRes.text().catch(() => "") : "";
  const embedInfo = embedHtml ? parseSpotifyEmbedEntity(embedHtml) : null;
  const oembed = oembedRes?.ok ? await oembedRes.json().catch(() => null) : null;

  const title =
    embedInfo?.title ||
    (typeof oembed?.title === "string" ? oembed.title.trim().slice(0, 140) : "");
  if (!title) return null;

  const artists = embedInfo?.artists ?? [];
  const searchTerm = normalizeSearchQuery(`${artists[0] ?? ""} ${stripTitleDecorators(title)}`);
  const [skCandidates, usCandidates] = await Promise.all([
    searchItunes(searchTerm, 10, "SK", fetchFn).catch(() => []),
    searchItunes(searchTerm, 10, "US", fetchFn).catch(() => []),
  ]);

  const matched = matchItunesForSpotifyTrack([...skCandidates, ...usCandidates], title, artists);
  const artist = (artists.join(", ") || matched.artist || "Spotify").slice(0, 140);

  return {
    id: `spotify:${trackId}`,
    title,
    artist,
    artworkUrl: embedInfo?.artworkUrl ?? sanitizeArtwork(oembed?.thumbnail_url) ?? matched.artworkUrl,
    previewUrl: matched.previewUrl,
    spotifyUrl: canonicalUrl,
  };
}

export function rankAndDedupeTracks({
  query,
  skTracks,
  usTracks,
  deezerTracks,
}: {
  query: string;
  skTracks: ItunesTrack[];
  usTracks: ItunesTrack[];
  deezerTracks: DeezerTrack[];
}): MusicResult[] {
  const normalizedQuery = normalizeSearchQuery(query);
  const foldedQuery = foldText(normalizedQuery);
  const queryTokens = tokenize(normalizedQuery);
  const queryWantsNoise = NOISE_PATTERN.test(foldedQuery);

  const deezerRankByKey = new Map<string, number>();
  for (const item of deezerTracks) {
    const title = typeof item.title === "string" ? item.title.trim() : "";
    const artist = typeof item.artist?.name === "string" ? item.artist.name.trim() : "";
    if (!title || !artist) continue;
    const key = `${primaryArtistKey(artist)}::${foldText(stripTitleDecorators(title))}`;
    const rank = typeof item.rank === "number" ? item.rank : 0;
    if (rank > (deezerRankByKey.get(key) ?? -1)) {
      deezerRankByKey.set(key, rank);
    }
  }

  type RawEntry = {
    id: string;
    title: string;
    artist: string;
    collection: string;
    artworkUrl: string | null;
    previewUrl: string | null;
    marketBoost: number;
    deezerRank: number;
  };

  const pool: RawEntry[] = [];
  const pushItunes = (items: ItunesTrack[], marketBoost: number) => {
    items.forEach((item, index) => {
      const title = typeof item.trackName === "string" ? item.trackName.trim().slice(0, 140) : "";
      const artist = typeof item.artistName === "string" ? item.artistName.trim().slice(0, 140) : "";
      if (!title || !artist) return;
      const key = `${primaryArtistKey(artist)}::${foldText(stripTitleDecorators(title))}`;
      pool.push({
        id: item.trackId ? `itunes:${item.trackId}` : `track:${marketBoost}:${index}:${title}`,
        title,
        artist,
        collection: typeof item.collectionName === "string" ? item.collectionName : "",
        artworkUrl: sanitizeArtwork(item.artworkUrl100),
        previewUrl: sanitizePreview(item.previewUrl),
        marketBoost,
        deezerRank: deezerRankByKey.get(key) ?? 0,
      });
    });
  };

  pushItunes(skTracks, 2);
  pushItunes(usTracks, 0);

  deezerTracks.forEach((item, index) => {
    const title = typeof item.title === "string" ? item.title.trim().slice(0, 140) : "";
    const artist = typeof item.artist?.name === "string" ? item.artist.name.trim().slice(0, 140) : "";
    if (!title || !artist) return;
    pool.push({
      id: item.id ? `deezer:${item.id}` : `deezer:${index}:${title}`,
      title,
      artist,
      collection: typeof item.album?.title === "string" ? item.album.title : "",
      artworkUrl: null,
      previewUrl: null,
      marketBoost: 0,
      deezerRank: typeof item.rank === "number" ? item.rank : 0,
    });
  });

  const ranked: RankedCandidate[] = [];

  for (const entry of pool) {
    const baseTitle = stripTitleDecorators(entry.title) || entry.title;
    const foldedTitle = foldText(entry.title);
    const foldedBaseTitle = foldText(baseTitle);
    const foldedArtist = foldText(entry.artist);
    const foldedPrimaryArtist = primaryArtistKey(entry.artist);
    const titleTokens = tokenize(entry.title);
    const artistTokens = tokenize(entry.artist);

    let matchedScore = 0;
    let matchedCount = 0;
    let titleHit = false;
    let artistHit = false;

    for (const qt of queryTokens) {
      const tStrength = tokenMatchStrength(qt, titleTokens);
      const aStrength = tokenMatchStrength(qt, artistTokens);
      const best = Math.max(tStrength, aStrength);
      if (best > 0) {
        matchedScore += best;
        matchedCount += 1;
        if (tStrength >= 0.75) titleHit = true;
        if (aStrength >= 0.75) artistHit = true;
      }
    }

    const coverage = queryTokens.length > 0 ? matchedScore / queryTokens.length : 0;
    let score = coverage * 120;

    if (queryTokens.length > 0 && matchedCount === queryTokens.length) score += 45;
    if (queryTokens.length >= 2 && titleHit && artistHit) score += 24;
    if (foldedBaseTitle === foldedQuery || foldedTitle === foldedQuery) {
      score += entry.deezerRank > 0 || queryTokens.length >= 2 ? 36 : 20;
    }
    if (foldedPrimaryArtist === foldedQuery || foldedArtist === foldedQuery) score += 32;
    if (foldedBaseTitle.startsWith(foldedQuery) || foldedPrimaryArtist.startsWith(foldedQuery)) {
      score += 14;
    }

    const noise = hasNoiseMarker(`${entry.title} ${entry.artist} ${entry.collection}`);
    if (!queryWantsNoise && noise.any) {
      score -= noise.hard ? 130 : 55;
    }

    if (entry.deezerRank > 0) {
      score += Math.min(40, Math.log10(entry.deezerRank + 1) * 6);
    }
    if (entry.artworkUrl) score += 8;
    if (entry.previewUrl) score += 8;
    score += entry.marketBoost;

    const variantSuffix = queryWantsNoise && noise.any ? ":variant" : "";
    const dedupeKey = `${foldedPrimaryArtist}::${foldedBaseTitle}${variantSuffix}`;

    ranked.push({
      track: {
        id: entry.id,
        title: entry.title,
        artist: entry.artist,
        artworkUrl: entry.artworkUrl,
        previewUrl: entry.previewUrl,
        spotifyUrl: spotifySearchUrl(entry.artist, entry.title),
      },
      score,
      coverage,
      dedupeKey,
    });
  }

  const hasFullMatch = ranked.some((item) => item.coverage >= 0.99);
  const minCoverage = hasFullMatch && queryTokens.length >= 2 ? 0.75 : 0.35;

  const hasStrongMatch = ranked.some((item) => item.coverage >= minCoverage && item.score >= 80);
  const filtered = ranked
    .filter((item) => item.coverage >= minCoverage && (!hasStrongMatch || item.score >= 45))
    .sort((a, b) => b.score - a.score);

  const deduped: MusicResult[] = [];
  const seen = new Set<string>();
  for (const item of filtered) {
    if (seen.has(item.dedupeKey)) continue;
    seen.add(item.dedupeKey);
    deduped.push(item.track);
    if (deduped.length >= 12) break;
  }

  return deduped;
}

export async function searchProfileMusicTracks(
  query: string,
  fetchFn: FetchLike = fetch,
): Promise<{ tracks: MusicResult[]; spotifyNotFound?: boolean }> {
  const spotifyTrackId = extractSpotifyTrackId(query);
  if (spotifyTrackId) {
    const track = await resolveSpotifyTrack(spotifyTrackId, fetchFn);
    if (!track) return { tracks: [], spotifyNotFound: true };
    return { tracks: [track] };
  }

  const normalizedQuery = normalizeSearchQuery(query);
  if (normalizedQuery.length < 2) return { tracks: [] };

  const [skTracks, usTracks, deezerTracks] = await Promise.all([
    searchItunes(normalizedQuery, 25, "SK", fetchFn).catch(() => []),
    searchItunes(normalizedQuery, 25, "US", fetchFn).catch(() => []),
    searchDeezer(normalizedQuery, 25, fetchFn).catch(() => []),
  ]);

  let tracks = rankAndDedupeTracks({
    query: normalizedQuery,
    skTracks,
    usTracks,
    deezerTracks,
  });

  // If the top ranked match came from Deezer without iTunes artwork/preview, do one targeted
  // iTunes lookup using its canonical artist + title so artwork and preview stay populated.
  const missingMedia = tracks.filter((t) => t.id.startsWith("deezer:")).slice(0, 5);
  if (missingMedia.length > 0) {
    const extraLookups = await Promise.all(
      missingMedia.map((t) =>
        Promise.all([
          searchItunes(`${t.artist} ${stripTitleDecorators(t.title)}`, 5, "SK", fetchFn).catch(() => []),
          searchItunes(`${t.artist} ${stripTitleDecorators(t.title)}`, 5, "US", fetchFn).catch(() => []),
        ]),
      ),
    );
    const extraItunes = extraLookups.flat(2);
    if (extraItunes.length > 0) {
      tracks = rankAndDedupeTracks({
        query: normalizedQuery,
        skTracks: [...skTracks, ...extraItunes],
        usTracks,
        deezerTracks,
      });
    }
  }

  return { tracks };
}
