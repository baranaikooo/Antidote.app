import { DisclosureSummary } from "@/components/ui/disclosure-summary";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { AndroidUpdateSettings } from "@/components/UpdateNotice";
import MessageNotificationSettings from "@/components/MessageNotificationSettings";
import React, { useState, useEffect } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  LogOut,
  Trash2,
  Camera,
  Mic,
  Compass,
  Snowflake,
  Bell,
  Sun,
  Moon,
  Monitor,
  ChevronRight,
} from "lucide-react";
import { UserProfile, ThemeMode } from "@/lib/resonance";
import { useHaptic } from "@/hooks/use-haptics";
import { removeOwnChatAttachments, supabase } from "@/lib/supabase";
import { clearVoiceDrafts } from "@/lib/voice-drafts";
import { QUESTION_VOICE_BUCKET } from "@/lib/shared-question";
import { BackgroundGeoEngine } from "@/lib/geo";

interface SystemConfigProps {
  user: UserProfile;
  onUpdateUser: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  theme: ThemeMode;
  onBack: () => void;
  onTheme: (m: ThemeMode) => void;
  onOpenTerms: () => void;
  onOpenPrivacy: () => void;
  onOpenCookies: () => void;
  onOpenContact: () => void;
}

export function SystemConfig({
  user,
  onUpdateUser,
  theme,
  onBack,
  onTheme,
  onOpenTerms,
  onOpenPrivacy,
  onOpenCookies,
  onOpenContact,
}: SystemConfigProps) {
  const haptic = useHaptic();

  // Hardware permissions states
  const [micPermission, setMicPermission] = useState<"granted" | "denied" | "prompt">("prompt");
  const [camPermission, setCamPermission] = useState<"granted" | "denied" | "prompt">("prompt");
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lon: number } | null>(
    user.coords ?? null,
  );
  const [isGpsLoading, setIsGpsLoading] = useState(false);

  // Alerts states

  // Market freeze state
  const [isFrozen, setIsFrozen] = useState(user.status === "FROZEN");

  // Local personalization states
  const [hapticProfile, setHapticProfile] = useState<"STEALTH" | "TACTILE" | "MECHANICAL">(
    user.haptic_profile ||
      (localStorage.getItem("reson_haptic_profile") as
        "STEALTH" | "TACTILE" | "MECHANICAL" | null) ||
      "TACTILE",
  );
  const [geoDensity, setGeoDensity] = useState<"ECO_5KM" | "BALANCED_2KM" | "HIGH_FREQ_500M">(
    user.geo_density ||
      (localStorage.getItem("reson_geo_density") as
        "ECO_5KM" | "BALANCED_2KM" | "HIGH_FREQ_500M" | null) ||
      "BALANCED_2KM",
  );
  const [uiSpeed, setUiSpeed] = useState<"TYPEWRITER_ANIMATED" | "INSTANT_RAW">(
    user.ui_speed ||
      (localStorage.getItem("reson_ui_speed") as "TYPEWRITER_ANIMATED" | "INSTANT_RAW" | null) ||
      "TYPEWRITER_ANIMATED",
  );

  // Confirmation states to avoid native blocking alerts/confirms (which Capacitor can ignore)
  const [showWipeConfirm, setShowWipeConfirm] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [freezeMessage, setFreezeMessage] = useState<string | null>(null);

  // Sync initial database settings to state and local storage on mount/update
  useEffect(() => {
    if (user.haptic_profile) {
      setHapticProfile(user.haptic_profile);
      localStorage.setItem("reson_haptic_profile", user.haptic_profile);
    }
    if (user.geo_density) {
      setGeoDensity(user.geo_density);
      localStorage.setItem("reson_geo_density", user.geo_density);
      BackgroundGeoEngine.setDistanceFilter(user.geo_density);
    }
    if (user.ui_speed) {
      setUiSpeed(user.ui_speed);
      localStorage.setItem("reson_ui_speed", user.ui_speed);
    }
  }, [user.haptic_profile, user.geo_density, user.ui_speed]);

  async function handleUpdateHapticProfile(val: "STEALTH" | "TACTILE" | "MECHANICAL") {
    setHapticProfile(val);
    localStorage.setItem("reson_haptic_profile", val);
    haptic("tap");

    if (user.id && user.id !== "00000000-0000-0000-0000-000000000001") {
      const { error } = await supabase
        .from("profiles")
        .update({ haptic_profile: val })
        .eq("id", user.id);
      if (error) {
        console.error("[settings] failed to save haptic profile in database:", error);
      }
    }
    onUpdateUser((prev) => (prev ? { ...prev, haptic_profile: val } : null));
  }

  async function handleUpdateGeoDensity(val: "ECO_5KM" | "BALANCED_2KM" | "HIGH_FREQ_500M") {
    setGeoDensity(val);
    localStorage.setItem("reson_geo_density", val);
    BackgroundGeoEngine.setDistanceFilter(val);
    haptic("tap");

    if (user.id && user.id !== "00000000-0000-0000-0000-000000000001") {
      const { error } = await supabase
        .from("profiles")
        .update({ geo_density: val })
        .eq("id", user.id);
      if (error) {
        console.error("[settings] failed to save geo density in database:", error);
      }
    }
    onUpdateUser((prev) => (prev ? { ...prev, geo_density: val } : null));
  }

  async function handleUpdateUiSpeed(val: "TYPEWRITER_ANIMATED" | "INSTANT_RAW") {
    setUiSpeed(val);
    localStorage.setItem("reson_ui_speed", val);
    haptic("tap");

    if (user.id && user.id !== "00000000-0000-0000-0000-000000000001") {
      const { error } = await supabase.from("profiles").update({ ui_speed: val }).eq("id", user.id);
      if (error) {
        console.error("[settings] failed to save UI speed in database:", error);
      }
    }
    onUpdateUser((prev) => (prev ? { ...prev, ui_speed: val } : null));
  }

  // Fetch permissions status on mount
  useEffect(() => {
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions
        .query({ name: "microphone" as PermissionName })
        .then((result) => {
          setMicPermission(result.state);
          result.onchange = () => setMicPermission(result.state);
        })
        .catch(() => {});

      navigator.permissions
        .query({ name: "camera" as PermissionName })
        .then((result) => {
          setCamPermission(result.state);
          result.onchange = () => setCamPermission(result.state);
        })
        .catch(() => {});
    }
  }, []);

  function saveFilterChange<K extends keyof UserProfile>(key: K, value: UserProfile[K]) {
    onUpdateUser((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        [key]: value,
      };
    });
  }

  // Refresh Geolocation coordinates
  function handleRefreshCoordinates() {
    haptic("tap");
    setIsGpsLoading(true);

    if (!navigator.geolocation) {
      toast.error("Tento prehliadač nevie zistiť tvoju polohu.");
      setIsGpsLoading(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const newCoords = { lat: latitude, lon: longitude };
        setGpsCoords(newCoords);
        saveFilterChange("coords", newCoords);
        setIsGpsLoading(false);
        haptic("success");
        toast.success("Poloha bola aktualizovaná.");
      },
      (err) => {
        console.error("[config] GPS refresh error:", err);
        toast.error("Polohu sa nepodarilo zistiť. Zapni polohu v zariadení a povoľ k nej prístup.");
        setIsGpsLoading(false);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 10000,
      },
    );
  }

  // Market Freeze Toggle (hides profile without EV penalty)
  async function handleToggleFreeze() {
    haptic("warning");
    const nextState = !isFrozen;
    setIsFrozen(nextState);

    if (user.id && user.id !== "00000000-0000-0000-0000-000000000001") {
      const { error } = await supabase
        .from("profiles")
        .update({ status: nextState ? "FROZEN" : "ACTIVE" })
        .eq("id", user.id);

      if (error) {
        console.error("[settings] failed to toggle freeze in database:", error);
        setFreezeMessage("Viditeľnosť profilu sa nepodarilo zmeniť.");
        setIsFrozen(!nextState); // rollback
        return;
      }
    }

    onUpdateUser((prev) => (prev ? { ...prev, status: nextState ? "FROZEN" : "ACTIVE" } : null));

    setFreezeMessage(
      nextState ? "Tvoj profil je dočasne skrytý." : "Ostatní už znova vidia tvoj profil.",
    );
    setTimeout(() => {
      setFreezeMessage(null);
    }, 4000);
  }

  // Account Management
  async function executeLogout() {
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error("Odhlásenie sa nepodarilo. Skús to znova.");
      return;
    }
    await clearVoiceDrafts().catch(() => {});
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
    location.reload();
  }

  async function executeDataWipe() {
    if (user.id && user.id !== "00000000-0000-0000-0000-000000000001") {
      try {
        await Promise.all([
          removeOwnChatAttachments(user.id, "chat-images"),
          removeOwnChatAttachments(user.id, QUESTION_VOICE_BUCKET),
          removeOwnChatAttachments(user.id, "media-snippets"),
          removeOwnChatAttachments(user.id, "voice-intros"),
        ]);
      } catch (error) {
        console.error("[settings] failed to delete user storage files:", error);
        setFreezeMessage("Prílohy z účtu sa nepodarilo zmazať. Skús to znova.");
        setShowWipeConfirm(false);
        return;
      }
      const { error } = await supabase.rpc("delete_own_user");

      if (error) {
        console.error("[settings] failed to delete account from database:", error);
        setFreezeMessage(
          "Chyba: Nepodarilo sa zmazať účet z databázy. Detail: " +
            (error.message || JSON.stringify(error)),
        );
        setShowWipeConfirm(false);
        return;
      }
    }

    await executeLogout();
  }

  return (
    <div className="personal-screen">
      <header className="personal-header">
        <button
          type="button"
          onClick={onBack}
          className="personal-action mb-3 inline-flex items-center gap-2"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Profil
        </button>
        <h1 className="personal-title">Nastavenia</h1>
      </header>

      <section className="personal-section settings-feature" aria-labelledby="preferences-title">
        <h2 id="preferences-title" className="personal-heading mb-3">
          Prispôsobenie
        </h2>
        <div className="personal-setting">
          <span className="font-medium">Vzhľad</span>
          <div className="theme-choices" role="group" aria-label="Vzhľad aplikácie">
            {(
              [
                ["system", "Systém", Monitor],
                ["light", "Svetlý", Sun],
                ["dark", "Tmavý", Moon],
              ] as const
            ).map(([mode, label, Icon]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={theme === mode}
                onClick={() => {
                  haptic("tap");
                  onTheme(mode);
                }}
                className="theme-choice"
              >
                <span className="theme-preview" data-mode={mode} aria-hidden="true">
                  <span className="theme-preview-header">
                    <span />
                  </span>
                  <span className="theme-preview-message" />
                  <span className="theme-preview-message" />
                  <span className="theme-preview-composer">
                    <span />
                  </span>
                </span>
                <span className="theme-choice-label">
                  <Icon className="size-4" aria-hidden="true" />
                  {label}
                </span>
              </button>
            ))}
          </div>
        </div>
        <div className="personal-setting">
          <span className="font-medium">Odozva na dotyk</span>
          <div className="personal-segments" role="group" aria-label="Haptická odozva">
            {(
              [
                ["STEALTH", "Vypnutá"],
                ["TACTILE", "Vyvážená"],
                ["MECHANICAL", "Výrazná"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={hapticProfile === value}
                onClick={() => handleUpdateHapticProfile(value)}
                className="personal-segment"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {user.id && <MessageNotificationSettings key={user.id} userId={user.id} />}

      <details className="personal-section settings-disclosure">
        <DisclosureSummary className="personal-summary">
          <span>
            <span className="personal-heading">Súkromie a povolenia</span>
            <span className="summary-detail">Kamera, mikrofón a poloha</span>
          </span>
        </DisclosureSummary>
        <div className="personal-row">
          <span>
            <Mic className="size-5" /> Mikrofón
          </span>
          <span className="settings-status-pill" data-ok={micPermission === "granted"}>
            {micPermission === "granted" ? "Povolený" : "Nepovolený"}
          </span>
        </div>
        <div className="personal-row">
          <span>
            <Camera className="size-5" /> Kamera
          </span>
          <span className="settings-status-pill" data-ok={camPermission === "granted"}>
            {camPermission === "granted" ? "Povolená" : "Nepovolená"}
          </span>
        </div>
        <button
          type="button"
          onClick={handleRefreshCoordinates}
          disabled={isGpsLoading}
          className="personal-link"
        >
          <span>
            <Compass className="size-5 shrink-0" />
            {isGpsLoading ? "Vyhľadávam polohu…" : "Aktualizovať polohu"}
          </span>
          <span className="settings-status-pill" data-ok={Boolean(gpsCoords)}>
            {gpsCoords ? "Dostupná" : "Nezistená"}
          </span>
        </button>
        <p className="personal-row justify-start py-3 text-foreground/75">
          <Bell className="size-5 shrink-0" aria-hidden="true" />
          <span>Upozornenia na neaktivitu a koniec hlasového chatu sú zapnuté.</span>
        </p>
      </details>

      <details className="personal-section settings-disclosure">
        <DisclosureSummary className="personal-summary">
          <span>
            <span className="personal-heading">Informácie</span>
            <span className="summary-detail">Podmienky, súkromie a kontakt</span>
          </span>
        </DisclosureSummary>
        {(
          [
            ["Podmienky používania", onOpenTerms],
            ["Ochrana súkromia", onOpenPrivacy],
            ["Lokálne úložisko", onOpenCookies],
            ["Kontakt", onOpenContact],
          ] as const
        ).map(([label, action]) => (
          <button
            key={label}
            type="button"
            onClick={() => {
              haptic("tap");
              action();
            }}
            className="personal-link"
          >
            <span>{label}</span>
            <ChevronRight className="size-5" aria-hidden="true" />
          </button>
        ))}
      </details>

      <details className="personal-section settings-disclosure">
        <DisclosureSummary className="personal-summary">
          <span>
            <span className="personal-heading">Účet</span>
            <span className="summary-detail">
              {isFrozen ? "Profil je skrytý" : "Profil je viditeľný"}
            </span>
          </span>
        </DisclosureSummary>
        {freezeMessage && (
          <p role="status" className="mb-3 text-foreground/75">
            {freezeMessage}
          </p>
        )}
        <button
          type="button"
          onClick={handleToggleFreeze}
          aria-pressed={isFrozen}
          className="personal-link"
        >
          <span>
            <Snowflake className="size-5" aria-hidden="true" />
            Skryť profil
          </span>
          <span className="settings-status-pill" data-ok={isFrozen} aria-hidden="true">
            {isFrozen ? "Zapnuté" : "Vypnuté"}
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            haptic("warning");
            setShowLogoutConfirm(true);
          }}
          className="personal-link"
        >
          <span>
            <LogOut className="size-5" />
            Odhlásiť sa
          </span>
          <ChevronRight className="size-5" />
        </button>
        <button
          type="button"
          onClick={() => {
            haptic("destructive");
            setShowWipeConfirm(true);
          }}
          className="settings-danger-row"
        >
          <span>
            <Trash2 className="size-5" />
            Vymazať účet
          </span>
          <ChevronRight className="size-5" />
        </button>
      </details>

      <AndroidUpdateSettings />

      <Drawer
        open={showWipeConfirm || showLogoutConfirm}
        onOpenChange={(open) => {
          if (!open) {
            setShowWipeConfirm(false);
            setShowLogoutConfirm(false);
          }
        }}
      >
        <DrawerContent className="mx-auto max-w-md rounded-t-[1.75rem] border-border bg-card text-foreground">
          <DrawerHeader>
            <DrawerTitle
              className={`font-display text-xl ${showWipeConfirm ? "text-destructive" : ""}`}
            >
              {showWipeConfirm ? "Naozaj chceš vymazať účet?" : "Naozaj sa chceš odhlásiť?"}
            </DrawerTitle>
            <DrawerDescription>
              {showWipeConfirm
                ? "Všetky informácie, výsledky testov a správy budú natrvalo vymazané. Táto akcia je nevratná."
                : "K svojmu profilu sa môžeš kedykoľvek znova prihlásiť cez Google."}
            </DrawerDescription>
          </DrawerHeader>
          <DrawerFooter className="gap-2 pt-2">
            {showWipeConfirm ? (
              <button
                type="button"
                onClick={executeDataWipe}
                className="personal-action personal-danger w-full justify-center rounded-full"
              >
                Vymazať účet
              </button>
            ) : (
              <button
                type="button"
                onClick={executeLogout}
                className="match-card-action w-full justify-center"
              >
                Odhlásiť sa
              </button>
            )}
            <DrawerClose asChild>
              <button
                type="button"
                onClick={() => {
                  haptic("tap");
                  setShowWipeConfirm(false);
                  setShowLogoutConfirm(false);
                }}
                className="personal-action w-full justify-center rounded-full"
              >
                Zrušiť
              </button>
            </DrawerClose>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
