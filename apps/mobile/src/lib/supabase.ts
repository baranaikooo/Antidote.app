import { createClient, type AuthChangeEvent, type Session } from "@supabase/supabase-js";
import * as AppleAuthentication from "expo-apple-authentication";
import * as WebBrowser from "expo-web-browser";
import { File } from "expo-file-system";
import {
  parseFavoriteSong,
  readChatGif,
  readPriorityDistribution,
  readProfileCustomization,
  readSituationScores,
  type ChatMessage,
  type MessageReaction,
  type ProfileCustomization,
  type UserProfile,
  featuredProfileAnswer,
} from "@antidote/shared";
import { secureAuthStorage } from "./storage";
import { SNIPPET_MAX_BYTES, SNIPPET_SIZE_MESSAGE } from "./snippet-video-limits";
import { createUuid } from "./uuid";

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
  if (!code) throw new Error("Prihlásenie sa nedokončilo. Skús to znova.");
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
      throw new Error("Google neposkytol prihlasovací token. Skús to znova.");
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
        throw new Error("Služby Google Play nie sú dostupné alebo sú zastarané.");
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
    throw new Error("Apple neposkytol prihlasovací token. Skús to znova.");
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

  const file = new File(uri);
  if (file.size > SNIPPET_MAX_BYTES) throw new Error(SNIPPET_SIZE_MESSAGE);
  const bytes = await file.bytes();
  if (bytes.byteLength > SNIPPET_MAX_BYTES) throw new Error(SNIPPET_SIZE_MESSAGE);
  const { contentType, ext } = inferMimeFromUri(uri, "video/mp4");
  const path = `${userId}/snippet_${slotIndex}_${createUuid()}.${ext}`;
  const bucket = supabase.storage.from(snippetBucket);

  try {
    const { error: uploadError } = await bucket.upload(path, bytes, { contentType });
    if (uploadError) throw new Error(uploadError.message);
    const { data: signed, error: signError } = await bucket.createSignedUrl(path, 60 * 60 * 24 * 7);
    if (signError) throw new Error(signError.message);
    const url = signed.signedUrl;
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
    if (!data.length) throw new Error("Video sa medzitým zmenilo. Skús to znova.");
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

export async function saveProfileVoiceIntroFile(
  userId: string,
  fileUri: string,
  durationSeconds: number,
  previousPath?: string | null,
): Promise<{ path: string; url: string; duration: number }> {
  const duration = Math.max(1, Math.min(10, Math.round(durationSeconds)));
  const bytes = await readFileBytes(fileUri);
  const { contentType, ext } = inferMimeFromUri(fileUri, "audio/mp4");
  const path = `${userId}/intro_${Date.now()}_${createUuid().toLowerCase()}.${ext}`;

  const { error: uploadError } = await supabase.storage.from("voice-intros").upload(path, bytes, {
    contentType,
    upsert: false,
  });
  if (uploadError) throw uploadError;

  const { error: updateError } = await supabase
    .from("profiles")
    .update({ voice_intro_path: path, voice_intro_duration: duration })
    .eq("id", userId);
  if (updateError) {
    await supabase.storage
      .from("voice-intros")
      .remove([path])
      .catch(() => {});
    throw updateError;
  }

  if (previousPath && previousPath !== path) {
    await supabase.storage
      .from("voice-intros")
      .remove([previousPath])
      .catch(() => {});
  }

  const url = await getSignedMediaUrl("voice-intros", path);
  return { path, url, duration };
}

export async function removeProfileVoiceIntro(
  userId: string,
  currentPath?: string | null,
): Promise<void> {
  const { error } = await supabase
    .from("profiles")
    .update({ voice_intro_path: null, voice_intro_duration: null })
    .eq("id", userId);
  if (error) throw error;
  if (currentPath) {
    await supabase.storage
      .from("voice-intros")
      .remove([currentPath])
      .catch(() => {});
  }
}

export async function saveUserProfile(
  userId: string,
  profileData: Partial<UserProfile> & { birthDate?: string },
): Promise<void> {
  const baseProfile = {
    name: profileData.name || "Používateľ",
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

  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;
  if (!data?.age) return null;

  const { data: snippetsData } = await supabase
    .from("media_snippets")
    .select("slot_index, video_url")
    .eq("user_id", userId)
    .order("slot_index", { ascending: true });

  const videoUrls = ["", "", "", ""];
  if (snippetsData?.length) {
    const validSnippets = snippetsData.filter(
      (snippet) => snippet.slot_index >= 1 && snippet.slot_index <= 4,
    );
    const signedUrls = await getSignedMediaUrls(
      "media-snippets",
      validSnippets.map((snippet) => snippet.video_url),
    );
    validSnippets.forEach((snippet, i) => {
      videoUrls[snippet.slot_index - 1] = signedUrls[i] ?? "";
    });
  }

  const voiceIntroPath =
    typeof data.voice_intro_path === "string" && data.voice_intro_path.trim()
      ? data.voice_intro_path.trim()
      : null;
  const voiceIntroUrl = voiceIntroPath
    ? await getSignedMediaUrl("voice-intros", voiceIntroPath)
    : null;
  const voiceIntroDuration =
    typeof data.voice_intro_duration === "number" && data.voice_intro_duration > 0
      ? data.voice_intro_duration
      : null;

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
    voiceIntroPath,
    voiceIntroUrl,
    voiceIntroDuration,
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

  if (error) {
    const { data: saved } = await supabase
      .from("messages")
      .select("*")
      .eq("id", messageId)
      .eq("match_id", matchId)
      .eq("sender_id", senderId)
      .maybeSingle();
    if (saved) return saved;
    throw error;
  }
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

export async function fetchChatMessages(
  matchId: string,
  myUserId: string,
  before?: ChatMessageCursor,
): Promise<{ messages: ChatMessage[]; olderCursor: ChatMessageCursor | null }> {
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
  const voiceIndices: number[] = [];
  const voicePaths: string[] = [];
  const imageIndices: number[] = [];
  const imagePaths: string[] = [];
  orderedRows.forEach((m, index) => {
    if (m.duration && m.media_url) {
      voiceIndices.push(index);
      voicePaths.push(m.media_url);
    } else if (!m.duration && m.media_url?.startsWith("chat-images/")) {
      imageIndices.push(index);
      imagePaths.push(m.media_url.slice("chat-images/".length));
    }
  });
  const rowIds = orderedRows.map((row) => row.id);
  const [signedVoiceUrls, signedImageUrls, reactionsResult] = await Promise.all([
    voicePaths.length ? getSignedMediaUrls("voice-messages", voicePaths) : Promise.resolve([]),
    imagePaths.length ? getSignedMediaUrls("chat-images", imagePaths) : Promise.resolve([]),
    rowIds.length
      ? supabase.from("message_reactions").select("message_id, user_id, emoji").in("message_id", rowIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const voiceUrlByRowIndex = new Map<number, string>();
  voiceIndices.forEach((rowIdx, i) => {
    voiceUrlByRowIndex.set(rowIdx, signedVoiceUrls[i] ?? "");
  });
  const imageUrlByRowIndex = new Map<number, string>();
  imageIndices.forEach((rowIdx, i) => {
    imageUrlByRowIndex.set(rowIdx, signedImageUrls[i] ?? "");
  });

  const reactionsByMessage = new Map<string, MessageReaction[]>();
  if (!reactionsResult.error && reactionsResult.data) {
    const grouped = new Map<string, Map<string, { count: number; mine: boolean }>>();
    for (const r of reactionsResult.data as { message_id: string; user_id: string; emoji: string }[]) {
      let byEmoji = grouped.get(r.message_id);
      if (!byEmoji) {
        byEmoji = new Map();
        grouped.set(r.message_id, byEmoji);
      }
      const entry = byEmoji.get(r.emoji) ?? { count: 0, mine: false };
      entry.count += 1;
      if (r.user_id === myUserId) entry.mine = true;
      byEmoji.set(r.emoji, entry);
    }
    for (const [msgId, byEmoji] of grouped) {
      reactionsByMessage.set(
        msgId,
        Array.from(byEmoji.entries()).map(([emoji, info]) => ({
          emoji,
          count: info.count,
          mine: info.mine,
        })),
      );
    }
  }

  const messages: ChatMessage[] = orderedRows.map((m, index) => {
    const signedAudioUrl = voiceUrlByRowIndex.get(index);
    const signedImageUrl = imageUrlByRowIndex.get(index);
    const media =
      m.duration && m.media_url
        ? signedAudioUrl
          ? { kind: "audio" as const, url: signedAudioUrl, duration: m.duration }
          : undefined
        : m.media_url?.startsWith("chat-images/")
          ? signedImageUrl
            ? { kind: "image" as const, url: signedImageUrl, label: "Fotka" }
            : undefined
          : readChatGif(m.media_url);
    return {
      id: m.id,
      from: m.sender_id === myUserId ? "me" : "them",
      text:
        m.message_text ||
        (m.media_url && !media
          ? m.duration
            ? "Hlasová správa už nie je dostupná."
            : "Staršia obrazová príloha už nie je dostupná."
          : ""),
      replyContext: m.reply_context || undefined,
      replyToMessageId: m.reply_to_message_id || undefined,
      reactions: reactionsByMessage.get(m.id),
      ts: new Date(m.created_at).getTime(),
      createdAt: m.created_at,
      media,
    };
  });

  return { messages, olderCursor };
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
): Promise<SavedMessageRow> {
  const findSavedMessage = async () => {
    const { data, error } = await supabase
      .from("messages")
      .select("*")
      .eq("id", messageId)
      .eq("match_id", matchId)
      .eq("sender_id", senderId)
      .maybeSingle();
    if (error) throw error;
    return data;
  };

  const saved = await findSavedMessage();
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
    })
    .select()
    .single();

  if (dbError) {
    const existing = await findSavedMessage();
    if (existing) return existing;
    throw dbError;
  }
  return dbData;
}

function inferImageMimeFromUri(uri: string): { contentType: string; ext: "jpg" | "png" | "webp" } {
  const lower = uri.toLowerCase();
  if (lower.endsWith(".png")) return { contentType: "image/png", ext: "png" };
  if (lower.endsWith(".webp")) return { contentType: "image/webp", ext: "webp" };
  return { contentType: "image/jpeg", ext: "jpg" };
}

export async function sendChatImageFile(
  matchId: string,
  senderId: string,
  fileUri: string,
  messageId: string = createUuid(),
  replyToMessageId?: string,
): Promise<{ row: SavedMessageRow; signedUrl: string }> {
  const bytes = await readFileBytes(fileUri);
  if (bytes.byteLength > 8_388_608) {
    throw new Error("Obrázok môže mať najviac 8 MB.");
  }
  const { contentType, ext } = inferImageMimeFromUri(fileUri);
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
      media_url: `chat-images/${path}`,
      duration: null,
      message_text: null,
      reply_to_message_id: replyToMessageId ?? null,
    })
    .select()
    .single();
  if (dbError) throw dbError;
  const signedUrl = await getSignedMediaUrl("chat-images", path);
  return { row, signedUrl };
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
