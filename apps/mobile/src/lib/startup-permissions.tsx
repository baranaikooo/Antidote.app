import * as Location from "expo-location";
import React, { createContext, use, useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { haversineKm, pickLocaleText, type AppLocale, type UserProfile } from "@antidote/shared";
import { PermissionPrimer } from "@/components/permission-primer";
import { useAuth } from "@/lib/auth-context";
import { useAppLocale } from "@/lib/locale-context";
import {
  acceptNotificationPrimer,
  dismissNotificationPrimer,
  shouldShowNotificationPrimer,
} from "@/lib/notifications";
import { kv } from "@/lib/storage";
import { supabase } from "@/lib/supabase";

const LOCATION_PRIMER_KEY = "antidote:primer:location";
const DISTANCE_KM = { ECO_5KM: 5, BALANCED_2KM: 2, HIGH_FREQ_500M: 0.5 };
type Coords = NonNullable<UserProfile["coords"]>;
type DetectedLocation = { coords: Coords; city: string };
type AccountLocation = DetectedLocation & { userId: string };

export class LocationPermissionBlockedError extends Error {
  constructor(locale: AppLocale = "sk") {
    super(
      pickLocaleText(
        locale,
        "Prístup k polohe je v nastaveniach zablokovaný.",
        "Přístup k poloze je v nastavení zablokován.",
        "Location access is blocked in settings.",
      ),
    );
    this.name = "LocationPermissionBlockedError";
  }
}

const LocationContext = createContext<{
  detected: DetectedLocation | null;
  refresh: () => Promise<void>;
}>({ detected: null, refresh: async () => {} });

export function useDetectedLocation() {
  return use(LocationContext).detected;
}

export function useRefreshLocation() {
  return use(LocationContext).refresh;
}

async function currentLocation(): Promise<DetectedLocation> {
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  const { latitude, longitude } = pos.coords;
  const place = await Location.reverseGeocodeAsync({ latitude, longitude })
    .then((places) => places[0])
    .catch(() => undefined);
  return {
    coords: { lat: latitude, lon: longitude },
    city: place?.city || place?.subregion || place?.region || "Bratislava",
  };
}

export function StartupPermissions({ children }: { children: React.ReactNode }) {
  const { ready, user, profile, setProfile } = useAuth();
  const { locale, t } = useAppLocale();
  const userId = user?.id;
  const profileRef = useRef(profile);
  const accountRef = useRef(userId);

  const [notificationOpen, setNotificationOpen] = useState(false);
  const [locationOpenFor, setLocationOpenFor] = useState<string>();
  const [locationGranted, setLocationGranted] = useState(false);
  const [detected, setDetected] = useState<AccountLocation | null>(null);
  const [busy, setBusy] = useState(false);
  const requesting = useRef(false);
  const pendingBackfill = useRef(false);

  useEffect(() => {
    profileRef.current = profile;
    accountRef.current = userId;
  }, [profile, userId]);

  const updateLocation = useCallback(
    async (id: string, coords: Coords, city?: string) => {
      if (accountRef.current !== id || profileRef.current?.id !== id) return false;
      const { error } = await supabase
        .from("profiles")
        .update({
          latitude: coords.lat,
          longitude: coords.lon,
          ...(city ? { city } : {}),
        })
        .eq("id", id);
      if (error) {
        throw new Error(
          t(
            "Polohu sa nepodarilo uložiť. Skús to znova.",
            "Polohu se nepodařilo uložit. Zkus to znovu.",
            "Could not save location. Try again.",
          ),
        );
      }
      setProfile((previous) =>
        previous?.id === id ? { ...previous, coords, ...(city ? { city } : {}) } : previous,
      );
      return true;
    },
    [setProfile, t],
  );

  const syncLocation = useCallback(
    async (id: string) => {
      const next = await currentLocation();
      if (accountRef.current !== id) return false;
      setDetected({ ...next, userId: id });
      return await updateLocation(id, next.coords, next.city);
    },
    [updateLocation],
  );

  const refresh = useCallback(async () => {
    if (!userId) {
      throw new Error(
        t(
          "Na aktualizáciu polohy sa najprv prihlás.",
          "Pro aktualizaci polohy se nejdřív přihlas.",
          "Sign in first to update your location.",
        ),
      );
    }
    const permission = await Location.requestForegroundPermissionsAsync().catch(() => {
      throw new Error(
        t(
          "Prístup k polohe sa nepodarilo zistiť. Skús to znova.",
          "Přístup k poloze se nepodařilo zjistit. Zkus to znovu.",
          "Could not check location access. Try again.",
        ),
      );
    });
    setLocationGranted(permission.granted);
    if (!permission.granted) {
      if (permission.canAskAgain === false) throw new LocationPermissionBlockedError(locale);
      throw new Error(
        t(
          "Prístup k polohe nebol povolený.",
          "Přístup k poloze nebyl povolen.",
          "Location access was not granted.",
        ),
      );
    }
    kv.set(LOCATION_PRIMER_KEY, "granted");
    setLocationOpenFor(undefined);
    await syncLocation(userId);
  }, [locale, syncLocation, t, userId]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    void shouldShowNotificationPrimer()
      .then((open) => {
        if (active) setNotificationOpen(open);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [ready]);

  useEffect(() => {
    if (!ready || !userId || process.env.EXPO_OS === "web") return;
    let active = true;
    let synced = false;
    const check = () => {
      void Location.getForegroundPermissionsAsync()
        .then((permission) => {
          if (!active) return;
          setLocationGranted(permission.granted);
          if (permission.granted) {
            setLocationOpenFor(undefined);
            if (!synced) {
              synced = true;
              void syncLocation(userId)
                .then((saved) => {
                  if (active && !saved) synced = false;
                })
                .catch(() => {
                  if (active) synced = false;
                });
            }
            return;
          }
          synced = false;
          if (permission.status === "undetermined" && !kv.get(LOCATION_PRIMER_KEY)) {
            setLocationOpenFor(userId);
          } else {
            setLocationOpenFor(undefined);
          }
        })
        .catch(() => {});
    };
    check();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active" && !requesting.current) check();
    });
    return () => {
      active = false;
      listener.remove();
    };
  }, [ready, syncLocation, userId]);

  useEffect(() => {
    if (!ready || !userId || process.env.EXPO_OS === "web") return;
    if (profile?.id !== userId || profile.coords || pendingBackfill.current) return;
    if (detected?.userId === userId) {
      pendingBackfill.current = true;
      void updateLocation(userId, detected.coords, detected.city)
        .catch(() => {})
        .finally(() => {
          pendingBackfill.current = false;
        });
    } else if (locationGranted) {
      pendingBackfill.current = true;
      void syncLocation(userId)
        .catch(() => {})
        .finally(() => {
          pendingBackfill.current = false;
        });
    }
  }, [
    detected,
    locationGranted,
    profile?.coords,
    profile?.id,
    ready,
    syncLocation,
    updateLocation,
    userId,
  ]);

  const density = profile?.geo_density ?? "BALANCED_2KM";
  const profileId = profile?.id;
  useEffect(() => {
    if (!locationGranted || !profileId || profileId !== userId) return;

    let active = true;
    let updating = false;
    let lastSaved = profileRef.current?.coords;
    let subscription: Location.LocationSubscription | undefined;
    void Location.watchPositionAsync(
      {
        accuracy: density === "ECO_5KM" ? Location.Accuracy.Balanced : Location.Accuracy.High,
        distanceInterval: DISTANCE_KM[density] * 1000,
      },
      ({ coords }) => {
        if (!active || updating) return;
        const next = { lat: coords.latitude, lon: coords.longitude };
        const previous = profileRef.current?.coords ?? lastSaved;
        if (previous && haversineKm(previous, next) < DISTANCE_KM[density]) return;
        updating = true;
        void updateLocation(profileId, next)
          .then((saved) => {
            if (saved) lastSaved = next;
          })
          .catch(() => {})
          .finally(() => {
            updating = false;
          });
      },
    )
      .then((listener) => {
        if (active) subscription = listener;
        else listener.remove();
      })
      .catch(() => {});

    return () => {
      active = false;
      subscription?.remove();
    };
  }, [density, locationGranted, profileId, updateLocation, userId]);

  const kind = notificationOpen
    ? "notifications"
    : userId && locationOpenFor === userId
      ? "location"
      : null;

  const dismiss = () => {
    if (requesting.current) return;
    if (kind === "notifications") {
      dismissNotificationPrimer();
      setNotificationOpen(false);
    } else {
      kv.set(LOCATION_PRIMER_KEY, "dismissed");
      setLocationOpenFor(undefined);
    }
  };

  const enable = async () => {
    if (requesting.current) return;
    requesting.current = true;
    setBusy(true);
    try {
      if (kind === "notifications") {
        await acceptNotificationPrimer(userId);
      } else if (kind === "location" && userId) {
        const permission = await Location.requestForegroundPermissionsAsync();
        setLocationGranted(permission.granted);
        kv.set(LOCATION_PRIMER_KEY, permission.granted ? "granted" : "dismissed");
        if (permission.granted) void syncLocation(userId).catch(() => {});
      }
    } catch (error) {
      console.warn("Permission request failed", error);
    } finally {
      if (kind === "notifications") setNotificationOpen(false);
      if (kind === "location") setLocationOpenFor(undefined);
      requesting.current = false;
      setBusy(false);
    }
  };

  return (
    <LocationContext value={{ detected: detected?.userId === userId ? detected : null, refresh }}>
      {children}
      {kind && (
        <PermissionPrimer
          kind={kind}
          busy={busy}
          onDismiss={dismiss}
          onEnable={() => void enable()}
        />
      )}
    </LocationContext>
  );
}
