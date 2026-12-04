import "expo-sqlite/localStorage/install";
import * as SecureStore from "expo-secure-store";
import { Directory, File, Paths } from "expo-file-system";

const SECURE_CHUNK_SIZE = 1800;

function secureKey(key: string) {
  return key.replace(/[^A-Za-z0-9._-]/g, "_");
}

/**
 * Chunked SecureStore adapter for Supabase Auth tokens.
 * Supabase session JSON often exceeds the 2048-byte single-item limit on iOS/Android.
 */
export const secureAuthStorage = {
  async getItem(key: string): Promise<string | null> {
    const base = secureKey(key);
    const countRaw = await SecureStore.getItemAsync(`${base}.__chunks`);
    if (!countRaw) {
      return SecureStore.getItemAsync(base);
    }
    const count = Number(countRaw);
    if (!Number.isInteger(count) || count <= 0) return null;
    const parts = await Promise.all(
      Array.from({ length: count }, (_, idx) => SecureStore.getItemAsync(`${base}.__${idx}`)),
    );
    if (parts.some((p) => p === null)) return null;
    return parts.join("");
  },

  async setItem(key: string, value: string): Promise<void> {
    const base = secureKey(key);
    await this.removeItem(key);
    if (value.length <= SECURE_CHUNK_SIZE) {
      await SecureStore.setItemAsync(base, value);
      return;
    }
    const chunks: string[] = [];
    for (let i = 0; i < value.length; i += SECURE_CHUNK_SIZE) {
      chunks.push(value.slice(i, i + SECURE_CHUNK_SIZE));
    }
    await Promise.all(
      chunks.map((chunk, idx) => SecureStore.setItemAsync(`${base}.__${idx}`, chunk)),
    );
    await SecureStore.setItemAsync(`${base}.__chunks`, String(chunks.length));
  },

  async removeItem(key: string): Promise<void> {
    const base = secureKey(key);
    const countRaw = await SecureStore.getItemAsync(`${base}.__chunks`);
    if (countRaw) {
      const count = Number(countRaw);
      if (Number.isInteger(count) && count > 0) {
        await Promise.all(
          Array.from({ length: count }, (_, idx) =>
            SecureStore.deleteItemAsync(`${base}.__${idx}`).catch(() => {}),
          ),
        );
      }
      await SecureStore.deleteItemAsync(`${base}.__chunks`).catch(() => {});
    }
    await SecureStore.deleteItemAsync(base).catch(() => {});
  },
};

export const kv = {
  get(key: string): string | null {
    try {
      return globalThis.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      globalThis.localStorage.setItem(key, value);
    } catch {
      // Ignore storage quota errors
    }
  },
  remove(key: string): void {
    try {
      globalThis.localStorage.removeItem(key);
    } catch {
      // Ignore
    }
  },
};

const snippetsDir = new Directory(Paths.document, "antidote-snippets");
const voiceDraftsDir = new Directory(Paths.document, "antidote-voice-drafts");

function ensureDir(dir: Directory) {
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
}

const SNIPPET_EXTENSIONS = ["mp4", "mov", "m4v", "webm", "3gp", "mkv"];

function snippetAccountDirectory(userId: string) {
  return new Directory(snippetsDir, userId.replace(/[^A-Za-z0-9._-]/g, "_"));
}

export function removeSnippetDraftFile(userId: string, slotIndex: number) {
  const dir = snippetAccountDirectory(userId);
  for (const ext of SNIPPET_EXTENSIONS) {
    const file = new File(dir, `snippet_${slotIndex}.${ext}`);
    if (file.exists) file.delete();
  }
}

export function saveSnippetDraftFile(userId: string, slotIndex: number, sourceUri: string): string {
  const dir = snippetAccountDirectory(userId);
  ensureDir(dir);
  const source = new File(sourceUri);
  const extension = source.extension.toLowerCase().slice(1);
  const ext = SNIPPET_EXTENSIONS.includes(extension) ? extension : "mp4";
  const target = new File(dir, `snippet_${slotIndex}.${ext}`);
  const pending = new File(dir, `snippet_${slotIndex}_pending.${ext}`);
  if (pending.exists) pending.delete();
  source.copy(pending);
  removeSnippetDraftFile(userId, slotIndex);
  pending.move(target);
  return target.uri;
}

export function getSnippetDraftUri(userId: string, slotIndex: number): string | null {
  const dir = snippetAccountDirectory(userId);
  for (const ext of SNIPPET_EXTENSIONS) {
    const target = new File(dir, `snippet_${slotIndex}.${ext}`);
    if (target.exists) return target.uri;
  }
  return null;
}

export function clearSnippetDraftFiles(userId: string) {
  const dir = snippetAccountDirectory(userId);
  if (dir.exists) dir.delete();
}

export type VoiceDraftKind = "answer" | "message";

export type LocalVoiceDraft = {
  userId: string;
  matchId: string;
  kind: VoiceDraftKind;
  id: string;
  uri: string;
  duration: number;
  updatedAt: number;
};

const draftMetaKey = (userId: string, matchId: string, kind: VoiceDraftKind) =>
  `antidote:voice-draft:${userId}:${matchId}:${kind}`;
const draftIndexKey = (userId: string) => `antidote:voice-draft-index:${userId}`;

export function saveLocalVoiceDraft(draft: Omit<LocalVoiceDraft, "uri"> & { sourceUri: string }) {
  ensureDir(voiceDraftsDir);
  const safeName = `${draft.userId}_${draft.matchId}_${draft.kind}.m4a`.replace(
    /[^A-Za-z0-9._-]/g,
    "_",
  );
  const target = new File(voiceDraftsDir, safeName);
  if (target.exists) target.delete();
  new File(draft.sourceUri).copy(target);

  const stored: LocalVoiceDraft = {
    userId: draft.userId,
    matchId: draft.matchId,
    kind: draft.kind,
    id: draft.id,
    uri: target.uri,
    duration: draft.duration,
    updatedAt: draft.updatedAt,
  };
  kv.set(draftMetaKey(draft.userId, draft.matchId, draft.kind), JSON.stringify(stored));

  const indexRaw = kv.get(draftIndexKey(draft.userId));
  const index = new Set<string>(indexRaw ? (JSON.parse(indexRaw) as string[]) : []);
  index.add(`${draft.matchId}:${draft.kind}`);
  kv.set(draftIndexKey(draft.userId), JSON.stringify([...index]));
  return stored;
}

export function readLocalVoiceDraft(
  userId: string,
  matchId: string,
  kind: VoiceDraftKind,
): LocalVoiceDraft | null {
  const raw = kv.get(draftMetaKey(userId, matchId, kind));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as LocalVoiceDraft;
    if (!new File(parsed.uri).exists) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function deleteLocalVoiceDraft(userId: string, matchId: string, kind: VoiceDraftKind) {
  const existing = readLocalVoiceDraft(userId, matchId, kind);
  if (existing) {
    const f = new File(existing.uri);
    if (f.exists) f.delete();
  }
  kv.remove(draftMetaKey(userId, matchId, kind));
  const indexRaw = kv.get(draftIndexKey(userId));
  if (indexRaw) {
    const next = (JSON.parse(indexRaw) as string[]).filter(
      (entry) => entry !== `${matchId}:${kind}`,
    );
    kv.set(draftIndexKey(userId), JSON.stringify(next));
  }
}

export function listLocalVoiceDraftKeys(userId: string): [string, string, VoiceDraftKind][] {
  const raw = kv.get(draftIndexKey(userId));
  if (!raw) return [];
  try {
    const entries = JSON.parse(raw) as string[];
    return entries.flatMap((entry) => {
      const [matchId, kind] = entry.split(":");
      if (!matchId || (kind !== "answer" && kind !== "message")) return [];
      return readLocalVoiceDraft(userId, matchId, kind) ? [[userId, matchId, kind]] : [];
    });
  } catch {
    return [];
  }
}
