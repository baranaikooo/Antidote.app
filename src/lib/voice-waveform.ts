/** Generates a stable visual bar pattern when encoded audio peaks are unavailable. */
export function buildDeterministicWaveform(seed: string, barCount = 24, weight = 0): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Array.from({ length: barCount }, (_, idx) => {
    const wave = Math.abs(Math.sin((idx + 1) * 0.65 + weight * 0.4 + (hash % 17)));
    const detail = ((hash >>> (idx % 16)) & 7) / 14;
    return Math.min(1, Math.max(0.18, wave * 0.68 + detail * 0.32));
  });
}

let decodeQueue: Promise<void> = Promise.resolve();

/** Decodes waveform peaks and exact duration from an audio URL without exhausting AudioContext slots. */
export async function decodeAudioWaveform(
  url: string,
  barCount = 24,
  signal?: AbortSignal,
): Promise<{ peaks: number[]; duration: number } | null> {
  const AudioContextClass =
    typeof window !== "undefined"
      ? window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;
  if (!AudioContextClass) return null;

  let raw: ArrayBuffer;
  try {
    const response = await fetch(url, { signal });
    if (!response.ok || signal?.aborted) return null;
    raw = await response.arrayBuffer();
  } catch {
    return null;
  }
  if (signal?.aborted) return null;

  const run = async (): Promise<{ peaks: number[]; duration: number } | null> => {
    if (signal?.aborted) return null;
    const context = new AudioContextClass();
    try {
      const buffer = await context.decodeAudioData(raw);
      if (signal?.aborted) return null;
      const samples = buffer.getChannelData(0);
      const rawPeaks = Array.from({ length: barCount }, (_, index) => {
        const start = Math.floor((index * samples.length) / barCount);
        const end = Math.floor(((index + 1) * samples.length) / barCount);
        let peak = 0;
        for (let i = start; i < end; i++) peak = Math.max(peak, Math.abs(samples[i]));
        return peak;
      });
      const maximum = Math.max(0.08, ...rawPeaks);
      return {
        peaks: rawPeaks.map((peak) => Math.max(0.16, peak / maximum)),
        duration: Number.isFinite(buffer.duration) ? buffer.duration : 0,
      };
    } catch {
      return null;
    } finally {
      await context.close().catch(() => {});
    }
  };

  const task = decodeQueue.then(run, run);
  decodeQueue = task.then(
    () => undefined,
    () => undefined,
  );
  return task;
}
