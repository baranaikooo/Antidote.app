import type { User } from "@supabase/supabase-js";
import * as Linking from "expo-linking";
import React, { createContext, use, useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { normalizeLocaleMode, pickLocaleText, type UserProfile } from "@antidote/shared";
import { useAppLocale } from "./locale-context";
import {
  clearDeliveredNotifications,
  clearNotificationsForOtherAccount,
  refreshNotificationRegistration,
} from "./notifications";
import { kv } from "./storage";
import {
  fetchUserProfile,
  handleNativeAuthCallbackUrl,
  onAuthStateChange,
  signInWithAppleNative,
  signInWithGoogleNative,
  signOut as supabaseSignOut,
  supabase,
} from "./supabase";
import { useAppTheme } from "./theme-context";

export type AuthUserProfile = UserProfile & { birthDate?: string };

type AuthContextValue = {
  ready: boolean;
  user: User | null;
  profile: AuthUserProfile | null;
  profileLoaded: boolean;
  profileLoadFailed: boolean;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithApple: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<AuthUserProfile | null>;
  setProfile: React.Dispatch<React.SetStateAction<AuthUserProfile | null>>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { mode, setMode } = useAppTheme();
  const { mode: localeMode, locale: resolvedLocale, setMode: setLocaleMode } = useAppLocale();
  const localTheme = useRef(mode);
  const localLocale = useRef(localeMode);
  const localResolvedLocale = useRef(resolvedLocale);
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AuthUserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [profileLoadFailed, setProfileLoadFailed] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const signInPending = useRef(false);
  const activeUserId = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    localTheme.current = mode;
  }, [mode]);

  useEffect(() => {
    localLocale.current = localeMode;
    localResolvedLocale.current = resolvedLocale;
  }, [localeMode, resolvedLocale]);

  const loadProfileForUser = useCallback(async (uid: string): Promise<AuthUserProfile | null> => {
    setProfileLoadFailed(false);
    try {
      const next = await fetchUserProfile(uid);
      if (activeUserId.current === uid) {
        setProfile(next);
        setProfileLoaded(true);
      }
      return next;
    } catch (err) {
      console.warn("[Auth] Failed loading user profile", err);
      if (activeUserId.current === uid) setProfileLoadFailed(true);
      return null;
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!user?.id) {
      setProfile(null);
      setProfileLoaded(true);
      return null;
    }
    return loadProfileForUser(user.id);
  }, [loadProfileForUser, user?.id]);

  useEffect(() => {
    let active = true;

    const handleCallback = (url: string) => {
      void handleNativeAuthCallbackUrl(url).catch((error: unknown) => {
        if (active) {
          setAuthError(
            error instanceof Error
              ? error.message
              : pickLocaleText(
                  localResolvedLocale.current,
                  "Prihlásenie sa nedokončilo.",
                  "Přihlášení se nedokončilo.",
                  "Sign-in did not finish.",
                ),
          );
        }
      });
    };
    void Linking.getInitialURL().then((url) => {
      if (url) handleCallback(url);
    });
    const urlSub = Linking.addEventListener("url", ({ url }) => handleCallback(url));

    const { data: authListener } = onAuthStateChange((_event, session) => {
      if (!active) return;
      const nextUser = session?.user ?? null;
      const nextUserId = nextUser?.id ?? null;
      setUser(nextUser);
      if (activeUserId.current !== nextUserId) {
        activeUserId.current = nextUserId;
        clearNotificationsForOtherAccount(nextUserId);
        setProfile(null);
        setProfileLoaded(!nextUserId);
        setProfileLoadFailed(false);
        if (nextUserId) {
          const accountTheme = nextUser?.user_metadata.theme;
          if (accountTheme === "light" || accountTheme === "dark" || accountTheme === "system") {
            setMode(accountTheme);
          }
          const accountLocale = normalizeLocaleMode(
            typeof nextUser?.user_metadata.locale === "string"
              ? nextUser.user_metadata.locale
              : null,
          );
          if (accountLocale) {
            setLocaleMode(accountLocale);
          }
          // Supabase releases the auth lock after notifying its listeners.
          setTimeout(() => {
            if (!active || activeUserId.current !== nextUserId) return;
            void loadProfileForUser(nextUserId);
            void refreshNotificationRegistration(nextUserId)?.catch(() => {});
            const metadataPatch: Record<string, string> = {};
            if (!accountTheme) metadataPatch.theme = localTheme.current;
            if (!accountLocale) {
              metadataPatch.locale =
                localLocale.current === "system"
                  ? "system"
                  : localResolvedLocale.current;
            }
            if (Object.keys(metadataPatch).length > 0) {
              void supabase.auth.updateUser({ data: metadataPatch }).catch(() => {});
            }
          }, 0);
        }
      }
      setReady(true);
    });

    return () => {
      active = false;
      urlSub.remove();
      authListener.subscription.unsubscribe();
    };
  }, [loadProfileForUser, setLocaleMode, setMode]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    const update = (state: typeof AppState.currentState) => {
      if (state === "active") {
        void supabase.auth.startAutoRefresh().catch(() => {});
        const userId = activeUserId.current;
        if (userId) void refreshNotificationRegistration(userId)?.catch(() => {});
      } else {
        void supabase.auth.stopAutoRefresh().catch(() => {});
      }
    };
    update(AppState.currentState);
    const listener = AppState.addEventListener("change", update);
    return () => listener.remove();
  }, []);

  const signIn = useCallback(async (provider: "Google" | "Apple") => {
    if (signInPending.current) return;
    signInPending.current = true;
    setAuthError(null);
    setSigningIn(true);
    try {
      await (provider === "Apple" ? signInWithAppleNative() : signInWithGoogleNative());
    } catch (err) {
      if (err && typeof err === "object" && "code" in err && err.code === "ERR_REQUEST_CANCELED") {
        return;
      }
      setAuthError(
        err instanceof Error
          ? err.message
          : pickLocaleText(
              localResolvedLocale.current,
              `Prihlásenie cez ${provider} zlyhalo. Skús to znova.`,
              `Přihlášení přes ${provider} selhalo. Zkus to znovu.`,
              `Sign-in with ${provider} failed. Try again.`,
            ),
      );
    } finally {
      signInPending.current = false;
      setSigningIn(false);
    }
  }, []);

  const signInWithGoogle = useCallback(() => signIn("Google"), [signIn]);
  const signInWithApple = useCallback(() => signIn("Apple"), [signIn]);

  const signOut = useCallback(async () => {
    clearDeliveredNotifications();
    await supabaseSignOut();
    kv.remove("reson:quiz_answers");
    kv.remove("reson:quiz_idx");
    setUser(null);
    setProfile(null);
  }, []);

  return (
    <AuthContext
      value={{
        ready,
        user,
        profile,
        profileLoaded,
        profileLoadFailed,
        signingIn,
        authError,
        signInWithGoogle,
        signInWithApple,
        signOut,
        refreshProfile,
        setProfile,
      }}
    >
      {children}
    </AuthContext>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = use(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
