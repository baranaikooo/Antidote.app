import { pickLocaleText, type AppLocale } from "@antidote/shared";

export const SNIPPET_SECONDS = 3;
// Start short clips early while buffering the rest of the loop.
export const SNIPPET_BUFFER = {
  minBufferForPlayback: 0.35,
  preferredForwardBufferDuration: SNIPPET_SECONDS,
};
export const SNIPPET_MAX_BYTES = 30 * 1024 * 1024;
export const SNIPPET_SIZE_MESSAGE = "Video je príliš veľké. Maximálny limit je 30 MB.";

export function getSnippetSizeMessage(locale: AppLocale = "sk") {
  return pickLocaleText(
    locale,
    SNIPPET_SIZE_MESSAGE,
    "Video je příliš velké. Maximální limit je 30 MB.",
    "Video is too large. The maximum limit is 30 MB.",
  );
}

export function stableVideoKey(url: string): string {
  const queryStart = url.indexOf("?");
  if (queryStart === -1) return url;
  const query = url.slice(queryStart + 1);
  return /(^|&)token=/.test(query) ? url.slice(0, queryStart) : url;
}

export function toCachedVideoSource(url: string): string | { uri: string; useCaching: boolean } {
  return /^https?:\/\//i.test(url) ? { uri: url, useCaching: true } : url;
}
