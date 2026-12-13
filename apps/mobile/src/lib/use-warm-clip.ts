import { useEffect } from "react";
import { createVideoPlayer } from "expo-video";
import { SNIPPET_BUFFER, toCachedVideoSource } from "./snippet-video-limits";

export function useWarmClip(url?: string) {
  useEffect(() => {
    if (!url || !/^https?:\/\//i.test(url)) return;
    // Prime the native cache without playing audio or keeping a decoder alive.
    const player = createVideoPlayer(toCachedVideoSource(url));
    player.muted = true;
    player.bufferOptions = { ...SNIPPET_BUFFER, preferredForwardBufferDuration: 0.75 };
    let released = false;
    const release = () => {
      if (!released) player.release();
      released = true;
    };
    const timeout = setTimeout(release, 5000);
    return () => {
      clearTimeout(timeout);
      release();
    };
  }, [url]);
}
