import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { supabase } from "@/lib/supabase";
import { ProfileLivenessVerification } from "./ProfileLivenessVerification";

vi.mock("@/lib/supabase", () => ({ supabase: { functions: { invoke: vi.fn() } } }));

it("requires consent, restores the server decision, and requires confirmation to withdraw", async () => {
  const invite = "https://verify.didit.me/session/example";
  const invoke = vi
    .mocked(supabase.functions.invoke)
    .mockResolvedValueOnce({ data: { state: "ready" }, error: null })
    .mockResolvedValueOnce({ data: { state: "pending", url: invite }, error: null })
    .mockResolvedValueOnce({ data: { state: "verified" }, error: null })
    .mockResolvedValueOnce({ data: { state: "withdrawn" }, error: null });

  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProfileLivenessVerification userId="test-account" />
    </QueryClientProvider>,
  );

  const start = await screen.findByRole("button", { name: "Spustiť overenie" });
  expect(screen.getAllByRole("region", { name: "Overenie živosti" })).toHaveLength(1);
  expect(start).toBeDisabled();
  fireEvent.click(start);
  expect(invoke).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole("checkbox", { name: /Výslovne súhlasím/ }));
  fireEvent.click(start);
  expect(await screen.findByRole("link", { name: "Otvoriť Didit" })).toHaveAttribute(
    "href",
    invite,
  );
  expect(invoke).toHaveBeenNthCalledWith(2, "didit-live", {
    body: { action: "start", consentVersion: "antidote-selfie-2026-12-03" },
  });

  fireEvent.click(screen.getByRole("button", { name: "Skontrolovať výsledok" }));
  expect(await screen.findByText("Overená živosť")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Odvolať súhlas" }));
  expect(invoke).toHaveBeenCalledTimes(3);
  fireEvent.click(screen.getByRole("button", { name: "Potvrdiť odvolanie súhlasu" }));
  expect(await screen.findByText("Súhlas bol odvolaný.")).toBeVisible();
  expect(invoke).toHaveBeenNthCalledWith(4, "didit-live", { body: { action: "withdraw" } });
});

it("keeps the verification panel available when loading the saved state fails", async () => {
  vi.mocked(supabase.functions.invoke)
    .mockResolvedValueOnce({ data: null, error: new Error("Offline") })
    .mockResolvedValueOnce({ data: { state: "ready" }, error: null });

  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProfileLivenessVerification userId="retry-account" />
    </QueryClientProvider>,
  );

  expect(screen.getByRole("region", { name: "Overenie živosti" })).toBeVisible();
  expect(await screen.findByRole("alert")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Skontrolovať výsledok" }));
  expect(await screen.findByRole("button", { name: "Spustiť overenie" })).toBeDisabled();
  expect(screen.queryByRole("alert")).toBeNull();
});
