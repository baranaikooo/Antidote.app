import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { createVideoPlayer } from "expo-video";
import { Platform } from "react-native";
import { SNIPPET_MAX_BYTES, SNIPPET_SECONDS, SNIPPET_SIZE_MESSAGE } from "./snippet-video-limits";

const MAX_DURATION_MS = SNIPPET_SECONDS * 1000 + 500;

async function readDurationMs(uri: string): Promise<number> {
  const failure = new Error("Nepodarilo sa overiť dĺžku videa. Skús vybrať iný klip.");
  if (Platform.OS === "web") {
    const video = document.createElement("video");
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      return await new Promise<number>((resolve, reject) => {
        timeout = setTimeout(() => reject(failure), 5000);
        video.onloadedmetadata = () => resolve(video.duration * 1000);
        video.onerror = () => reject(failure);
        video.preload = "metadata";
        video.src = uri;
      });
    } finally {
      clearTimeout(timeout);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute("src");
      video.load();
    }
  }

  const player = createVideoPlayer(null);
  try {
    return await new Promise<number>((resolve, reject) => {
      let settled = false;
      const timeout = setTimeout(() => finish(() => reject(failure)), 5000);
      const loaded = player.addListener("sourceLoad", ({ duration }) =>
        finish(() => resolve(duration * 1000)),
      );
      const status = player.addListener("statusChange", ({ status }) => {
        if (status === "error") finish(() => reject(failure));
      });
      function finish(settle: () => void) {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        loaded.remove();
        status.remove();
        settle();
      }
      void player.replaceAsync(uri).catch(() => finish(() => reject(failure)));
    });
  } finally {
    player.release();
  }
}

export async function pickSnippetVideo(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["videos"],
    videoExportPreset: ImagePicker.VideoExportPreset.Passthrough,
    shouldDownloadFromNetwork: true,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset) return null;
  const bytes =
    asset.fileSize ?? (Platform.OS === "web" ? asset.file?.size : new File(asset.uri).size);
  if (bytes != null && bytes > SNIPPET_MAX_BYTES) throw new Error(SNIPPET_SIZE_MESSAGE);
  const duration =
    asset.duration && asset.duration > 0 ? asset.duration : await readDurationMs(asset.uri);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error("Nepodarilo sa overiť dĺžku videa. Skús vybrať iný klip.");
  }
  if (duration > MAX_DURATION_MS) throw new Error("Vyber video dlhé najviac 3 sekundy.");
  return asset.uri;
}
