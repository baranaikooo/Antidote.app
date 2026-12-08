import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { signInWithGoogle, signInWithGoogleIdToken } = vi.hoisted(() => ({
  signInWithGoogle: vi.fn(),
  signInWithGoogleIdToken: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  signInWithGoogle,
  signInWithGoogleIdToken,
}));

import { GoogleSignInButton } from "./GoogleSignInButton";

function createJwt(payload: Record<string, unknown>) {
  const encoded = btoa(JSON.stringify(payload))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `header.${encoded}.sig`;
}

describe("GoogleSignInButton", () => {
  beforeEach(() => {
    signInWithGoogle.mockReset();
    signInWithGoogleIdToken.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    delete window.google;
  });

  it("uses Google Identity Services and signInWithGoogleIdToken when both Supabase and client ID are set", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "web-client-id.apps.googleusercontent.com");

    let capturedConfig: {
      client_id: string;
      nonce?: string;
      callback: (res: { credential: string }) => Promise<void> | void;
    } | null = null;

    window.google = {
      accounts: {
        id: {
          initialize: vi.fn((config) => {
            capturedConfig = config;
          }),
          renderButton: vi.fn(),
        },
      },
    };

    signInWithGoogleIdToken.mockResolvedValue({ user: { email: "ana@example.com" } });
    const onSuccess = vi.fn();

    render(<GoogleSignInButton onSuccess={onSuccess} />);

    await waitFor(() => expect(capturedConfig).not.toBeNull());
    expect(capturedConfig!.client_id).toBe("web-client-id.apps.googleusercontent.com");
    expect(capturedConfig!.nonce).toMatch(/^[0-9a-f]{64}$/);

    const jwt = createJwt({ name: "Ana", email: "ana@example.com" });
    await act(async () => {
      await capturedConfig!.callback({ credential: jwt });
    });

    expect(signInWithGoogleIdToken).toHaveBeenCalledWith(jwt, expect.any(String));
    expect(onSuccess).toHaveBeenCalledWith({
      name: "Ana",
      email: "ana@example.com",
      picture: undefined,
    });
    expect(signInWithGoogle).not.toHaveBeenCalled();
  });

  it("shows an alert when exchanging the Google ID token with Supabase fails", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "web-client-id.apps.googleusercontent.com");

    let capturedCallback: ((res: { credential: string }) => Promise<void> | void) | null = null;
    window.google = {
      accounts: {
        id: {
          initialize: vi.fn((config) => {
            capturedCallback = config.callback;
          }),
          renderButton: vi.fn(),
        },
      },
    };

    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    signInWithGoogleIdToken.mockRejectedValue(new Error("Auth failed"));
    const onSuccess = vi.fn();

    render(<GoogleSignInButton onSuccess={onSuccess} />);

    await waitFor(() => expect(capturedCallback).not.toBeNull());
    await act(async () => {
      await capturedCallback!({ credential: createJwt({ name: "Ana", email: "ana@example.com" }) });
    });

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("nepodarilo"));
    expect(onSuccess).not.toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});
