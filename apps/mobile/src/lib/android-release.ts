export type AndroidRelease = { code: number; name: string };

export function newerAndroidRelease(
  value: unknown,
  installedBuild: string | null,
): AndroidRelease | null {
  if (
    !installedBuild ||
    !/^[1-9]\d*$/.test(installedBuild) ||
    !Number.isSafeInteger(Number(installedBuild))
  ) {
    throw new Error("Android build version is unavailable");
  }
  if (
    !value ||
    typeof value !== "object" ||
    !("code" in value) ||
    !("name" in value) ||
    typeof value.code !== "number" ||
    !Number.isSafeInteger(value.code) ||
    value.code <= 0 ||
    typeof value.name !== "string" ||
    !/^\d+\.\d+\.\d+$/.test(value.name)
  ) {
    throw new Error("Invalid Android release response");
  }
  return value.code > Number(installedBuild) ? { code: value.code, name: value.name } : null;
}

export async function fetchAndroidRelease(
  installedBuild: string | null,
): Promise<AndroidRelease | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch("https://antidotes.software/api/android-update", {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Android update check failed: ${response.status}`);
    return newerAndroidRelease(await response.json(), installedBuild);
  } finally {
    clearTimeout(timeout);
  }
}

export function androidReleaseDownloadUrl(release: AndroidRelease): string {
  return `https://github.com/baranaikooo/Antidote.app/releases/download/v${release.name}/Antidote-v${release.name}.apk`;
}
