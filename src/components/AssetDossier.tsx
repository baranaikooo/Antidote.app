import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Brain,
  Check,
  Disc3,
  ExternalLink,
  Eye,
  Heart,
  Loader2,
  Mic,
  Music2,
  Pause,
  Pencil,
  Play,
  Search,
  Settings,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { VideoRecorderModal } from "@/components/VideoRecorderModal";
import { AntidoteLogo } from "@/components/AntidoteLogo";
import { MatchCardIdentity } from "@/components/MatchCardIdentity";
import { ProfileEditor, type ProfileEditorSection } from "@/components/ProfileEditor";
import { ProfileOverview } from "@/components/ProfileOverview";
import { ProfileLivenessVerification } from "@/components/ProfileLivenessVerification";
import { ThemeToggleButton } from "@/components/ThemeToggleButton";
import { VoiceIntroDrawer } from "@/components/VoiceIntroDrawer";
import { VoiceIntroPlayer } from "@/components/VoiceIntroPlayer";
import {
  FEATURED_SONGS,
  isSpotifyTrackUrl,
  matchFeaturedSongs,
  saveFavoriteSong,
  searchFavoriteSongs,
  type FavoriteSong,
  type MusicSearchResult,
} from "@/lib/favorite-song";
import { PRIORITY_CATEGORIES } from "@/lib/priority-categories";
import { type UserProfile } from "@/lib/resonance";
import { useHaptic } from "@/hooks/use-haptics";
import type { ProfileCustomizationAutosave } from "@/hooks/use-profile-customization-autosave";
import { createMediaRecorder, pickVideoMime, stopStream } from "@/lib/media";
import {
  getSignedMediaUrl,
  removeProfileVoiceIntro,
  saveProfileVoiceIntro,
  supabase,
} from "@/lib/supabase";
import { readProfileCustomization } from "@/lib/profile-customization";

interface AssetDossierProps {
  user: UserProfile;
  profileAutosave: ProfileCustomizationAutosave;
  onUpdateUser: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  onBack: () => void;
  onSettings: () => void;
  isDark?: boolean;
  onToggleTheme?: () => void;
}

type ProfileSheet = "editor" | "music" | "personality" | "voice-intro" | null;

const PROFILE_SAVE_MESSAGES = {
  idle: "",
  pending: "Ukladám zmeny…",
  success: "Zmeny sú uložené.",
  waiting: "Čakám na pripojenie.",
  error: "Zmeny sa nepodarilo uložiť.",
};

const ATTACHMENT_LABELS: Record<string, string> = {
  Secure: "Bezpečný",
  Anxious: "Úzkostný",
  Avoidant: "Vyhýbavý",
  Fearful: "Dezorganizovaný",
};

export function AssetDossier({
  user,
  profileAutosave,
  onUpdateUser,
  onBack: _onBack,
  onSettings,
  isDark = false,
  onToggleTheme,
}: AssetDossierProps) {
  const haptic = useHaptic();
  const profileHeader = useRef<HTMLElement>(null);

  useEffect(() => {
    profileHeader.current?.closest(".app-main-viewport")?.scrollTo({ top: 0 });
    profileHeader.current?.querySelector("h1")?.focus({ preventScroll: true });
  }, []);

  const [activeSheet, setActiveSheet] = useState<ProfileSheet>(null);
  const [editor, setEditor] = useState<{
    mode: "edit" | "preview";
    section?: ProfileEditorSection;
  }>({ mode: "edit" });
  const [snippets, setSnippets] = useState<string[]>(user.videoUrls ?? []);
  const snippetsRef = useRef(snippets);
  snippetsRef.current = snippets;
  useEffect(() => {
    setSnippets(user.videoUrls ?? []);
  }, [user.videoUrls]);

  const [recordingIndex, setRecordingIndex] = useState<number | null>(null);
  const restoreEditorSheetRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeUploadIndex, setActiveUploadIndex] = useState<number | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [confirmDeleteIndex, setConfirmDeleteIndex] = useState<number | null>(null);

  // Spotify favorite song state + live search + audio preview player
  const [musicQuery, setMusicQuery] = useState("");
  const [musicResults, setMusicResults] = useState<MusicSearchResult[]>([]);
  const [searchingMusic, setSearchingMusic] = useState(false);
  const [musicSearchError, setMusicSearchError] = useState("");
  const [savingMusic, setSavingMusic] = useState(false);
  const [playingPreviewUrl, setPlayingPreviewUrl] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const musicRequestRef = useRef(0);

  useEffect(() => {
    return () => {
      previewAudioRef.current?.pause();
      previewAudioRef.current = null;
    };
  }, []);

  function stopPreviewAudio() {
    previewAudioRef.current?.pause();
    previewAudioRef.current = null;
    setPlayingPreviewUrl(null);
  }

  function togglePreviewAudio(url: string | null) {
    if (!url) return;
    haptic("tap");
    if (playingPreviewUrl === url) {
      stopPreviewAudio();
      return;
    }
    stopPreviewAudio();
    const audio = new Audio(url);
    audio.addEventListener("ended", () => {
      if (previewAudioRef.current === audio) setPlayingPreviewUrl(null);
    });
    audio.addEventListener("error", () => {
      if (previewAudioRef.current === audio) {
        setPlayingPreviewUrl(null);
        toast.error("Ukážku skladby sa nepodarilo prehrať.");
      }
    });
    previewAudioRef.current = audio;
    setPlayingPreviewUrl(url);
    void audio.play().catch(() => {
      setPlayingPreviewUrl(null);
    });
  }

  async function runMusicSearch(rawQuery: string) {
    const trimmed = rawQuery.trim();
    const reqId = ++musicRequestRef.current;
    if (trimmed.length < 2) {
      setMusicResults([]);
      setMusicSearchError("");
      setSearchingMusic(false);
      return;
    }

    setSearchingMusic(true);
    setMusicSearchError("");
    const localMatches = matchFeaturedSongs(trimmed);

    try {
      const tracks = await searchFavoriteSongs(trimmed);
      if (reqId !== musicRequestRef.current) return;
      if (tracks.length > 0) {
        setMusicResults(tracks);
        setMusicSearchError("");
      } else if (localMatches.length > 0) {
        setMusicResults(localMatches);
        setMusicSearchError("");
      } else {
        setMusicResults([]);
        setMusicSearchError(
          "Nenašla sa žiadna skladba. Skús iný názov alebo vlož odkaz zo Spotify.",
        );
      }
    } catch {
      if (reqId !== musicRequestRef.current) return;
      if (localMatches.length > 0) {
        setMusicResults(localMatches);
        setMusicSearchError("");
      } else {
        setMusicResults([]);
        setMusicSearchError("Vyhľadávanie skladieb teraz zlyhalo. Skús to znova.");
      }
    } finally {
      if (reqId === musicRequestRef.current) {
        setSearchingMusic(false);
      }
    }
  }

  useEffect(() => {
    if (activeSheet !== "music") return;
    const trimmed = musicQuery.trim();
    if (trimmed.length < 2) {
      musicRequestRef.current += 1;
      setMusicResults([]);
      setMusicSearchError("");
      setSearchingMusic(false);
      return;
    }
    const delayMs = isSpotifyTrackUrl(trimmed) ? 50 : 300;
    const timer = window.setTimeout(() => {
      void runMusicSearch(trimmed);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [activeSheet, musicQuery]);

  async function handleMusicSearch(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = musicQuery.trim();
    if (trimmed.length < 2) return;
    haptic("tap");
    await runMusicSearch(trimmed);
  }

  async function handleSelectSong(song: FavoriteSong | null) {
    if (savingMusic) return;
    setSavingMusic(true);
    try {
      const userId = user.id || "00000000-0000-0000-0000-000000000001";
      const saved = await saveFavoriteSong(userId, song);
      stopPreviewAudio();
      onUpdateUser((previous) => (previous ? { ...previous, favoriteSong: saved } : previous));
      haptic("success");
      setActiveSheet(null);
      toast.success(saved ? "Obľúbená skladba uložená." : "Skladba bola odstránená.");
    } catch {
      toast.error("Skladbu sa nepodarilo uložiť. Skús to znova.");
    } finally {
      setSavingMusic(false);
    }
  }

  function openProfileEditor(mode: "edit" | "preview", section?: ProfileEditorSection) {
    haptic("tap");
    setEditor({ mode, section });
    setActiveSheet("editor");
  }

  function updateSnippetSlot(index: number, videoUrl: string) {
    const next = [...snippetsRef.current];
    next[index] = videoUrl;
    snippetsRef.current = next;
    setSnippets(next);
    onUpdateUser((prev) => (prev ? { ...prev, videoUrls: next } : null));
  }

  function startRecording(index: number) {
    haptic("tap");
    // Close the modal profile Drawer first so its focus lock and body pointer-events: none never block the camera modal.
    if (activeSheet === "editor") {
      profileAutosave.flush();
      restoreEditorSheetRef.current = true;
      setActiveSheet(null);
    }
    setRecordingIndex(index);
  }

  function closeRecorder() {
    setRecordingIndex(null);
    if (restoreEditorSheetRef.current) {
      restoreEditorSheetRef.current = false;
      setEditor({ mode: "edit", section: "moments" });
      setActiveSheet("editor");
    }
  }

  async function compressVideo(file: Blob): Promise<Blob> {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const video = document.createElement("video");
      video.src = objectUrl;
      video.muted = true;
      video.playsInline = true;
      video.style.position = "absolute";
      video.style.left = "-9999px";
      video.style.top = "-9999px";
      document.body.appendChild(video);

      let stream: MediaStream | null = null;
      let animationFrameId = 0;
      let stopTimer: number | undefined;
      const cleanup = () => {
        if (stopTimer !== undefined) window.clearTimeout(stopTimer);
        if (animationFrameId) cancelAnimationFrame(animationFrameId);
        stopStream(stream);
        stream = null;
        if (video.parentNode) document.body.removeChild(video);
        URL.revokeObjectURL(objectUrl);
      };

      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = 640;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        cleanup();
        reject(new Error("Could not get canvas context"));
        return;
      }

      video.onloadedmetadata = () => {
        video
          .play()
          .then(() => {
            stream = canvas.captureStream(30);
            const preferredMime = pickVideoMime();
            const mediaRecorder = createMediaRecorder(stream, preferredMime, "video");
            const chunks: Blob[] = [];
            mediaRecorder.ondataavailable = (event) => {
              if (event.data && event.data.size > 0) chunks.push(event.data);
            };
            mediaRecorder.onerror = () => {
              cleanup();
              reject(new Error("MediaRecorder error during compression"));
            };
            mediaRecorder.onstop = () => {
              const finalBlob = new Blob(chunks, {
                type: mediaRecorder.mimeType || preferredMime || "video/webm",
              });
              cleanup();
              if (finalBlob.size < 128) {
                reject(new Error("Compressed video is empty"));
                return;
              }
              resolve(finalBlob);
            };

            function drawFrame() {
              if (!ctx) return;
              if (video.paused || video.ended) {
                if (mediaRecorder.state === "recording") mediaRecorder.stop();
                return;
              }
              const vWidth = video.videoWidth || canvas.width;
              const vHeight = video.videoHeight || canvas.height;
              const targetWidth = canvas.width;
              const targetHeight = canvas.height;
              const vRatio = vWidth / vHeight;
              const targetRatio = targetWidth / targetHeight;
              let sx = 0,
                sy = 0,
                sWidth = vWidth,
                sHeight = vHeight;
              if (vRatio > targetRatio) {
                sWidth = vHeight * targetRatio;
                sx = (vWidth - sWidth) / 2;
              } else {
                sHeight = vWidth / targetRatio;
                sy = (vHeight - sHeight) / 2;
              }
              ctx.drawImage(video, sx, sy, sWidth, sHeight, 0, 0, targetWidth, targetHeight);
              animationFrameId = requestAnimationFrame(drawFrame);
            }

            mediaRecorder.start(250);
            drawFrame();
            const validDurationMs =
              Number.isFinite(video.duration) && video.duration > 0 ? video.duration * 1000 : 3000;
            stopTimer = window.setTimeout(
              () => {
                if (mediaRecorder.state === "recording") {
                  video.pause();
                  mediaRecorder.stop();
                }
              },
              Math.min(3000, validDurationMs),
            );
          })
          .catch((err) => {
            cleanup();
            reject(err);
          });
      };

      video.onerror = (err) => {
        cleanup();
        reject(err);
      };
    });
  }

  async function uploadFileAndSave(index: number, blob: Blob | File) {
    const userId = user.id || "00000000-0000-0000-0000-000000000001";
    if (userId === "00000000-0000-0000-0000-000000000001") {
      const videoUrl = URL.createObjectURL(blob);
      updateSnippetSlot(index, videoUrl);
      return;
    }

    const rawMime = blob.type || "video/webm";
    const mime = rawMime.split(";")[0].trim() || "video/webm";
    const ext = mime.includes("webm") ? "webm" : mime.includes("quicktime") ? "mov" : "mp4";
    const filename = `${userId}/slot_${index + 1}_${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("media-snippets").upload(filename, blob, {
      contentType: mime,
      cacheControl: "3600",
      upsert: true,
    });
    if (error) throw error;

    const { data: signedData, error: signError } = await supabase.storage
      .from("media-snippets")
      .createSignedUrl(filename, 60 * 60 * 24 * 7);
    if (signError || !signedData?.signedUrl) {
      toast.error("Video je uložené, ale náhľad sa nepodarilo načítať.");
      throw signError || new Error("Signed URL failed");
    }

    const videoUrl = signedData.signedUrl;
    const { error: dbError } = await supabase
      .from("media_snippets")
      .upsert(
        { user_id: userId, slot_index: index + 1, video_url: videoUrl },
        { onConflict: "user_id, slot_index" },
      );
    if (dbError) {
      toast.error("Video sa nepodarilo pridať do profilu.");
      throw dbError;
    }

    updateSnippetSlot(index, videoUrl);
  }

  async function saveCapturedSnippet(index: number, blob: Blob) {
    let uploadBlob: Blob = blob;
    const maxLimit = 5 * 1024 * 1024;
    if (
      blob.size > maxLimit &&
      typeof HTMLCanvasElement.prototype.captureStream === "function" &&
      typeof window.MediaRecorder === "function"
    ) {
      try {
        uploadBlob = await compressVideo(blob);
      } catch (compressErr) {
        console.warn("[dossier] camera compression skipped:", compressErr);
      }
    }
    if (uploadBlob.size > maxLimit) {
      throw new Error(
        `Súbor je príliš veľký (${(uploadBlob.size / 1024 / 1024).toFixed(2)} MB). Limit je 5 MB.`,
      );
    }
    await uploadFileAndSave(index, uploadBlob);
  }

  function triggerFileUpload(index: number) {
    haptic("tap");
    setActiveUploadIndex(index);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
      fileInputRef.current.click();
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const index = activeUploadIndex;
    if (index === null) return;
    const file = e.target.files?.[0];
    if (!file) return;

    const isVideo =
      file.type.startsWith("video/") || /\.(mp4|mov|webm|mkv|3gp|m4v|avi)$/i.test(file.name);
    if (!isVideo) {
      toast.error("Vyber súbor s videom.");
      setActiveUploadIndex(null);
      return;
    }

    if (file.size > 30 * 1024 * 1024) {
      toast.error(
        `Súbor je príliš veľký (${(file.size / 1024 / 1024).toFixed(2)} MB). Maximálny limit je 30 MB.`,
      );
      setActiveUploadIndex(null);
      return;
    }

    setIsUploading(true);
    try {
      let uploadBlob: Blob | File = file;
      if (
        typeof HTMLCanvasElement.prototype.captureStream === "function" &&
        typeof window.MediaRecorder === "function"
      ) {
        try {
          uploadBlob = await compressVideo(file);
        } catch (compressErr) {
          console.warn(
            "[dossier] Client-side video compression failed, using original file:",
            compressErr,
          );
        }
      }
      haptic("warning");
      await uploadFileAndSave(index, uploadBlob);
      haptic("success");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Nahrávanie zlyhalo: ${msg}`);
    } finally {
      setIsUploading(false);
      setActiveUploadIndex(null);
    }
  }

  function requestDeleteSnippet(index: number) {
    haptic("tap");
    setConfirmDeleteIndex(index);
  }

  async function confirmDeleteSnippet() {
    if (confirmDeleteIndex === null) return;
    const index = confirmDeleteIndex;
    setConfirmDeleteIndex(null);
    haptic("warning");

    const userId = user.id || "00000000-0000-0000-0000-000000000001";
    if (userId !== "00000000-0000-0000-0000-000000000001") {
      const { error } = await supabase
        .from("media_snippets")
        .delete()
        .eq("user_id", userId)
        .eq("slot_index", index + 1);
      if (error) {
        toast.error("Video sa nepodarilo odstrániť z profilu.");
        return;
      }
    }

    updateSnippetSlot(index, "");
  }

  async function handleSaveVoiceIntro(blob: Blob, duration: number) {
    const userId = user.id || "00000000-0000-0000-0000-000000000001";
    const saved = await saveProfileVoiceIntro(userId, blob, duration, user.voiceIntroPath);
    onUpdateUser((current) =>
      current
        ? {
            ...current,
            voiceIntroPath: saved.path,
            voiceIntroUrl: saved.url,
            voiceIntroDuration: saved.duration,
          }
        : current,
    );
    haptic("success");
    toast.success("Hlasová vizitka bola uložená.");
  }

  async function handleRemoveVoiceIntro() {
    const userId = user.id || "00000000-0000-0000-0000-000000000001";
    await removeProfileVoiceIntro(userId, user.voiceIntroPath);
    onUpdateUser((current) =>
      current
        ? {
            ...current,
            voiceIntroPath: null,
            voiceIntroUrl: null,
            voiceIntroDuration: null,
          }
        : current,
    );
    haptic("tap");
    toast.success("Hlasová vizitka bola odstránená.");
  }

  const minBracketAge = Math.max(18, Math.floor(user.age / 2 + 7));
  const maxBracketAge = Math.floor((user.age - 7) * 2);
  const calculatedBracket = `${minBracketAge} – ${maxBracketAge < minBracketAge ? minBracketAge : maxBracketAge} rokov`;
  const attachmentStyleSlovak = ATTACHMENT_LABELS[user.attachmentStyle || "Secure"] || "Bezpečný";
  const decisionLatencyValue = user.avgResponseTime || 2.45;
  const decisionLatency = `${decisionLatencyValue.toFixed(2)} s (${decisionLatencyValue < 2.5 ? "rýchle" : "rozvážne"})`;
  const cognitiveDepthPct = Math.round((user.cognitiveDepth ?? 0.55) * 100);
  const conscientiousnessPct = Math.round((user.conscientiousness ?? 0.5) * 100);
  const extraversionPct = Math.round((user.extraversion ?? 0.5) * 100);
  const customization =
    user.customization ?? readProfileCustomization(null, null, null, user.sharedReflection);
  const filledVideosCount = snippets.filter(Boolean).length;
  const topPriorityLabel = PRIORITY_CATEGORIES.find((c) => c.id === user.topPriority)?.label;
  const hasVoiceIntro = Boolean(user.voiceIntroUrl || user.voiceIntroPath);
  const [fallbackVoiceIntroUrl, setFallbackVoiceIntroUrl] = useState<string | null>(null);
  const [loadingFallbackVoice, setLoadingFallbackVoice] = useState(false);

  useEffect(() => {
    const path = user.voiceIntroPath ?? null;
    if (user.voiceIntroUrl || !path || typeof getSignedMediaUrl !== "function") {
      setFallbackVoiceIntroUrl(null);
      setLoadingFallbackVoice(false);
      return;
    }
    let active = true;
    setLoadingFallbackVoice(true);
    void getSignedMediaUrl("voice-intros", path)
      .then((url) => {
        if (active) {
          setFallbackVoiceIntroUrl(url || null);
          setLoadingFallbackVoice(false);
        }
      })
      .catch(() => {
        if (active) {
          setFallbackVoiceIntroUrl(null);
          setLoadingFallbackVoice(false);
        }
      });
    return () => {
      active = false;
    };
  }, [user.voiceIntroPath, user.voiceIntroUrl]);

  const resolvedVoiceIntroUrl = user.voiceIntroUrl || fallbackVoiceIntroUrl;
  const song = user.favoriteSong ?? null;
  const saveStatus = profileAutosave.status;
  const saveFeedback = (
    <>
      <p
        role="status"
        className={
          saveStatus === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"
        }
      >
        {PROFILE_SAVE_MESSAGES[saveStatus]}
      </p>
      {saveStatus === "error" && (
        <button type="button" className="profile-section-action" onClick={profileAutosave.retry}>
          Skúsiť znova
        </button>
      )}
    </>
  );

  return (
    <>
      <div className="personal-screen profile-page">
        <header ref={profileHeader} className="profile-header">
          <div className="discover-topline">
            <AntidoteLogo markClassName="h-6" />
          </div>
          <div className="profile-title-row">
            <div className="flex min-w-0 items-center gap-2.5">
              <h1 tabIndex={-1} className="profile-heading">
                Môj profil
              </h1>
              <span className="settings-status-pill" data-ok="true">
                Aktívny
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {onToggleTheme && (
                <ThemeToggleButton isDark={Boolean(isDark)} onToggle={onToggleTheme} />
              )}
              <button
                type="button"
                onClick={() => {
                  haptic("tap");
                  onSettings();
                }}
                aria-label="Nastavenia"
                className="profile-settings-button"
              >
                <Settings className="size-5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        <article
          className="profile-identity"
          data-tone={user.topPriority}
          aria-label="Základné údaje profilu"
        >
          <MatchCardIdentity
            name={user.name}
            age={user.age}
            city={user.city}
            orbSeed={user.id || user.name}
            heading="h2"
          />

          <div className="profile-identity-meta" aria-label="Súhrn profilu">
            {topPriorityLabel && (
              <span className="match-card-compat-badge">Priorita: {topPriorityLabel}</span>
            )}
            <span className="match-card-compat-chip" data-shared={hasVoiceIntro || undefined}>
              {hasVoiceIntro ? "Hlasovka nahratá" : "Hlasovka chýba"}
            </span>
            <span
              className="match-card-compat-chip"
              data-shared={filledVideosCount > 0 || undefined}
            >
              Videá {filledVideosCount}/4
            </span>
          </div>

          <div className="profile-card-actions">
            <button
              type="button"
              className="profile-edit-action"
              onClick={() => openProfileEditor("edit")}
            >
              <Pencil className="size-4" aria-hidden="true" /> Upraviť profil
            </button>
            <button
              type="button"
              className="profile-preview-action"
              onClick={() => openProfileEditor("preview")}
            >
              <Eye className="size-4" aria-hidden="true" /> Náhľad
            </button>
          </div>
        </article>

        <section className="profile-overview" aria-label="Obsah profilu">
          {user.id && <ProfileLivenessVerification key={user.id} userId={user.id} />}
          <section
            className="profile-panel profile-voice-intro"
            aria-labelledby="profile-voice-intro-heading"
          >
            <div className="profile-panel-heading">
              <h3 id="profile-voice-intro-heading">Hlasová vizitka</h3>
              <button
                type="button"
                className="profile-section-action"
                aria-label={hasVoiceIntro ? "Zmeniť hlasovú vizitku" : "Nahrať hlasovú vizitku"}
                onClick={() => {
                  haptic("tap");
                  setActiveSheet("voice-intro");
                }}
              >
                <Mic size={16} aria-hidden="true" />
                {hasVoiceIntro ? "Zmeniť" : "Nahrať (10 s)"}
              </button>
            </div>
            {hasVoiceIntro ? (
              <VoiceIntroPlayer
                url={resolvedVoiceIntroUrl}
                duration={user.voiceIntroDuration}
                loading={loadingFallbackVoice}
                title="Tvoj hlas na karte"
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                Nahraj krátky 10-sekundový pozdrav, ktorý si ostatní vypočujú priamo na tvojej karte
                v Spojeniach.
              </p>
            )}
          </section>

          <ProfileOverview
            customization={customization}
            snippets={snippets}
            name={user.name}
            age={user.age}
            busy={isUploading}
            onEdit={(section) => openProfileEditor("edit", section)}
            onRecord={startRecording}
            onUpload={triggerFileUpload}
            onRemove={requestDeleteSnippet}
            onCustomizationChange={profileAutosave.schedule}
          />
          {activeSheet !== "editor" &&
            (saveStatus === "error" || saveStatus === "waiting") &&
            saveFeedback}

          <section className="profile-panel profile-music" aria-labelledby="profile-music-heading">
            <div className="flex items-center justify-between gap-2">
              <h3 className="profile-bento-spotify-badge" id="profile-music-heading">
                <span className="profile-bento-spotify-dot" aria-hidden="true" />
                Spotify · Obľúbená skladba
              </h3>
              {song && (
                <button
                  type="button"
                  onClick={() => {
                    haptic("tap");
                    setActiveSheet("music");
                  }}
                  className="profile-bento-edit-link"
                >
                  Zmeniť
                </button>
              )}
            </div>

            {song ? (
              <div className="profile-bento-song-row">
                <div className="profile-bento-song-cover">
                  {song.artworkUrl ? (
                    <img
                      src={song.artworkUrl}
                      alt={`${song.title} – ${song.artist}`}
                      className="size-full object-cover"
                    />
                  ) : (
                    <Disc3 className="size-6 text-muted-foreground" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-base font-bold text-foreground">
                    {song.title}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">{song.artist}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {song.previewUrl && (
                    <button
                      type="button"
                      onClick={() => togglePreviewAudio(song.previewUrl)}
                      aria-label={
                        playingPreviewUrl === song.previewUrl
                          ? `Pozastaviť ukážku ${song.title}`
                          : `Prehrať ukážku ${song.title}`
                      }
                      className="profile-bento-play-btn"
                      data-playing={playingPreviewUrl === song.previewUrl}
                    >
                      {playingPreviewUrl === song.previewUrl ? (
                        <Pause className="size-4" aria-hidden="true" />
                      ) : (
                        <Play className="size-4" aria-hidden="true" />
                      )}
                    </button>
                  )}
                  <a
                    href={song.spotifyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Otvoriť ${song.title} v Spotify`}
                    className="profile-bento-open-spotify"
                  >
                    <ExternalLink className="size-4" aria-hidden="true" />
                  </a>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="min-w-0 flex-1">
                  <p className="font-display text-base font-bold text-foreground">
                    Pridaj svoju hymnu zo Spotify
                  </p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Vyhľadaj skladbu alebo vlož odkaz zo Spotify.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    haptic("tap");
                    setActiveSheet("music");
                  }}
                  className="personal-action shrink-0 inline-flex items-center gap-2"
                >
                  <Music2 className="size-4" aria-hidden="true" />
                  Vybrať skladbu
                </button>
              </div>
            )}
          </section>
          <section
            className="profile-panel profile-personality"
            aria-labelledby="profile-personality-heading"
          >
            <div className="profile-panel-heading">
              <h3 id="profile-personality-heading">Osobnosť</h3>
              <button
                type="button"
                className="profile-section-action"
                onClick={() => {
                  haptic("tap");
                  setActiveSheet("personality");
                }}
              >
                <Brain size={16} aria-hidden="true" /> Podrobnosti
              </button>
            </div>
            <p className="font-semibold text-foreground">{attachmentStyleSlovak}</p>
            <p className="text-sm text-muted-foreground">Hĺbka {cognitiveDepthPct} %</p>
          </section>
        </section>
      </div>

      <Drawer
        open={activeSheet === "editor"}
        onOpenChange={(open) => {
          if (!open) {
            profileAutosave.flush();
            setActiveSheet(null);
          }
        }}
      >
        <DrawerContent className="mx-auto flex max-h-[88dvh] max-w-lg flex-col border-border bg-card text-foreground">
          <DrawerHeader className="flex items-center justify-between gap-3 text-left">
            <div>
              <DrawerTitle className="font-display text-xl">Tvoj profil</DrawerTitle>
              {saveFeedback}
              <DrawerDescription className="sr-only">
                Uprav otázky a videomomenty alebo si otvor náhľad profilu.
              </DrawerDescription>
            </div>
            <DrawerClose asChild>
              <button
                type="button"
                className="personal-icon-button shrink-0"
                aria-label="Zavrieť editor profilu"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </DrawerClose>
          </DrawerHeader>
          <div
            data-vaul-no-drag
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y"
          >
            <ProfileEditor
              user={user}
              snippets={snippets}
              initialMode={editor.mode}
              initialSection={editor.section}
              initialCustomization={customization}
              onChange={profileAutosave.schedule}
              onBlur={profileAutosave.flush}
              onRecord={startRecording}
              onUpload={triggerFileUpload}
              onRemove={requestDeleteSnippet}
              busy={isUploading}
            />
          </div>
        </DrawerContent>
      </Drawer>

      {/* Bottom Sheet: Spotify Favorite Music Picker */}
      <Drawer
        open={activeSheet === "music"}
        onOpenChange={(open) => {
          if (!open) {
            stopPreviewAudio();
            setActiveSheet(null);
          }
        }}
      >
        <DrawerContent className="mx-auto flex max-h-[88dvh] max-w-lg flex-col rounded-t-[1.75rem] border-border bg-card text-foreground">
          <DrawerHeader className="shrink-0 pb-2">
            <DrawerTitle className="font-display text-xl">Obľúbená skladba zo Spotify</DrawerTitle>
            <DrawerDescription>
              Vyber z návrhov nižšie, napíš meno interpreta alebo vlož odkaz zo Spotify.
            </DrawerDescription>
          </DrawerHeader>

          <form
            onSubmit={(e) => void handleMusicSearch(e)}
            className="flex shrink-0 gap-2 px-4 pb-2"
          >
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                value={musicQuery}
                onChange={(e) => setMusicQuery(e.target.value)}
                placeholder="Názov skladby alebo link zo Spotify…"
                aria-label="Vyhľadať skladbu alebo vložiť odkaz zo Spotify"
                className="profile-bento-music-input"
              />
            </div>
            <button
              type="submit"
              disabled={searchingMusic || musicQuery.trim().length < 2}
              className="profile-bento-search-btn shrink-0"
            >
              {searchingMusic ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                "Hľadať"
              )}
            </button>
          </form>

          <div
            data-vaul-no-drag=""
            className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain touch-pan-y px-4 pb-2"
          >
            {musicSearchError && (
              <p role="alert" className="text-sm text-destructive">
                {musicSearchError}
              </p>
            )}

            {(() => {
              const trimmed = musicQuery.trim();
              const isDefaultView = trimmed.length < 2;
              const instantLocal = isDefaultView ? FEATURED_SONGS : matchFeaturedSongs(trimmed);
              const displayedTracks = isDefaultView
                ? FEATURED_SONGS
                : musicResults.length > 0
                  ? musicResults
                  : searchingMusic
                    ? instantLocal
                    : [];

              const headingLabel = isDefaultView
                ? "Odporúčané skladby"
                : searchingMusic
                  ? "Hľadám skladby…"
                  : displayedTracks.length > 0
                    ? "Návrhy pre tvoj profil"
                    : "";

              return (
                <>
                  {headingLabel && (
                    <p className="text-xs font-semibold text-muted-foreground" role="status">
                      {headingLabel}
                    </p>
                  )}

                  {displayedTracks.length > 0 && (
                    <ul className="space-y-3">
                      {displayedTracks.map((track) => {
                        const isCurrent =
                          song?.title === track.title && song?.artist === track.artist;
                        const isPlaying = Boolean(
                          track.previewUrl && playingPreviewUrl === track.previewUrl,
                        );
                        return (
                          <li
                            key={track.id}
                            className="flex items-center gap-3 rounded-2xl border border-border/60 bg-muted/75 p-3"
                          >
                            <div className="size-12 shrink-0 overflow-hidden rounded-xl bg-background">
                              {track.artworkUrl ? (
                                <img
                                  src={track.artworkUrl}
                                  alt=""
                                  className="size-full object-cover"
                                />
                              ) : (
                                <div className="grid size-full place-items-center text-muted-foreground">
                                  <Disc3 className="size-5" aria-hidden="true" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-bold text-foreground">
                                {track.title}
                              </p>
                              <p className="truncate text-xs text-muted-foreground">
                                {track.artist}
                              </p>
                            </div>
                            {track.previewUrl && (
                              <button
                                type="button"
                                onClick={() => togglePreviewAudio(track.previewUrl)}
                                aria-label={
                                  isPlaying
                                    ? `Pozastaviť ukážku ${track.title}`
                                    : `Prehrať ukážku ${track.title}`
                                }
                                className="profile-bento-play-btn shrink-0"
                                data-playing={isPlaying}
                              >
                                {isPlaying ? (
                                  <Pause className="size-4" aria-hidden="true" />
                                ) : (
                                  <Play className="size-4" aria-hidden="true" />
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={savingMusic}
                              onClick={() => void handleSelectSong(track)}
                              data-selected={isCurrent}
                              className="profile-bento-select-btn shrink-0"
                            >
                              {isCurrent ? (
                                <>
                                  <Check className="size-4" aria-hidden="true" />
                                  <span>Vybraná</span>
                                </>
                              ) : (
                                "Vybrať"
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              );
            })()}

            {song && (
              <button
                type="button"
                disabled={savingMusic}
                onClick={() => void handleSelectSong(null)}
                className="settings-danger-row w-full justify-center"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                <span>Odstrániť skladbu z profilu</span>
              </button>
            )}
          </div>

          <DrawerFooter className="shrink-0">
            <DrawerClose asChild>
              <button type="button" className="personal-action w-full justify-center">
                Zavrieť
              </button>
            </DrawerClose>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      {/* Bottom Sheet: Personality Stats */}
      <Drawer
        open={activeSheet === "personality"}
        onOpenChange={(open) => {
          if (!open) setActiveSheet(null);
        }}
      >
        <DrawerContent className="mx-auto max-w-lg rounded-t-[1.75rem] border-border bg-card text-foreground">
          <DrawerHeader>
            <DrawerTitle className="font-display text-xl">Tvoja osobnosť</DrawerTitle>
            <DrawerDescription>Výsledky z úvodného kognitívneho profilu.</DrawerDescription>
          </DrawerHeader>
          <div className="space-y-3.5 px-4 pb-2 text-sm">
            <div className="flex items-center justify-between border-b border-foreground/10 pb-2.5">
              <span className="text-muted-foreground">Štýl väzby</span>
              <span className="rounded-full bg-accent/15 px-2.5 py-0.5 font-semibold text-accent-ink">
                {attachmentStyleSlovak}
              </span>
            </div>
            <div className="space-y-1.5 border-b border-foreground/10 pb-2.5">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Hĺbka uvažovania</span>
                <span className="font-semibold tabular-nums">{cognitiveDepthPct} %</span>
              </div>
              <div
                className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                aria-hidden="true"
              >
                <div
                  className="h-full rounded-full bg-accent"
                  style={{ width: `${cognitiveDepthPct}%` }}
                />
              </div>
            </div>
            <div className="space-y-1.5 border-b border-foreground/10 pb-2.5">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Svedomitosť</span>
                <span className="font-semibold tabular-nums">{conscientiousnessPct} %</span>
              </div>
              <div
                className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                aria-hidden="true"
              >
                <div
                  className="h-full rounded-full bg-accent"
                  style={{ width: `${conscientiousnessPct}%` }}
                />
              </div>
            </div>
            <div className="space-y-1.5 border-b border-foreground/10 pb-2.5">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Extraverzia</span>
                <span className="font-semibold tabular-nums">{extraversionPct} %</span>
              </div>
              <div
                className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                aria-hidden="true"
              >
                <div
                  className="h-full rounded-full bg-accent"
                  style={{ width: `${extraversionPct}%` }}
                />
              </div>
            </div>
            <div className="flex justify-between border-b border-foreground/10 pb-2.5">
              <span className="text-muted-foreground">Tempo rozhodovania</span>
              <span className="font-semibold tabular-nums">{decisionLatency}</span>
            </div>
            <div className="flex justify-between pt-0.5">
              <span className="text-muted-foreground">Vekové rozpätie zhôd</span>
              <span className="font-semibold tabular-nums">{calculatedBracket}</span>
            </div>
          </div>
          <DrawerFooter>
            <DrawerClose asChild>
              <button type="button" className="personal-action w-full justify-center">
                Zavrieť
              </button>
            </DrawerClose>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      {/* Bottom Sheet: Confirm Delete Video Snippet */}
      <Drawer
        open={confirmDeleteIndex !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteIndex(null);
        }}
      >
        <DrawerContent className="mx-auto max-w-md rounded-t-[1.75rem] border-border bg-card text-foreground">
          <DrawerHeader>
            <DrawerTitle className="flex items-center gap-2 font-display text-xl text-destructive">
              <Trash2 className="size-5 shrink-0" aria-hidden="true" />
              <span>
                {confirmDeleteIndex !== null
                  ? `Odstrániť video ${confirmDeleteIndex + 1}?`
                  : "Odstrániť video?"}
              </span>
            </DrawerTitle>
            <DrawerDescription>
              Tento krátky moment vymažeš z profilu a môžeš kedykoľvek nahrať nový.
            </DrawerDescription>
          </DrawerHeader>
          <DrawerFooter className="gap-2 pt-2">
            <button
              type="button"
              onClick={() => void confirmDeleteSnippet()}
              className="personal-action personal-danger w-full justify-center rounded-full"
            >
              Odstrániť video
            </button>
            <DrawerClose asChild>
              <button
                type="button"
                onClick={() => setConfirmDeleteIndex(null)}
                className="personal-action w-full justify-center rounded-full"
              >
                Zrušiť
              </button>
            </DrawerClose>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      <input
        type="file"
        ref={fileInputRef}
        accept="video/*,video/mp4,video/quicktime,video/webm,video/3gpp,video/x-matroska"
        className="hidden"
        onChange={handleFileChange}
      />

      <VideoRecorderModal
        slotIndex={recordingIndex}
        title="Nahrať moment"
        onCapture={saveCapturedSnippet}
        onClose={closeRecorder}
      />

      <VoiceIntroDrawer
        open={activeSheet === "voice-intro"}
        onOpenChange={(open) => {
          if (!open) setActiveSheet(null);
        }}
        hasExisting={Boolean(user.voiceIntroUrl)}
        onSave={handleSaveVoiceIntro}
        onRemove={handleRemoveVoiceIntro}
      />

      {isUploading &&
        createPortal(
          <div className="fixed inset-0 z-[200] flex flex-col items-center justify-center bg-background/90 p-4 backdrop-blur-sm">
            <div className="editorial-dock w-full max-w-xs space-y-3 p-6 text-center animate-fade-up">
              <Loader2 className="mx-auto size-8 animate-spin text-accent-ink" aria-hidden="true" />
              <h3 className="font-display text-base font-bold text-foreground">Spracúvam video…</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Komprimujem a ukladám tvoj moment. Môže to trvať niekoľko sekúnd.
              </p>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
