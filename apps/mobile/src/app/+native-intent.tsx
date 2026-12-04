export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    const url = new URL(path);
    if (url.protocol === "antidote:" && url.host === "auth") return "/";
  } catch {
    // Expo Router can also pass a relative route.
  }
  return path;
}
