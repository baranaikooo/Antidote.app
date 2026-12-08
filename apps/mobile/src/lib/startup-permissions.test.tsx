import { act, render, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StartupPermissions } from "./startup-permissions";

const mocks = vi.hoisted(() => ({
  authState: {
    ready: true,
    user: { id: "user-1" } as { id: string } | null,
    profile: null as { id: string; coords?: { lat: number; lon: number }; city?: string } | null,
  },
  setProfile: vi.fn(),
  getForegroundPermissionsAsync: vi.fn(),
  requestForegroundPermissionsAsync: vi.fn(),
  getCurrentPositionAsync: vi.fn(),
  reverseGeocodeAsync: vi.fn(),
  watchPositionAsync: vi.fn(),
  supabaseUpdate: vi.fn(),
  supabaseEq: vi.fn(),
}));

vi.mock("react-native", () => ({
  AppState: {
    addEventListener: () => ({ remove: vi.fn() }),
  },
}));

vi.mock("expo-location", () => ({
  Accuracy: { High: 4, Balanced: 3 },
  getForegroundPermissionsAsync: (...args: unknown[]) =>
    mocks.getForegroundPermissionsAsync(...args),
  requestForegroundPermissionsAsync: (...args: unknown[]) =>
    mocks.requestForegroundPermissionsAsync(...args),
  getCurrentPositionAsync: (...args: unknown[]) => mocks.getCurrentPositionAsync(...args),
  reverseGeocodeAsync: (...args: unknown[]) => mocks.reverseGeocodeAsync(...args),
  watchPositionAsync: (...args: unknown[]) => mocks.watchPositionAsync(...args),
}));

vi.mock("@antidote/shared", () => ({
  haversineKm: () => 0,
}));

vi.mock("@/components/permission-primer", () => ({
  PermissionPrimer: () => null,
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    ready: mocks.authState.ready,
    user: mocks.authState.user,
    profile: mocks.authState.profile,
    setProfile: mocks.setProfile,
  }),
}));

vi.mock("@/lib/notifications", () => ({
  acceptNotificationPrimer: vi.fn(),
  dismissNotificationPrimer: vi.fn(),
  shouldShowNotificationPrimer: () => Promise.resolve(false),
}));

vi.mock("@/lib/storage", () => ({
  kv: { get: vi.fn(), set: vi.fn() },
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: () => ({
      update: (payload: unknown) => {
        mocks.supabaseUpdate(payload);
        return {
          eq: (...args: unknown[]) => {
            mocks.supabaseEq(...args);
            return Promise.resolve({ error: null });
          },
        };
      },
    }),
  },
}));

describe("StartupPermissions", () => {
  beforeEach(() => {
    mocks.authState.ready = true;
    mocks.authState.user = { id: "user-1" };
    mocks.authState.profile = null;
    mocks.getForegroundPermissionsAsync.mockResolvedValue({
      granted: true,
      status: "granted",
    });
    mocks.getCurrentPositionAsync.mockResolvedValue({
      coords: { latitude: 48.1486, longitude: 17.1077 },
    });
    mocks.reverseGeocodeAsync.mockResolvedValue([{ city: "Bratislava" }]);
    mocks.watchPositionAsync.mockResolvedValue({ remove: vi.fn() });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("persists detected coordinates once the profile is created without coords", async () => {
    const view = render(
      <StartupPermissions>
        <div />
      </StartupPermissions>,
    );

    await waitFor(() => {
      expect(mocks.getCurrentPositionAsync).toHaveBeenCalledTimes(1);
    });
    expect(mocks.supabaseUpdate).not.toHaveBeenCalled();

    // Simulate onboarding step 4 creating the profile without coordinates yet.
    mocks.authState.profile = { id: "user-1", city: "Bratislava", coords: undefined };
    act(() => {
      view.rerender(
        <StartupPermissions>
          <div />
        </StartupPermissions>,
      );
    });

    await waitFor(() => {
      expect(mocks.supabaseUpdate).toHaveBeenCalledWith({
        latitude: 48.1486,
        longitude: 17.1077,
        city: "Bratislava",
      });
    });
    expect(mocks.supabaseEq).toHaveBeenCalledWith("id", "user-1");
  });
});
