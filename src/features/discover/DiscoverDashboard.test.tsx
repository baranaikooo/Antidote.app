import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Dashboard } from "./DiscoverDashboard";

const mocks = vi.hoisted(() => ({
  getSignedMediaUrl: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {},
  getSignedMediaUrl: mocks.getSignedMediaUrl,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("offers one filter panel, keeps the draft on a failed save and retries a failed search", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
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

it("keeps the opener with the voice intro and puts secondary profile details behind a disclosure", async () => {
  mocks.getSignedMediaUrl.mockResolvedValue("https://signed.example.com/intro.webm");
  render(
    <Dashboard
      profile={{
        name: "Jana",
        age: 30,
        city: "Bratislava",
        gender: "female",
        orientation: "hetero",
        radiusKm: 25,
        topPriority: "rodina",
        priorityDistribution: [4, 2, 2, 1, 1],
        favoriteSong: {
          title: "505",
          artist: "Arctic Monkeys",
          artworkUrl: null,
          previewUrl: "https://audio.example.com/505.m4a",
          spotifyUrl: "https://open.spotify.com/track/58ge6dfP91o9oXMzq3XkIS",
        },
      }}
      matches={[
        {
          id: "candidate-1",
          name: "Tomáš",
          age: 31,
          city: "Trnava",
          top_priority: "rodina",
          priorityDistribution: [3, 2, 3, 1, 1],
          shared_reflection: "Pokojné nedele pri káve.",
          featured_prompt: "free_day",
          favoriteSong: {
            title: "R U Mine?",
            artist: "Arctic Monkeys",
            artworkUrl: null,
            previewUrl: "https://audio.example.com/ru-mine.m4a",
            spotifyUrl: "https://open.spotify.com/track/123",
          },
          voiceIntroPath: "candidate-1/intro_123_abc.webm",
          voiceIntroDuration: 7,
          distanceKm: 18,
          score: 91,
        },
      ]}
      savingFilters={false}
      loading={false}
      failed={false}
      onRefresh={vi.fn()}
      onSaveFilters={vi.fn()}
      onSelectMatch={vi.fn()}
      openingMatch={false}
      openError={false}
    />,
  );

  const reflection = screen.getByText(/Pokojné nedele pri káve\./);
  const action = screen.getByRole("button", { name: "Otvoriť spoločnú otázku" });
  const summary = screen.getByText("Viac o profile", { selector: "summary" });
  expect(reflection).toBeVisible();
  expect(
    reflection.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(action).toBeVisible();
  expect(action.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByText(/Zhoda hodnôt 90 %/)).not.toBeVisible();
  fireEvent.click(summary);
  expect(screen.getByText(/Zhoda hodnôt 90 %/)).toBeVisible();
  expect(screen.getByText("Obaja: Rodina")).toBeVisible();
  expect(screen.getByText("Obaja počúvate: Arctic Monkeys")).toBeVisible();
  expect(screen.getByText("R U Mine?")).toBeVisible();
  expect(screen.getByRole("button", { name: "Prehrať ukážku R U Mine?" })).toBeVisible();
  expect(await screen.findByRole("button", { name: "Prehrať: Hlasová vizitka" })).toBeEnabled();
});
