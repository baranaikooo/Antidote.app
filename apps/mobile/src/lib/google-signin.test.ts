import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  signInWithIdToken,
  signOutSupabase,
  configure,
  hasPlayServices,
  signIn,
  hasPreviousSignIn,
  signOutGoogle,
  isCancelledResponse,
  isErrorWithCode,
} = vi.hoisted(() => ({
  signInWithIdToken: vi.fn(),
  signOutSupabase: vi.fn(),
  configure: vi.fn(),
  hasPlayServices: vi.fn(),
  signIn: vi.fn(),
  hasPreviousSignIn: vi.fn(),
  signOutGoogle: vi.fn(),
  isCancelledResponse: vi.fn((r: { type?: string }) => r?.type === "cancelled"),
  isErrorWithCode: vi.fn((e: unknown) => typeof e === "object" && e !== null && "code" in e),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      signInWithIdToken,
      signOut: signOutSupabase,
    },
  }),
}));
vi.mock("expo-apple-authentication", () => ({}));
vi.mock("expo-web-browser", () => ({ maybeCompleteAuthSession: vi.fn() }));
vi.mock("expo-file-system", () => ({}));
vi.mock("expo-secure-store", () => ({}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("./storage", () => ({
  secureAuthStorage: {},
  kv: { get: () => null, set: () => {}, remove: () => {} },
}));
vi.mock("@react-native-google-signin/google-signin", () => ({
  GoogleSignin: {
    configure,
    hasPlayServices,
    signIn,
    hasPreviousSignIn,
    signOut: signOutGoogle,
  },
  isCancelledResponse,
  isErrorWithCode,
  statusCodes: {
    SIGN_IN_CANCELLED: "SIGN_IN_CANCELLED",
    PLAY_SERVICES_NOT_AVAILABLE: "PLAY_SERVICES_NOT_AVAILABLE",
  },
}));

describe("native Google Sign-In", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    vi.stubEnv("EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID", "web-client-id.apps.googleusercontent.com");
    signInWithIdToken.mockReset();
    signOutSupabase.mockReset();
    configure.mockReset();
    hasPlayServices.mockReset();
    signIn.mockReset();
    hasPreviousSignIn.mockReset();
    signOutGoogle.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("exchanges the native Google idToken with Supabase", async () => {
    hasPlayServices.mockResolvedValue(true);
    signIn.mockResolvedValue({ type: "success", data: { idToken: "google-id-token" } });
    signInWithIdToken.mockResolvedValue({ data: {}, error: null });

    const { signInWithGoogleNative } = await import("./supabase");
    await signInWithGoogleNative();

    expect(configure).toHaveBeenCalledWith({
      webClientId: "web-client-id.apps.googleusercontent.com",
    });
    expect(hasPlayServices).toHaveBeenCalledWith({ showPlayServicesUpdateDialog: true });
    expect(signInWithIdToken).toHaveBeenCalledWith({
      provider: "google",
      token: "google-id-token",
    });
  });

  it("returns cleanly when the user cancels sign-in", async () => {
    hasPlayServices.mockResolvedValue(true);
    signIn.mockResolvedValue({ type: "cancelled", data: null });

    const { signInWithGoogleNative } = await import("./supabase");
    await expect(signInWithGoogleNative()).resolves.toBeUndefined();
    expect(signInWithIdToken).not.toHaveBeenCalled();
  });

  it("reports unavailable Google Play Services", async () => {
    hasPlayServices.mockRejectedValue({ code: "PLAY_SERVICES_NOT_AVAILABLE" });

    const { signInWithGoogleNative } = await import("./supabase");
    await expect(signInWithGoogleNative()).rejects.toThrow("Google Play");
    expect(signInWithIdToken).not.toHaveBeenCalled();
  });

  it("signs out from Google SDK when a previous Google session exists", async () => {
    signOutSupabase.mockResolvedValue({ error: null });
    hasPreviousSignIn.mockReturnValue(true);
    signOutGoogle.mockResolvedValue(null);

    const { signOut } = await import("./supabase");
    await signOut();

    expect(signOutSupabase).toHaveBeenCalledOnce();
    expect(signOutGoogle).toHaveBeenCalledOnce();
  });
});
