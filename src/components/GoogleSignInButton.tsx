import { useEffect, useRef, useState } from "react";
import { signInWithGoogle, signInWithGoogleIdToken } from "@/lib/supabase";

export type GoogleProfile = { name: string; email: string; picture?: string };

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential: string }) => void;
            auto_select?: boolean;
            nonce?: string;
            use_fedcm_for_prompt?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              type?: string;
              theme?: string;
              size?: string;
              text?: string;
              width?: number;
              locale?: string;
            },
          ) => void;
        };
      };
    };
  }
}

async function createGoogleNonce(): Promise<{ nonce: string; hashedNonce: string } | null> {
  if (typeof crypto === "undefined" || !crypto.getRandomValues || !crypto.subtle) {
    return null;
  }
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const nonce = btoa(String.fromCharCode(...bytes));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(nonce));
  const hashedNonce = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  return { nonce, hashedNonce };
}

function parseGoogleCredential(credential: string): GoogleProfile {
  const payload = JSON.parse(
    atob(credential.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/")),
  ) as { name?: string; given_name?: string; email?: string; picture?: string };
  return {
    name: payload.name || payload.given_name || "Používateľ",
    email: payload.email || "",
    picture: payload.picture,
  };
}

function GoogleMark() {
  return (
    <svg className="size-5 shrink-0" viewBox="0 0 24 24" aria-hidden>
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function GoogleSignInButton({
  onSuccess,
  disabled,
}: {
  onSuccess: (profile: GoogleProfile) => void;
  disabled?: boolean;
}) {
  const [launching, setLaunching] = useState(false);
  const [launchFailed, setLaunchFailed] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;

  const supabaseUrl = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? "").trim();
  const clientId = ((import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? "").trim();
  const useSupabase = Boolean(supabaseUrl);
  const useRealGoogle = Boolean(clientId);

  // Fallback to Supabase OAuth only when a Google Web Client ID is not configured
  const handleSupabaseSignIn = async () => {
    if (disabled || launching) return;
    setLaunching(true);
    setLaunchFailed(false);
    try {
      await signInWithGoogle();
    } catch {
      setLaunchFailed(true);
    } finally {
      setLaunching(false);
    }
  };

  useEffect(() => {
    if (!useRealGoogle || typeof window === "undefined" || !overlayRef.current) return;

    let cancelled = false;
    const mount = overlayRef.current;

    const init = async () => {
      if (cancelled || !window.google || !mount) return;
      try {
        const noncePair = useSupabase ? await createGoogleNonce() : null;
        if (cancelled || !window.google || !mount) return;

        mount.innerHTML = "";
        window.google.accounts.id.initialize({
          client_id: clientId,
          nonce: noncePair?.hashedNonce,
          use_fedcm_for_prompt: true,
          callback: async (response) => {
            if (useSupabase) {
              setLaunching(true);
              setLaunchFailed(false);
              try {
                await signInWithGoogleIdToken(response.credential, noncePair?.nonce);
                onSuccessRef.current(parseGoogleCredential(response.credential));
              } catch (err) {
                console.error("Google sign-in callback error:", err);
                setLaunchFailed(true);
              } finally {
                setLaunching(false);
              }
              return;
            }
            try {
              onSuccessRef.current(parseGoogleCredential(response.credential));
            } catch (err) {
              console.error("Google sign-in callback error:", err);
            }
          },
          auto_select: false,
        });
        window.google.accounts.id.renderButton(mount, {
          type: "standard",
          theme: "filled_black",
          size: "large",
          text: "continue_with",
          width: Math.min(360, mount.parentElement?.clientWidth ?? 320),
          locale: "sk",
        });
      } catch (err) {
        console.error("Google sign-in initialization error:", err);
      }
    };

    if (window.google) {
      void init();
      return () => {
        cancelled = true;
        mount.innerHTML = "";
      };
    }

    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      const onLoad = () => void init();
      existing.addEventListener("load", onLoad);
      return () => {
        cancelled = true;
        existing.removeEventListener("load", onLoad);
        mount.innerHTML = "";
      };
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => void init();
    script.onerror = () => console.error("Google script failed to load");
    document.head.appendChild(script);

    return () => {
      cancelled = true;
      mount.innerHTML = "";
    };
  }, [clientId, useRealGoogle, useSupabase]);

  // Prefer Google Identity Services + signInWithIdToken so users never see supabase.co
  if (useRealGoogle) {
    return (
      <>
        <div
          className={`relative w-full ${disabled || launching ? "pointer-events-none opacity-40" : ""}`}
        >
          <div
            className="google-sign-in-surface flex min-h-13 w-full items-center justify-center gap-3 rounded-2xl border-[1.5px] border-foreground/20 bg-foreground px-5 py-3.5 text-background shadow-[0_3px_0_color-mix(in_srgb,var(--foreground)_28%,transparent)] transition-[background-color,transform,box-shadow] duration-150"
            aria-hidden
          >
            <GoogleMark />
            <span className="text-sm font-semibold">Pokračovať cez Google</span>
          </div>
          <div
            ref={overlayRef}
            className="absolute inset-0 overflow-hidden opacity-[0.015]"
            aria-label="Prihlásiť sa cez Google"
          />
        </div>
        {launchFailed && (
          <p role="alert" className="mt-2 text-sm">
            Google prihlásenie sa nepodarilo spustiť. Skús to znova.
          </p>
        )}
      </>
    );
  }

  if (useSupabase) {
    return (
      <>
        <button
          type="button"
          disabled={disabled || launching}
          onClick={handleSupabaseSignIn}
          className="google-sign-in-surface flex min-h-13 w-full items-center justify-center gap-3 rounded-2xl border-[1.5px] border-foreground/20 bg-foreground px-5 py-3.5 text-background shadow-[0_3px_0_color-mix(in_srgb,var(--foreground)_28%,transparent)] transition-[background-color,transform,box-shadow] duration-150 hover:bg-foreground/92 active:translate-y-[2px] active:shadow-none disabled:opacity-40"
        >
          <GoogleMark />
          <span className="text-sm font-semibold">Pokračovať cez Google</span>
        </button>
        {launchFailed && (
          <p role="alert" className="mt-2 text-sm">
            Google prihlásenie sa nepodarilo spustiť. Skús to znova.
          </p>
        )}
      </>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onSuccess({ name: "Google Demo", email: "demo@gmail.com" })}
      className="google-sign-in-surface flex min-h-13 w-full items-center justify-center gap-3 rounded-2xl border-[1.5px] border-foreground/20 bg-foreground px-5 py-3.5 text-background shadow-[0_3px_0_color-mix(in_srgb,var(--foreground)_28%,transparent)] transition-[background-color,transform,box-shadow] duration-150 hover:bg-foreground/92 active:translate-y-[2px] active:shadow-none disabled:opacity-40"
    >
      <GoogleMark />
      <span className="text-sm font-semibold">Pokračovať cez Google</span>
    </button>
  );
}
