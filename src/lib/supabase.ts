import { createClient, type AuthChangeEvent, type Session } from "@supabase/supabase-js";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { ChatMessage, type UserProfile } from "./resonance";
import { readPriorityDistribution } from "./priority-distribution";
import { readSituationScores } from "./situation-scores";
import { readChatGif } from "./chat-reactions";
import { parseFavoriteSong } from "./favorite-song";
import {
  featuredProfileAnswer,
  readProfileCustomization,
  type ProfileCustomization,
} from "./profile-customization";

const sanitize = (val: string) => {
  return (val || "").trim().replace(/[^\x20-\x7E]/g, "");
};

const isTestEnv = Boolean(import.meta.env.VITEST || import.meta.env.MODE === "test");
const fallbackTestUrl = isTestEnv ? "https://test-placeholder.supabase.co" : "";
const fallbackTestKey = isTestEnv ? "test-placeholder-anon-key" : "";
const supabaseUrl = sanitize((import.meta.env.VITE_SUPABASE_URL as string) || fallbackTestUrl);
const supabaseAnonKey = sanitize(
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string) || fallbackTestKey,
);

const isNative = typeof window !== "undefined" && Capacitor.isNativePlatform();

export const supabase = createClient(supabaseUrl || "", supabaseAnonKey || "", {
  auth: {
    flowType: "pkce",
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: !isNative,
  },
});

if (isNative) {
  let lastCode: string | undefined;
  const handleAuthUrl = async (url: string) => {
    const callback = new URL(url);
    if (callback.protocol !== "antidote:" || callback.hostname !== "auth") return;

    const code = callback.searchParams.get("code");
    if (!code || code === lastCode) return;

    lastCode = code;
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    if (Capacitor.isPluginAvailable("Browser")) await Browser.close();
  };
  const reportCallbackFailure = () =>
    console.warn("Antidote could not complete the Google sign-in callback.");
  void App.addListener("appUrlOpen", ({ url }) => {
    void handleAuthUrl(url).catch(reportCallbackFailure);
  }).catch(reportCallbackFailure);
  void App.getLaunchUrl()
    .then((result) => {
      if (result?.url) return handleAuthUrl(result.url);
    })
    .catch(reportCallbackFailure);
}

export const supabaseLogs: string[] = [];
let logListener: ((msg: string) => void) | null = null;

export function addSupabaseLog(msg: string) {
  const formatted = `${new Date().toLocaleTimeString()}: ${msg}`;
  supabaseLogs.push(formatted);
  if (logListener) {
    logListener(msg); // Send unformatted, let subscriber format if needed, or format here
  }
  console.log(`[SupabaseLog] ${msg}`);
}

export function subscribeToSupabaseLogs(listener: (msg: string) => void) {
  logListener = listener;
  return () => {
    logListener = null;
  };
}

export type AuthError = {
  message: string;
};

export async function signInWithGoogle() {
  const origin = window.location.origin;
  const needsRelay = isNative || origin === "https://antidotesk.vercel.app";
  // Supabase's configured Site URL is the legacy alias of the production deployment.
  const redirectTo = new URL(
    "/",
    needsRelay ? "https://reson-analytical-composer.vercel.app" : origin,
  );
  if (isNative) {
    if (!Capacitor.isPluginAvailable("Browser")) throw new Error("System browser unavailable");
    redirectTo.searchParams.set("native_auth", "1");
  } else if (needsRelay) {
    redirectTo.searchParams.set("web_auth", "1");
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: redirectTo.href,
      skipBrowserRedirect: isNative,
    },
  });

  if (error) {
    console.error("Google sign-in error:", error);
    throw error;
  }

  if (isNative && data.url) {
    await Browser.open({ url: data.url });
  }

  return data;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) {
    console.error("Sign-out error:", error);
    throw error;
  }
}

export async function getCurrentUser() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error) {
    console.error("Get user error:", error);
    return null;
  }
  return user;
}

export function onAuthStateChange(
  callback: (event: AuthChangeEvent, session: Session | null) => void,
) {
  return supabase.auth.onAuthStateChange(callback);
}

export async function uploadSnippetVideo(
  userId: string,
  slotIndex: number,
  blob: Blob,
): Promise<{ url: string | null; error: string | null }> {
  if (userId === "00000000-0000-0000-0000-000000000001") {
    console.warn(`[Supabase] Skipping video upload for Demo User (slot ${slotIndex})`);
    return { url: null, error: "Demo User" };
  }

  const baseMime = (blob.type || "video/webm").split(";")[0].trim() || "video/webm";
  const ext = baseMime.includes("webm")
    ? "webm"
    : baseMime.includes("quicktime")
      ? "mov"
      : baseMime.includes("matroska")
        ? "mkv"
        : "mp4";
  const fileName = `${userId}/snippet_${slotIndex}_${Date.now()}.${ext}`;

  const { data, error } = await supabase.storage.from("media-snippets").upload(fileName, blob, {
    contentType: baseMime,
    upsert: true,
  });

  if (error) {
    console.error(`[Supabase] Upload failed for slot ${slotIndex}:`, error);
    return { url: null, error: error.message || JSON.stringify(error) };
  }

  const { data: signedData, error: signError } = await supabase.storage
    .from("media-snippets")
    .createSignedUrl(data.path, 60 * 60 * 24 * 7);

  if (signError || !signedData?.signedUrl) {
    console.error(`[Supabase] Signed URL generation failed for slot ${slotIndex}:`, signError);
    return { url: null, error: signError?.message || "Failed to generate signed URL" };
  }

  return { url: signedData.signedUrl, error: null };
}

function extractStoragePath(
  bucket: string,
  pathOrUrl?: string | null,
): { directUrl?: string; path?: string } {
  if (!pathOrUrl) return { directUrl: "" };
  if (pathOrUrl.startsWith("blob:") || pathOrUrl.startsWith("data:")) {
    return { directUrl: pathOrUrl };
  }

  let path = pathOrUrl;
  const publicPrefix = `/storage/v1/object/public/${bucket}/`;
  const signPrefix = `/storage/v1/object/sign/${bucket}/`;

  if (path.includes(publicPrefix)) {
    path = path.substring(path.indexOf(publicPrefix) + publicPrefix.length);
  } else if (path.includes(signPrefix)) {
    path = path.substring(path.indexOf(signPrefix) + signPrefix.length);
    if (path.includes("?")) {
      path = path.split("?")[0];
    }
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

/**
 * Resolves a storage path or full Supabase URL into a fresh Signed URL.
 * Supports private buckets: "media-snippets", "voice-messages", "voice-intros".
 * Default expiresIn is 7 days (604800 seconds).
 */
export async function getSignedMediaUrl(
  bucket: string,
  pathOrUrl?: string | null,
  expiresInSeconds: number = 60 * 60 * 24 * 7,
): Promise<string> {
  const parsed = extractStoragePath(bucket, pathOrUrl);
  if (parsed.directUrl !== undefined) return parsed.directUrl;
  if (!parsed.path) return "";

  try {
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(parsed.path, expiresInSeconds);

    if (error || !data?.signedUrl) {
      console.warn(`[getSignedMediaUrl] Failed to sign URL for ${bucket}/${parsed.path}:`, error);
      return "";
    }

    return data.signedUrl;
  } catch (err) {
    console.error(`[getSignedMediaUrl] Error creating signed URL:`, err);
    return "";
  }
}

/**
 * Batch-signs multiple storage paths in a single request to avoid N+1 signing calls.
 */
export async function getSignedMediaUrls(
  bucket: string,
  pathsOrUrls: (string | null | undefined)[],
  expiresInSeconds: number = 60 * 60 * 24 * 7,
): Promise<string[]> {
  const parsed = pathsOrUrls.map((entry) => extractStoragePath(bucket, entry));
  const uniquePaths = Array.from(
    new Set(parsed.map((item) => item.path).filter((p): p is string => Boolean(p))),
  );
  if (uniquePaths.length === 0) {
    return parsed.map((item) => item.directUrl ?? "");
  }

  const byPath = new Map<string, string>();
  try {
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrls(uniquePaths, expiresInSeconds);
    if (!error && data) {
      for (const item of data) {
        if (item.path && item.signedUrl) {
          byPath.set(item.path, item.signedUrl);
        }
      }
    }
  } catch (err) {
    console.error(`[getSignedMediaUrls] Batch sign failed for ${bucket}:`, err);
  }

  return parsed.map((item) => {
    if (item.directUrl !== undefined) return item.directUrl;
    if (!item.path) return "";
    return byPath.get(item.path) ?? "";
  });
}

export type LivenessProof = {
  blob: Blob;
  challengeSteps: string[];
  durationMs: number;
};

export async function recordLivenessVerified(
  proof?: LivenessProof,
): Promise<{ success: boolean; error?: string }> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    const userId = sessionData.session?.user?.id;
    if (!token || !userId) {
      return { success: false, error: "No active session" };
    }

    if (!proof || proof.blob.size < 1024) {
      return { success: false, error: "Chýba platný videozáznam overenia." };
    }

    const baseMime = (proof.blob.type || "video/webm").split(";")[0].trim() || "video/webm";
    const ext = baseMime.includes("mp4")
      ? "mp4"
      : baseMime.includes("quicktime")
        ? "mov"
        : baseMime.includes("matroska")
          ? "mkv"
          : "webm";
    const storagePath = `${userId}/liveness_${Date.now()}_${crypto.randomUUID().toLowerCase()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("media-snippets")
      .upload(storagePath, proof.blob, {
        contentType: baseMime,
        upsert: false,
      });

    if (uploadError) {
      console.warn("[Supabase] Liveness video upload failed:", uploadError);
      return { success: false, error: uploadError.message };
    }

    const { error } = await supabase.functions.invoke("verify-liveness", {
      body: {
        storage_path: storagePath,
        challenge_steps: proof.challengeSteps,
        duration_ms: Math.round(proof.durationMs),
      },
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (error) {
      await supabase.storage
        .from("media-snippets")
        .remove([storagePath])
        .catch(() => {});
      console.warn("[Supabase] Edge function verify-liveness failed:", error);
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err) {
    console.error("[Supabase] recordLivenessVerified error:", err);
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function submitPsychometricsToLedger(
  profileData: Partial<UserProfile>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      return { success: false, error: "No active session" };
    }

    const { error } = await supabase.functions.invoke("submit-psychometrics", {
      body: {
        attachment_style: profileData.attachmentStyle,
        avg_response_time: profileData.avgResponseTime,
        extraversion: profileData.extraversion,
        cognitive_depth: profileData.cognitiveDepth,
        conscientiousness: profileData.conscientiousness,
        hesitated: profileData.hesitated,
        top_priority: profileData.topPriority,
      },
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (error) {
      console.warn("[Supabase] Edge function submit-psychometrics failed:", error);
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err) {
    console.error("[Supabase] submitPsychometricsToLedger error:", err);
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

export async function saveProfileVoiceIntro(
  userId: string,
  blob: Blob,
  durationSeconds: number,
  previousPath?: string | null,
): Promise<{ path: string; url: string; duration: number }> {
  const duration = Math.max(1, Math.min(10, Math.round(durationSeconds)));
  if (!userId || userId === "00000000-0000-0000-0000-000000000001") {
    return {
      path: `${userId}/intro_${Date.now()}_demo.webm`,
      url: URL.createObjectURL(blob),
      duration,
    };
  }

  const baseMime = (blob.type || "audio/webm").split(";")[0].trim().toLowerCase() || "audio/webm";
  const ext = baseMime.includes("mp4")
    ? "mp4"
    : baseMime.includes("aac")
      ? "aac"
      : baseMime.includes("ogg")
        ? "ogg"
        : baseMime.includes("wav")
          ? "wav"
          : "webm";
  const path = `${userId}/intro_${Date.now()}_${crypto.randomUUID().toLowerCase()}.${ext}`;

  const { error: uploadError } = await supabase.storage.from("voice-intros").upload(path, blob, {
    contentType: baseMime,
    upsert: false,
  });
  if (uploadError) throw uploadError;

  const { error: updateError } = await supabase
    .from("profiles")
    .update({
      voice_intro_path: path,
      voice_intro_duration: duration,
    })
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
  if (!userId || userId === "00000000-0000-0000-0000-000000000001") return;

  const { error } = await supabase
    .from("profiles")
    .update({
      voice_intro_path: null,
      voice_intro_duration: null,
    })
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
  videoUrls: (string | null)[],
): Promise<void> {
  if (userId === "00000000-0000-0000-0000-000000000001") {
    console.warn("[Supabase] Skipping saveUserProfile for Demo User");
    return;
  }

  // 1. Update Profile (pre-created by auth trigger)
  // Note: liveness_verified is locked by DB trigger and set by verify-liveness Edge Function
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

  // If update fails or affects 0 rows, fallback to clean insert
  if (profileUpdateError || profileCount === 0) {
    console.warn(
      "[Supabase] Profile update failed or row not found. Trying insert fallback...",
      profileUpdateError,
    );
    const { error: insertError } = await supabase.from("profiles").insert({
      id: userId,
      ...baseProfile,
    });

    if (insertError) {
      console.error("[Supabase] Profile insert fallback failed:", insertError);
      throw insertError;
    }
  }

  // 2. Submit Psychometrics via secure JWT-authenticated function (locks psychometric_ledger)
  const ledgerResult = await submitPsychometricsToLedger(profileData);
  if (!ledgerResult.success) {
    console.warn("[Supabase] Ledger update via Edge Function notice:", ledgerResult.error);
  }

  // 3. Update/Insert Media Snippets
  for (let i = 0; i < videoUrls.length; i++) {
    const url = videoUrls[i];
    if (!url || url.startsWith("blob:")) continue;

    const { error: snippetUpdateError, count: snippetCount } = await supabase
      .from("media_snippets")
      .update({ video_url: url }, { count: "exact" })
      .eq("user_id", userId)
      .eq("slot_index", i + 1);

    if (snippetUpdateError || snippetCount === 0) {
      const { error: snippetInsertError } = await supabase.from("media_snippets").insert({
        user_id: userId,
        slot_index: i + 1,
        video_url: url,
      });

      if (snippetInsertError && !snippetInsertError.message.includes("duplicate key")) {
        console.error(`[Supabase] Snippet ${i + 1} insert failed:`, snippetInsertError);
        throw snippetInsertError;
      }
    }
  }
}

export async function fetchUserProfile(
  userId: string,
): Promise<(UserProfile & { birthDate?: string }) | null> {
  if (!userId || userId === "00000000-0000-0000-0000-000000000001") return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;
  if (!data?.age) return null;

  // Fetch video loops from media_snippets table
  const { data: snippetsData, error: snippetsError } = await supabase
    .from("media_snippets")
    .select("slot_index, video_url")
    .eq("user_id", userId)
    .order("slot_index", { ascending: true });

  if (snippetsError) {
    console.error("[fetchUserProfile] Error fetching media snippets:", snippetsError);
  }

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
    videoUrls, // Attach fetched videos
    status: data.status, // Map status column (ACTIVE | FROZEN)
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
    livenessVerified: data.liveness_verified ?? false,
  };
}

export type SavedMessageRow = {
  id: string;
  match_id: string;
  sender_id: string;
  message_text: string | null;
  reply_context: string | null;
  media_url: string | null;
  duration: number | null;
  created_at: string;
};

export async function saveChatMessage(
  matchId: string,
  senderId: string,
  text: string,
  gifUrl?: string,
  messageId: string = crypto.randomUUID(),
  replyContext?: string,
): Promise<SavedMessageRow> {
  const { data, error } = await supabase
    .from("messages")
    .insert({
      id: messageId,
      match_id: matchId,
      sender_id: senderId,
      message_text: text,
      reply_context: replyContext,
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

export async function removeOwnChatAttachments(userId: string, bucketId: string) {
  const bucket = supabase.storage.from(bucketId);
  for (;;) {
    const { data, error } = await bucket.list(userId, { limit: 100 });
    if (error) throw error;
    if (!data?.length) return;
    const removed = await bucket.remove(data.map(({ name }) => `${userId}/${name}`));
    if (removed.error || !removed.data?.length)
      throw removed.error ?? new Error("Attachment removal did not finish");
  }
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
    .select("id, sender_id, message_text, reply_context, created_at, media_url, duration")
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

  if (error) {
    throw error;
  }

  const rows = (data ?? []).slice(0, CHAT_PAGE_SIZE);
  const oldest = rows.at(-1);
  const olderCursor =
    data && data.length > CHAT_PAGE_SIZE && oldest
      ? { createdAt: oldest.created_at, id: oldest.id }
      : null;
  const orderedRows = rows.reverse();
  const voiceIndices: number[] = [];
  const voicePaths: string[] = [];
  orderedRows.forEach((m, index) => {
    if (m.duration && m.media_url) {
      voiceIndices.push(index);
      voicePaths.push(m.media_url);
    }
  });
  const signedVoiceUrls = voicePaths.length
    ? await getSignedMediaUrls("voice-messages", voicePaths)
    : [];
  const voiceUrlByRowIndex = new Map<number, string>();
  voiceIndices.forEach((rowIdx, i) => {
    voiceUrlByRowIndex.set(rowIdx, signedVoiceUrls[i] ?? "");
  });

  const messages: ChatMessage[] = orderedRows.map((m, index) => {
    const signedAudioUrl = voiceUrlByRowIndex.get(index);
    const media =
      m.duration && m.media_url
        ? signedAudioUrl
          ? { kind: "audio" as const, url: signedAudioUrl, duration: m.duration }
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

function voiceExtensionForMime(mimeType: string): { baseMime: string; ext: string } {
  const baseMime = mimeType.split(";")[0].trim().toLowerCase();
  if (!baseMime) return { baseMime: "audio/wav", ext: "wav" };
  if (baseMime.includes("webm")) return { baseMime, ext: "webm" };
  if (baseMime.includes("ogg")) return { baseMime, ext: "ogg" };
  if (baseMime.includes("mp4")) return { baseMime, ext: "mp4" };
  if (baseMime.includes("aac")) return { baseMime, ext: "aac" };
  return { baseMime, ext: "wav" };
}

export async function uploadVoiceMessageBlob(
  matchId: string,
  senderId: string,
  blob: Blob,
  duration: number,
  messageId: string,
): Promise<SavedMessageRow> {
  const { baseMime, ext } = voiceExtensionForMime(blob.type || "");
  const fileName = `matches/${matchId}/${messageId}.${ext}`;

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

  const { data, error: uploadError } = await supabase.storage
    .from("voice-messages")
    .upload(fileName, blob, {
      contentType: baseMime,
      upsert: false,
    });

  if (uploadError && String(uploadError.statusCode) !== "409") {
    console.error("[uploadVoiceMessageBlob] Upload failed:", uploadError);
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
    console.error("[uploadVoiceMessageBlob] Error saving message row:", dbError);
    throw dbError;
  }

  return dbData;
}
