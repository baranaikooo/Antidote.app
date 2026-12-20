import { createClient, type AuthChangeEvent, type Session } from "@supabase/supabase-js";
import * as AppleAuthentication from "expo-apple-authentication";
import * as WebBrowser from "expo-web-browser";
import { File } from "expo-file-system";
import {
  detectSystemLocale,
  normalizeLocaleMode,
  parseFavoriteSong,
  pickLocaleText,
  readChatGif,
  readPriorityDistribution,
  readProfileCustomization,
  readSituationScores,
  resolveLocale,
  type ChatMessage,
  type MessageReaction,
  type ProfileCustomization,
  type UserProfile,
  featuredProfileAnswer,
} from "@antidote/shared";
import { chatImageFormat } from "./chat-image-format";
import { kv, secureAuthStorage } from "./storage";
import { getSnippetSizeMessage, SNIPPET_MAX_BYTES } from "./snippet-video-limits";
import { createUuid } from "./uuid";
import { playbackUrl } from "./video-cache";

function activeLocale() {
  const mode = normalizeLocaleMode(kv.get("reson:locale")) ?? "system";
  return resolveLocale(mode, detectSystemLocale("en"), "en");
}

WebBrowser.maybeCompleteAuthSession();

const supabaseUrl = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? "").trim();
const supabaseAnonKey = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();

export const hasSupabaseConfig = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = createClient(
  supabaseUrl || "https://placeholder.supabase.co",
  supabaseAnonKey || "placeholder-anon-key",
  {
    auth: {
      storage: secureAuthStorage,
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  },
);

let authCallback: { code: string; exchange: Promise<boolean> } | undefined;

export async function handleNativeAuthCallbackUrl(url: string): Promise<boolean> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "antidote:" || parsed.host !== "auth") return false;

  const code = parsed.searchParams.get("code");
  if (!code) {
    const locale = activeLocale();
    throw new Error(
      pickLocaleText(
        locale,
        "Prihlásenie sa nedokončilo. Skús to znova.",
        "Přihlášení se nedokončilo. Zkus to znovu.",
        "Sign-in did not finish. Try again.",
      ),
    );
  }
  if (authCallback?.code === code) return authCallback.exchange;

  const exchange = (async () => {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return true;
  })();
  authCallback = { code, exchange };
  try {
    return await exchange;
  } catch (error) {
    if (authCallback?.exchange === exchange) authCallback = undefined;
    throw error;
  }
}

async function getGoogleClientIds(): Promise<{ webClientId: string; iosClientId?: string }> {
  let webClientId = (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? "").trim();
  let iosClientId = (process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? "").trim();
  if (!webClientId || !iosClientId) {
    try {
      const { default: Constants } = await import("expo-constants");
      const extra = Constants.expoConfig?.extra as
        | { googleWebClientId?: unknown; googleIosClientId?: unknown }
        | undefined;
      if (!webClientId && typeof extra?.googleWebClientId === "string") {
        webClientId = extra.googleWebClientId.trim();
      }
      if (!iosClientId && typeof extra?.googleIosClientId === "string") {
        iosClientId = extra.googleIosClientId.trim();
      }
    } catch {
      // Non-Expo test environments may not load expo-constants.
    }
  }
  return {
    webClientId,
    iosClientId: iosClientId || undefined,
  };
}

export async function signInWithGoogleNative(): Promise<void> {
  if (!hasSupabaseConfig) {
    throw new Error("Chýba EXPO_PUBLIC_SUPABASE_URL alebo EXPO_PUBLIC_SUPABASE_ANON_KEY.");
  }

  const { webClientId, iosClientId } = await getGoogleClientIds();
  if (!webClientId) {
    throw new Error("Chýba EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID.");
  }

  const { GoogleSignin, isCancelledResponse, isErrorWithCode, statusCodes } =
    await import("@react-native-google-signin/google-signin");

  GoogleSignin.configure({
    webClientId,
    ...(iosClientId ? { iosClientId } : {}),
  });

  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (isCancelledResponse(response)) return;

    const idToken = response.data.idToken;
    if (!idToken) {
      const locale = activeLocale();
      throw new Error(
        pickLocaleText(
          locale,
          "Google neposkytol prihlasovací token. Skús to znova.",
          "Google neposkytl přihlašovací token. Zkus to znovu.",
          "Google did not return a sign-in token. Try again.",
        ),
      );
    }

    const { error } = await supabase.auth.signInWithIdToken({
      provider: "google",
      token: idToken,
    });
    if (error) throw error;
  } catch (err) {
    if (isErrorWithCode(err)) {
      if (err.code === statusCodes.SIGN_IN_CANCELLED) return;
      if (err.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        const locale = activeLocale();
        throw new Error(
          pickLocaleText(
            locale,
            "Služby Google Play nie sú dostupné alebo sú zastarané.",
            "Služby Google Play nejsou dostupné nebo jsou zastaralé.",
            "Google Play services are unavailable or outdated.",
          ),
        );
      }
    }
    throw err;
  }
}

export async function signInWithAppleNative(): Promise<void> {
  if (!hasSupabaseConfig) {
    throw new Error("Chýba EXPO_PUBLIC_SUPABASE_URL alebo EXPO_PUBLIC_SUPABASE_ANON_KEY.");
  }

  const Crypto = await import("expo-crypto");
  const nonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
  const credential = await AppleAuthentication.signInAsync({
    nonce: hashedNonce,
    requestedScopes: [
      AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
      AppleAuthentication.AppleAuthenticationScope.EMAIL,
    ],
  });
  if (!credential.identityToken) {
    const locale = activeLocale();
    throw new Error(
      pickLocaleText(
        locale,
        "Apple neposkytol prihlasovací token. Skús to znova.",
        "Apple neposkytl přihlašovací token. Zkus to znovu.",
        "Apple did not return a sign-in token. Try again.",
      ),
    );
  }

  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: "apple",
    token: credential.identityToken,
    nonce,
  });
  if (error) throw error;

  const { givenName, middleName, familyName } = credential.fullName ?? {};
  const fullName = [givenName, middleName, familyName].filter(Boolean).join(" ");
  if (fullName && !data.user?.user_metadata.full_name) {
    const { error: metadataError } = await supabase.auth.updateUser({
      data: { full_name: fullName },
    });
    if (metadataError) console.warn("[Auth] Failed saving Apple profile name", metadataError);
  }
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
  try {
    const { GoogleSignin } = await import("@react-native-google-signin/google-signin");
    if (GoogleSignin.hasPreviousSignIn()) {
      await GoogleSignin.signOut();
    }
  } catch {
    // User may not have signed in via Google SDK (e.g. Apple or test env).
  }
}

export async function getCurrentUser() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error) return null;
  return user;
}

export function onAuthStateChange(
  callback: (event: AuthChangeEvent, session: Session | null) => void,
) {
  return supabase.auth.onAuthStateChange(callback);
}

async function readFileBytes(uri: string): Promise<Uint8Array> {
  const file = new File(uri);
  return file.bytes();
}

function inferMimeFromUri(uri: string, fallback: string): { contentType: string; ext: string } {
  const lower = uri.toLowerCase();
  if (lower.endsWith(".mp4")) return { contentType: "video/mp4", ext: "mp4" };
  if (lower.endsWith(".mov")) return { contentType: "video/quicktime", ext: "mov" };
  if (lower.endsWith(".webm")) return { contentType: "video/webm", ext: "webm" };
  if (lower.endsWith(".mkv")) return { contentType: "video/x-matroska", ext: "mkv" };
  if (lower.endsWith(".m4a")) return { contentType: "audio/mp4", ext: "m4a" };
  if (lower.endsWith(".aac")) return { contentType: "audio/aac", ext: "aac" };
  if (lower.endsWith(".wav")) return { contentType: "audio/wav", ext: "wav" };
  if (lower.endsWith(".ogg")) return { contentType: "audio/ogg", ext: "ogg" };
  const ext = fallback.startsWith("video/") ? "mp4" : "m4a";
  return { contentType: fallback, ext };
}

const snippetBucket = "media-snippets";

async function removeUnusedSnippet(userId: string, url: string) {
  const { path } = extractStoragePath(snippetBucket, url);
  if (!path?.startsWith(`${userId}/`) || path.startsWith(`${userId}/liveness_`)) return;
  try {
    const { data, error } = await supabase
      .from("media_snippets")
      .select("video_url")
      .eq("user_id", userId);
    if (error) throw error;
    if (data.some((row) => extractStoragePath(snippetBucket, row.video_url).path === path)) return;
    const { error: storageError } = await supabase.storage.from(snippetBucket).remove([path]);
    if (storageError) throw storageError;
  } catch (error) {
    console.warn("Nepodarilo sa vyčistiť úložisko videí.", error);
  }
}

export async function saveSnippetVideo(userId: string, slotIndex: number, uri: string) {
  const { data: previous, error: readError } = await supabase
    .from("media_snippets")
    .select("video_url")
    .eq("user_id", userId)
    .eq("slot_index", slotIndex)
    .maybeSingle();
  if (readError) throw new Error(readError.message);

  const locale = activeLocale();
  const file = new File(uri);
  if (file.size > SNIPPET_MAX_BYTES) throw new Error(getSnippetSizeMessage(locale));
  const bytes = await file.bytes();
  if (bytes.byteLength > SNIPPET_MAX_BYTES) throw new Error(getSnippetSizeMessage(locale));
  const { contentType, ext } = inferMimeFromUri(uri, "video/mp4");
  const path = `${userId}/snippet_${slotIndex}_${createUuid()}.${ext}`;
  const bucket = supabase.storage.from(snippetBucket);

  try {
    const { error: uploadError } = await bucket.upload(path, bytes, { contentType });
    if (uploadError) throw new Error(uploadError.message);
    const { data: signed, error: signError } = await bucket.createSignedUrl(path, 60 * 60 * 24 * 7);
    if (signError) throw new Error(signError.message);
    const url = await playbackUrl(signed.signedUrl, userId, 60 * 60 * 24 * 7);
    const { data, error } = previous
      ? await supabase
          .from("media_snippets")
          .update({ video_url: path })
          .eq("user_id", userId)
          .eq("slot_index", slotIndex)
          .eq("video_url", previous.video_url)
          .select("slot_index")
      : await supabase
          .from("media_snippets")
          .insert({ user_id: userId, slot_index: slotIndex, video_url: path })
          .select("slot_index");
    if (error) throw new Error(error.message);
    if (!data.length) {
      throw new Error(
        pickLocaleText(
          locale,
          "Video sa medzitým zmenilo. Skús to znova.",
          "Video se mezitím změnilo. Zkus to znovu.",
          "Video changed in the meantime. Try again.",
        ),
      );
    }
    if (previous) await removeUnusedSnippet(userId, previous.video_url);
    return url;
  } catch (error) {
    await removeUnusedSnippet(userId, path);
    throw error;
  }
}

export async function deleteSnippetVideo(userId: string, slotIndex: number) {
  const { data, error } = await supabase
    .from("media_snippets")
    .delete()
    .eq("user_id", userId)
    .eq("slot_index", slotIndex)
    .select("video_url")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (data) await removeUnusedSnippet(userId, data.video_url);
}

function extractStoragePath(
  bucket: string,
  pathOrUrl?: string | null,
): { directUrl?: string; path?: string } {
  if (!pathOrUrl) return { directUrl: "" };
  if (pathOrUrl.startsWith("file://") || pathOrUrl.startsWith("data:")) {
    return { directUrl: pathOrUrl };
  }
  let path = pathOrUrl;
  const publicPrefix = `/storage/v1/object/public/${bucket}/`;
  const signPrefix = `/storage/v1/object/sign/${bucket}/`;

  if (path.includes(publicPrefix)) {
    path = path.substring(path.indexOf(publicPrefix) + publicPrefix.length);
  } else if (path.includes(signPrefix)) {
    path = path.substring(path.indexOf(signPrefix) + signPrefix.length);
    if (path.includes("?")) path = path.split("?")[0];
  }
  if (path.startsWith("http://") || path.startsWith("https://")) {
    return { directUrl: path };
  }
  try {
    return { path: decodeURIComponent(path) };
  } catch {
    return { path };
  }
}

export async function getSignedMediaUrl(
  bucket: string,
  pathOrUrl?: string | null,
  expiresInSeconds = 60 * 60 * 24 * 7,
): Promise<string> {
  const parsed = extractStoragePath(bucket, pathOrUrl);
  if (parsed.directUrl !== undefined) return parsed.directUrl;
  if (!parsed.path) return "";
  try {
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(parsed.path, expiresInSeconds);
    if (error || !data?.signedUrl) return "";
    return data.signedUrl;
  } catch {
    return "";
  }
}

export async function getSignedMediaUrls(
  bucket: string,
  pathsOrUrls: (string | null | undefined)[],
  expiresInSeconds = 60 * 60 * 24 * 7,
): Promise<string[]> {
  const parsed = pathsOrUrls.map((entry) => extractStoragePath(bucket, entry));
  const uniquePaths = Array.from(
    new Set(parsed.map((item) => item.path).filter((p): p is string => Boolean(p))),
  );
  if (!uniquePaths.length) return parsed.map((item) => item.directUrl ?? "");

  const byPath = new Map<string, string>();
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrls(uniquePaths, expiresInSeconds);
  if (!error && data) {
    for (const item of data) {
      if (item.path && item.signedUrl) byPath.set(item.path, item.signedUrl);
    }
  }
  return parsed.map((item) =>
    item.directUrl !== undefined ? item.directUrl : item.path ? (byPath.get(item.path) ?? "") : "",
  );
}

export async function submitPsychometricsToLedger(
  profileData: Partial<UserProfile>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) return { success: false, error: "No active session" };

    const { error } = await supabase.functions.invoke("submit-psychometrics", {
      body: {
        attachment_style: profileData.attachmentStyle ?? undefined,
        avg_response_time: profileData.avgResponseTime ?? undefined,
        extraversion: profileData.extraversion ?? undefined,
        cognitive_depth: profileData.cognitiveDepth ?? undefined,
        conscientiousness: profileData.conscientiousness ?? undefined,
        hesitated: profileData.hesitated ?? undefined,
        top_priority: profileData.topPriority || undefined,
      },
      headers: { Authorization: `Bearer ${token}` },
    });
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function saveProfileCustomization(
  userId: string,
  customization: ProfileCustomization,
) {
  const { error } = await supabase
    .from("profiles")
    .update({
      profile_answers: customization.answers,
      featured_prompt: customization.featuredPrompt,
      shared_reflection: featuredProfileAnswer(customization),
      video_slot_order: customization.videoOrder,
    })
    .eq("id", userId)
    .select("id")
    .single();
  if (error) throw error;
}

export async function saveUserProfile(
  userId: string,
  profileData: Partial<UserProfile> & { birthDate?: string },
): Promise<void> {
  const baseProfile = {
    name:
      profileData.name ||
      pickLocaleText(activeLocale(), "Používateľ", "Uživatel", "User"),
    age: profileData.age || 18,
    birth_date: profileData.birthDate || "2000-01-01",
    city: profileData.city || "",
    gender: profileData.gender || "other",
    orientation: profileData.orientation || "bi",
    radius_km: profileData.radiusKm || 200,
    non_negotiable: profileData.nonNegotiable || "",
    latitude: profileData.coords?.lat,
    longitude: profileData.coords?.lon,
    current_thesis: profileData.currentThesis || "",
    shared_reflection: profileData.sharedReflection,
    favorite_song: profileData.favoriteSong
      ? parseFavoriteSong(profileData.favoriteSong)
      : (profileData.favoriteSong ?? null),
    similarity_vector: `[${profileData.cognitiveDepth || 0.5},${profileData.conscientiousness || 0.5}]`,
    cognitive_depth: profileData.cognitiveDepth,
    conscientiousness: profileData.conscientiousness,
    extraversion: profileData.extraversion,
    attachment_style: profileData.attachmentStyle,
    avg_response_time: profileData.avgResponseTime,
    ...(profileData.hesitated !== undefined ? { hesitated: profileData.hesitated } : {}),
    ...(profileData.completedPressureScenarios?.length
      ? { completed_pressure_scenarios: profileData.completedPressureScenarios }
      : {}),
    top_priority: profileData.topPriority,
    priority_distribution: readPriorityDistribution(profileData.priorityDistribution),
    situation_scores: readSituationScores(profileData.situationScores),
    status: profileData.status || "ACTIVE",
    directive_goal: profileData.directive_goal || "",
    directive_redflags: profileData.directive_redflags || "",
    directive_lifestyle: profileData.directive_lifestyle || "",
  };

  const { error: profileUpdateError, count: profileCount } = await supabase
    .from("profiles")
    .update(baseProfile, { count: "exact" })
    .eq("id", userId);

  if (profileUpdateError) throw profileUpdateError;
  if (profileCount === 0) {
    const { error: insertError } = await supabase
      .from("profiles")
      .insert({ id: userId, ...baseProfile });
    if (insertError) throw insertError;
  }

  if (profileData.topPriority !== "") {
    const result = await submitPsychometricsToLedger(profileData);
    if (!result.success) throw new Error(result.error ?? "Psychometrics submission failed");
  }
}

export async function fetchUserProfile(
  userId: string,
): Promise<(UserProfile & { birthDate?: string }) | null> {
  if (!userId) return null;

  const [{ data, error }, { data: snippetsData }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
    supabase
      .from("media_snippets")
      .select("slot_index, video_url")
      .eq("user_id", userId)
      .order("slot_index", { ascending: true }),
  ]);

  if (error) throw error;
  if (!data?.age) return null;

  const videoUrls = ["", "", "", ""];
  const validSnippets = (snippetsData ?? []).filter(
    (snippet) => snippet.slot_index >= 1 && snippet.slot_index <= 4,
  );
  const signedUrls = await getSignedMediaUrls(
    "media-snippets",
    validSnippets.map((snippet) => snippet.video_url),
  ).then((urls) => Promise.all(urls.map((url) => playbackUrl(url, userId, 60 * 60 * 24 * 7))));
  validSnippets.forEach((snippet, i) => {
    videoUrls[snippet.slot_index - 1] = signedUrls[i] ?? "";
  });

  return {
    id: data.id,
    name: data.name,
    age: data.age,
    birthDate: data.birth_date,
    city: data.city,
    gender: data.gender,
    orientation: data.orientation,
    radiusKm: data.radius_km || 200,
    nonNegotiable: data.non_negotiable || "",
    currentThesis: data.current_thesis || "",
    sharedReflection: data.shared_reflection ?? null,
    customization: readProfileCustomization(
      data.profile_answers,
      data.featured_prompt,
      data.video_slot_order,
      data.shared_reflection,
    ),
    favoriteSong: parseFavoriteSong(data.favorite_song),
    verifiedOnly: Boolean(data.verified_only),
    cognitiveDepth: data.cognitive_depth,
    conscientiousness: data.conscientiousness,
    extraversion: data.extraversion,
    attachmentStyle: data.attachment_style,
    avgResponseTime: data.avg_response_time,
    topPriority: data.top_priority,
    priorityDistribution: readPriorityDistribution(data.priority_distribution),
    situationScores: readSituationScores(data.situation_scores),
    hesitated: data.hesitated,
    redemptionQuota: data.redemption_quota,
    completedPressureScenarios: data.completed_pressure_scenarios || [],
    videoUrls,
    status: data.status,
    coords:
      data.latitude != null && data.longitude != null
        ? { lat: data.latitude, lon: data.longitude }
        : undefined,
    haptic_profile: data.haptic_profile,
    geo_density: data.geo_density,
    ui_speed: data.ui_speed,
    directive_goal: data.directive_goal,
    directive_redflags: data.directive_redflags,
    directive_lifestyle: data.directive_lifestyle,
  };
}

export type SavedMessageRow = {
  id: string;
  match_id: string;
  sender_id: string;
  message_text: string | null;
  reply_context: string | null;
  reply_to_message_id: string | null;
  media_url: string | null;
  duration: number | null;
  created_at: string;
};

async function findSavedMessage(matchId: string, senderId: string, messageId: string) {
  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .eq("id", messageId)
    .eq("match_id", matchId)
    .eq("sender_id", senderId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function recoverSavedMessage(matchId: string, senderId: string, messageId: string, error: Error) {
  const saved = await findSavedMessage(matchId, senderId, messageId).catch(() => null);
  if (saved) return saved;
  throw error;
}

export async function saveChatMessage(
  matchId: string,
  senderId: string,
  text: string,
  gifUrl?: string,
  messageId: string = createUuid(),
  replyContext?: string,
  replyToMessageId?: string,
): Promise<SavedMessageRow> {
  const { data, error } = await supabase
    .from("messages")
    .insert({
      id: messageId,
      match_id: matchId,
      sender_id: senderId,
      message_text: text,
      reply_context: replyContext,
      reply_to_message_id: replyToMessageId ?? null,
      media_url: gifUrl ?? null,
      duration: null,
    })
    .select()
    .single();

  if (error) return recoverSavedMessage(matchId, senderId, messageId, error);
  return data;
}

export async function deleteOwnAccount(): Promise<void> {
  const { data, error } = await supabase.functions.invoke<{ deleted: boolean }>("delete-account", {
    method: "POST",
  });
  if (error) throw error;
  if (!data?.deleted) throw new Error("Account deletion did not finish");
}

const CHAT_PAGE_SIZE = 30;
export type ChatMessageCursor = { createdAt: string; id: string };
export type ThreadMessage = ChatMessage & { imagePath?: string; voicePath?: string };
const CHAT_IMAGE_PREFIX = "chat-images/";

export async function signChatImage(path: string) {
  const { data, error } = await supabase.storage.from("chat-images").createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) {
    const locale = activeLocale();
    throw new Error(
      pickLocaleText(
        locale,
        "Fotku sa nepodarilo načítať.",
        "Fotku se nepodařilo načíst.",
        "Could not load photo.",
      ),
    );
  }
  return data.signedUrl;
}

export async function signChatVoice(path: string) {
  const url = await getSignedMediaUrl("voice-messages", path, 3600);
  if (!url) {
    const locale = activeLocale();
    throw new Error(
      pickLocaleText(
        locale,
        "Hlasovku sa nepodarilo načítať.",
        "Hlasovku se nepodařilo načíst.",
        "Could not load voice note.",
      ),
    );
  }
  return url;
}

export async function fetchChatMessages(
  matchId: string,
  myUserId: string,
  before?: ChatMessageCursor,
): Promise<{ messages: ThreadMessage[]; olderCursor: ChatMessageCursor | null }> {
  const query = supabase
    .from("messages")
    .select(
      "id, sender_id, message_text, reply_context, reply_to_message_id, created_at, media_url, duration",
    )
    .eq("match_id", matchId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(CHAT_PAGE_SIZE + 1);
  if (before) {
    query.or(
      `created_at.lt.${before.createdAt},and(created_at.eq.${before.createdAt},id.lt.${before.id})`,
    );
  }
  const { data, error } = await query;
  if (error) throw error;

  const rows = (data ?? []).slice(0, CHAT_PAGE_SIZE);
  const oldest = rows.at(-1);
  const olderCursor =
    data && data.length > CHAT_PAGE_SIZE && oldest
      ? { createdAt: oldest.created_at, id: oldest.id }
      : null;
  const orderedRows = rows.reverse();
  const reactionsByMessage = await fetchMessageReactions(
    orderedRows.map((row) => row.id),
    myUserId,
  ).catch(() => undefined);

  const locale = activeLocale();
  const messages: ThreadMessage[] = orderedRows.map((m) => {
    const imagePath = m.media_url?.startsWith(CHAT_IMAGE_PREFIX)
      ? m.media_url.slice(CHAT_IMAGE_PREFIX.length)
      : undefined;
    const voicePath = m.duration != null && !imagePath ? m.media_url ?? undefined : undefined;
    const media =
      voicePath
        ? { kind: "audio" as const, url: "", duration: m.duration }
        : imagePath
          ? {
              kind: "image" as const,
              url: "",
              label: pickLocaleText(locale, "Fotka", "Fotka", "Photo"),
            }
          : readChatGif(m.media_url, locale);
    return {
      id: m.id,
      from: m.sender_id === myUserId ? "me" : "them",
      text:
        m.message_text ||
        (!media && m.duration != null
          ? pickLocaleText(
              locale,
              "Hlasová správa už nie je dostupná.",
              "Hlasová zpráva už není dostupná.",
              "This voice message is no longer available.",
            )
          : m.media_url && !media
            ? pickLocaleText(
                locale,
                "Staršia obrazová príloha už nie je dostupná.",
                "Starší obrazová příloha už není dostupná.",
                "This older image attachment is no longer available.",
              )
            : ""),
      replyContext: m.reply_context || undefined,
      replyToMessageId: m.reply_to_message_id || undefined,
      reactions: reactionsByMessage ? reactionsByMessage.get(m.id) ?? [] : undefined,
      ts: new Date(m.created_at).getTime(),
      createdAt: m.created_at,
      imagePath,
      voicePath,
      media,
    };
  });

  return { messages, olderCursor };
}

export async function fetchMessageReactions(messageIds: string[], userId: string) {
  const reactions = new Map<string, MessageReaction[]>();
  if (!messageIds.length) return reactions;
  const { data, error } = await supabase
    .from("message_reactions")
    .select("message_id, user_id, emoji")
    .in("message_id", messageIds);
  if (error) throw error;
  for (const row of data ?? []) {
    const group = reactions.get(row.message_id) ?? [];
    const existing = group.find((reaction) => reaction.emoji === row.emoji);
    if (existing) {
      existing.count += 1;
      existing.mine ||= row.user_id === userId;
    } else {
      group.push({ emoji: row.emoji, count: 1, mine: row.user_id === userId });
    }
    reactions.set(row.message_id, group);
  }
  return reactions;
}

export async function getOrCreateMatch(myUserId: string, partnerUserId: string, evScore: number) {
  const rpcResult = await supabase
    .rpc("get_or_create_match", { p_partner_id: partnerUserId })
    .maybeSingle();

  if (!rpcResult.error && rpcResult.data) {
    return rpcResult.data as { id: string; status: string };
  }
  if (rpcResult.error && rpcResult.error.code !== "PGRST202" && rpcResult.error.code !== "42883") {
    throw rpcResult.error;
  }

  const [user_p, user_q] = [myUserId, partnerUserId].sort();
  const find = () =>
    supabase
      .from("matches")
      .select("id, status")
      .eq("user_p", user_p)
      .eq("user_q", user_q)
      .maybeSingle();
  const existing = await find();
  if (existing.error) throw existing.error;
  if (existing.data) return existing.data;

  const result = await supabase
    .from("matches")
    .insert({ user_p, user_q, ev_score: evScore })
    .select("id, status")
    .single();
  if (result.error?.code === "23505") {
    const concurrent = await find();
    if (concurrent.data) return concurrent.data;
  }
  if (result.error) throw result.error;
  return result.data;
}

export async function uploadVoiceMessageFile(
  matchId: string,
  senderId: string,
  fileUri: string,
  duration: number,
  messageId: string,
  replyToMessageId?: string,
): Promise<SavedMessageRow> {
  const saved = await findSavedMessage(matchId, senderId, messageId);
  if (saved) return saved;

  const bytes = await readFileBytes(fileUri);
  const { contentType, ext } = inferMimeFromUri(fileUri, "audio/mp4");
  const fileName = `matches/${matchId}/${messageId}.${ext}`;

  const { data, error: uploadError } = await supabase.storage
    .from("voice-messages")
    .upload(fileName, bytes, { contentType, upsert: false });

  if (uploadError && String(uploadError.statusCode) !== "409") {
    throw uploadError;
  }

  const { data: dbData, error: dbError } = await supabase
    .from("messages")
    .insert({
      match_id: matchId,
      sender_id: senderId,
      id: messageId,
      media_url: data?.path || fileName,
      duration,
      message_text: null,
      reply_to_message_id: replyToMessageId ?? null,
    })
    .select()
    .single();

  if (dbError) return recoverSavedMessage(matchId, senderId, messageId, dbError);
  return dbData;
}

export async function sendChatImageFile(
  matchId: string,
  senderId: string,
  fileUri: string,
  messageId: string = createUuid(),
  replyToMessageId?: string,
): Promise<SavedMessageRow> {
  const locale = activeLocale();
  const bytes = await readFileBytes(fileUri);
  if (bytes.byteLength > 8_388_608) {
    throw new Error(
      pickLocaleText(
        locale,
        "Obrázok môže mať najviac 8 MB.",
        "Obrázek může mít nejvýše 8 MB.",
        "Images can be up to 8 MB.",
      ),
    );
  }
  const { contentType, ext } = chatImageFormat(bytes, locale);
  const path = `${senderId}/${matchId}_${messageId}.${ext}`;
  const { error: uploadError } = await supabase.storage
    .from("chat-images")
    .upload(path, bytes, { contentType, upsert: false });
  if (uploadError && String(uploadError.statusCode) !== "409") {
    throw uploadError;
  }

  const { data: row, error: dbError } = await supabase
    .from("messages")
    .insert({
      id: messageId,
      match_id: matchId,
      sender_id: senderId,
      media_url: CHAT_IMAGE_PREFIX + path,
      duration: null,
      message_text: null,
      reply_to_message_id: replyToMessageId ?? null,
    })
    .select()
    .single();
  if (dbError) return recoverSavedMessage(matchId, senderId, messageId, dbError);
  return row;
}

export async function toggleMessageReaction(
  messageId: string,
  userId: string,
  emoji: string,
  removeCurrent: boolean,
): Promise<void> {
  if (removeCurrent) {
    const { error } = await supabase
      .from("message_reactions")
      .delete()
      .eq("message_id", messageId)
      .eq("user_id", userId);
    if (error) throw error;
    return;
  }
  const { error } = await supabase
    .from("message_reactions")
    .upsert({ message_id: messageId, user_id: userId, emoji }, { onConflict: "message_id,user_id" });
  if (error) throw error;
}

export async function submitQuestionVoiceFile(
  matchId: string,
  userId: string,
  id: string,
  fileUri: string,
) {
  const bytes = await readFileBytes(fileUri);
  const { contentType } = inferMimeFromUri(fileUri, "audio/mp4");
  const path = `${userId}/${matchId}_${id}`;
  const { error } = await supabase.storage
    .from("question-voices")
    .upload(path, bytes, { contentType, upsert: false });
  if (error && String(error.statusCode) !== "409") {
    const { data: saved } = await supabase.rpc("get_shared_conversation_question", {
      p_match_id: matchId,
    });
    if (saved?.own_voice_path === path) return saved;
    throw error;
  }
  const { data: updated, error: rpcError } = await supabase.rpc(
    "respond_shared_conversation_question",
    { p_match_id: matchId, p_answer: path },
  );
  if (rpcError || !updated) throw rpcError ?? new Error("Shared question unavailable");
  if (updated.own_voice_path !== path) {
    void supabase.storage.from("question-voices").remove([path]);
  }
  return updated;
}
