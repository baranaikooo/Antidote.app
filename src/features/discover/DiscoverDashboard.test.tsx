import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Dashboard } from "./DiscoverDashboard";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("offers one filter panel, keeps the draft on a failed save and retries a failed search", async () => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  const onRefresh = vi.fn();
  const onSaveFilters = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(undefined);
  const props = {
    profile: {
      name: "Jana",
      age: 30,
      city: "Bratislava",
      gender: "female",
      orientation: "hetero",
      radiusKm: 25,
    },
    matches: [],
    savingFilters: false,
    loading: false,
    onRefresh,
    onSaveFilters,
    onSelectMatch: vi.fn(),
    openingMatch: false,
    openError: false,
  } satisfies Omit<React.ComponentProps<typeof Dashboard>, "failed">;
  const view = render(<Dashboard {...props} failed={false} />);
  expect(screen.queryByRole("button", { name: "Skúsiť znova" })).not.toBeInTheDocument();
  const trigger = screen.getByRole("button", { name: /Filtre odporúčaní/ });
  expect(trigger).toHaveTextContent("Do 25 km");
  fireEvent.click(trigger);
  const drawer = within(await screen.findByRole("dialog", { name: "Filtre odporúčaní" }));
  const slider = drawer.getByRole("slider", { name: "Maximálna vzdialenosť" });
  expect(slider).toHaveAttribute("aria-valuetext", "Do 25 km");
  fireEvent.keyDown(slider, { key: "ArrowRight" });
  expect(slider).toHaveAttribute("aria-valuetext", "Do 30 km");
  fireEvent.keyDown(slider, { key: "End" });
  expect(slider).toHaveAttribute("aria-valuetext", "Celý svet");
  expect(drawer.getByRole("button", { name: "Mužov" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(drawer.getByRole("button", { name: "Ženy" }));
  expect(onSaveFilters).not.toHaveBeenCalled();
  fireEvent.click(drawer.getByRole("button", { name: "Použiť filtre" }));
  expect(await drawer.findByRole("alert")).toHaveTextContent("Filtre sa nepodarilo uložiť");
  expect(slider).toHaveAttribute("aria-valuetext", "Celý svet");
  fireEvent.click(drawer.getByRole("button", { name: "Použiť filtre" }));
  const expectedFilters = { radiusKm: 500, orientation: "homo" };
  expect(onSaveFilters.mock.calls).toEqual([[expectedFilters], [expectedFilters]]);
  expect(onRefresh).not.toHaveBeenCalled();

  view.unmount();
  render(<Dashboard {...props} failed />);
  expect(screen.getByRole("button", { name: /Filtre odporúčaní/ })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Skúsiť znova" }));
  expect(onRefresh).toHaveBeenCalledOnce();
});
