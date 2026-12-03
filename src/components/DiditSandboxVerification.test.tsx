import { Browser } from "@capacitor/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { supabase } from "@/lib/supabase";
import { DiditSandboxVerification } from "./DiditSandboxVerification";

vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock("@capacitor/browser", () => ({ Browser: { open: vi.fn().mockResolvedValue(undefined) } }));
vi.mock("@/lib/supabase", () => ({ supabase: { functions: { invoke: vi.fn() } } }));

afterEach(() => vi.unstubAllGlobals());

it("opens the Android browser and recovers the sandbox result after remounting", async () => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  const sessionId = "6a6754c7-e9f0-430d-8a2c-4c597a28d7fc";
  const url = "https://verify.didit.me/test";
  vi.mocked(supabase.functions.invoke)
    .mockResolvedValueOnce({ data: { sessionId, status: "Not Started", url }, error: null })
    .mockResolvedValueOnce({ data: { sessionId, status: "Approved" }, error: null });
  const renderProfile = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DiditSandboxVerification userId="sandbox-test" />
      </QueryClientProvider>,
    );

  const firstView = renderProfile();
  const start = await screen.findByRole("button", { name: "Spustiť test" });
  await waitFor(() => expect(start).toBeEnabled());
  fireEvent.click(start);
  fireEvent.click(await screen.findByRole("link", { name: "Otvoriť Didit" }));
  expect(Browser.open).toHaveBeenCalledWith({ url });
  expect(supabase.functions.invoke).toHaveBeenNthCalledWith(1, "didit-sandbox", {
    body: { action: "start" },
  });

  firstView.unmount();
  renderProfile();
  expect(await screen.findByText("Simulovaný výsledok: schválené.")).toBeVisible();
  expect(screen.queryByRole("link", { name: "Otvoriť Didit" })).toBeNull();
  expect(supabase.functions.invoke).toHaveBeenNthCalledWith(2, "didit-sandbox", {
    body: { action: "status", sessionId },
  });
});
