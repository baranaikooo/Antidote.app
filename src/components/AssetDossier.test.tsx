import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserProfile } from "@/lib/resonance";
import { AssetDossier } from "./AssetDossier";

const mocks = vi.hoisted(() => ({
  searchFavoriteSongs: vi.fn(),
  saveFavoriteSong: vi.fn(),
  saveProfileCustomization: vi.fn(),
  fetchSharedProfileVideos: vi.fn(),
}));

vi.mock("@/lib/favorite-song", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/favorite-song")>();
  return {
    ...actual,
    searchFavoriteSongs: mocks.searchFavoriteSongs,
    saveFavoriteSong: mocks.saveFavoriteSong,
  };
});
vi.mock("@/lib/supabase", () => ({ supabase: {}, saveProfileCustomization: mocks.saveProfileCustomization }));
vi.mock("@/lib/conversations", () => ({ fetchSharedProfileVideos: mocks.fetchSharedProfileVideos }));
vi.mock("@/hooks/use-haptics", () => ({ useHaptic: () => () => {} }));
vi.mock("@/components/VideoRecorderModal", () => ({
  VideoRecorderModal: () => null,
}));

const baseUser: UserProfile = {
  id: "user-1",
  name: "Marek",
  age: 28,
  city: "Bratislava",
  gender: "male",
  orientation: "hetero",
  radiusKm: 35,
  topPriority: "rodina",
  sharedReflection: "Ráno behám pri Dunaji.",
  cognitiveDepth: 0.72,
  conscientiousness: 0.65,
  extraversion: 0.55,
  attachmentStyle: "Secure",
  videoUrls: ["https://example.com/v1.mp4"],
  favoriteSong: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.fetchSharedProfileVideos.mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
});

describe("AssetDossier Bento Profile", () => {
  it("renders the live Discover identity card and bento tiles with clean navigation", () => {
    const onSettings = vi.fn();
    render(
      <AssetDossier
        user={baseUser}
        onUpdateUser={vi.fn()}
        onBack={vi.fn()}
        onSettings={onSettings}
      />,
    );

    expect(screen.getByRole("heading", { name: "Môj profil" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Marek" })).toBeVisible();
    expect(screen.getByText(/Ráno behám pri Dunaji/)).toBeVisible();
    expect(screen.getByText(/1 zo 4 videomomentov/)).toBeVisible();
    expect(screen.getByRole("region", { name: "Profilové otázky" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Záujmy" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Videomomenty" })).toBeVisible();
    expect(screen.queryByText("Okruh hľadania")).not.toBeInTheDocument();
    expect(screen.queryByText("Koho hľadáš")).not.toBeInTheDocument();
    expect(screen.getByText("Bezpečný")).toBeVisible();

    expect(screen.getAllByRole("button", { name: "Nastavenia" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Nastavenia" }));
    expect(onSettings).toHaveBeenCalledOnce();
  });

  it("shows saved interests and opens their editor section directly", async () => {
    const user: UserProfile = {
      ...baseUser,
      customization: {
        answers: { values: "Čas pri Dunaji." },
        featuredPrompt: "values",
        interests: ["Káva", "Knihy"],
        videoOrder: [0, 1, 2, 3],
      },
    };
    render(<AssetDossier user={user} onUpdateUser={vi.fn()} onBack={vi.fn()} onSettings={vi.fn()} />);
    expect(screen.getByRole("list", { name: "Tvoje záujmy" })).toHaveTextContent("Knihy");
    fireEvent.click(screen.getByRole("button", { name: "Upraviť záujmy" }));
    const dialog = await screen.findByRole("dialog", { name: "Tvoj profil" });
    await waitFor(() => expect(dialog.querySelector("legend[id$='-interests']")).toHaveFocus());
  });

  it("previews one selected answer and saves interests and the reordered video slots together", async () => {
    const onUpdateUser = vi.fn();
    const user = { ...baseUser, videoUrls: ["https://example.com/first.mp4", "https://example.com/second.mp4"] };
    mocks.saveProfileCustomization.mockResolvedValue(undefined);
    render(<AssetDossier user={user} onUpdateUser={onUpdateUser} onBack={vi.fn()} onSettings={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Upraviť profil" }));
    await screen.findByRole("dialog", { name: "Tvoj profil" });
    fireEvent.change(screen.getByRole("textbox", { name: "Ako vyzerá tvoj ideálny voľný deň?" }), {
      target: { value: "Prechádzka a dobrá káva." },
    });
    fireEvent.click(screen.getByRole("radio", { name: /Ukázať v Spojeniach: Ako vyzerá/ }));
    fireEvent.click(screen.getByRole("button", { name: "Káva" }));
    fireEvent.click(screen.getByRole("button", { name: "Posunúť video 2 vyššie" }));

    fireEvent.click(screen.getByRole("button", { name: "Náhľad" }));
    const preview = screen.getByRole("article", { name: "Náhľad karty v Spojeniach" });
    expect(preview).toHaveTextContent("Prechádzka a dobrá káva.");
    expect(preview).toHaveTextContent("Káva");
    expect(preview).not.toHaveTextContent("Ráno behám pri Dunaji.");
    expect(screen.queryByLabelText("Profilové video 1")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Po súhlase" }));
    expect(screen.getByLabelText("Profilové video 1")).toHaveAttribute("src", user.videoUrls[1]);
    fireEvent.click(screen.getByRole("button", { name: "Upraviť" }));
    fireEvent.click(screen.getByRole("button", { name: "Uložiť profil" }));
    expect(await screen.findByText("Profil je uložený.")).toBeVisible();
    expect(mocks.saveProfileCustomization).toHaveBeenCalledWith("user-1", {
      answers: { values: "Ráno behám pri Dunaji.", free_day: "Prechádzka a dobrá káva." },
      featuredPrompt: "free_day",
      interests: ["Káva"],
      videoOrder: [1, 0, 2, 3],
    });
  });

  it("shows featured track suggestions immediately and lets the user live-search and select one", async () => {
    const chosen = {
      id: "itunes:999",
      title: "Blinding Lights",
      artist: "The Weeknd",
      artworkUrl: "https://is1-ssl.mzstatic.com/image/300x300bb.jpg",
      previewUrl: "https://audio-ssl.itunes.apple.com/preview.m4a",
      spotifyUrl: "https://open.spotify.com/search/The%20Weeknd%20Blinding%20Lights",
    };
    mocks.searchFavoriteSongs.mockResolvedValue([chosen]);
    mocks.saveFavoriteSong.mockResolvedValue({
      title: chosen.title,
      artist: chosen.artist,
      artworkUrl: chosen.artworkUrl,
      previewUrl: chosen.previewUrl,
      spotifyUrl: chosen.spotifyUrl,
    });
    const onUpdateUser = vi.fn();

    render(
      <AssetDossier
        user={baseUser}
        onUpdateUser={onUpdateUser}
        onBack={vi.fn()}
        onSettings={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Vybrať skladbu" }));
    expect(await screen.findByText("Odporúčané skladby")).toBeVisible();
    expect(screen.getByText("Origami (feat. Ben Cristovao)")).toBeVisible();

    fireEvent.change(
      screen.getByLabelText("Vyhľadať skladbu alebo vložiť odkaz zo Spotify"),
      { target: { value: "Blinding Lights" } },
    );

    await waitFor(
      () => expect(mocks.searchFavoriteSongs).toHaveBeenCalledWith("Blinding Lights"),
      { timeout: 1500 },
    );
    expect(await screen.findByText("Blinding Lights")).toBeVisible();

    const selectBtn = screen.getByRole("button", { name: "Vybrať" });
    expect(selectBtn).toHaveClass("profile-bento-select-btn");
    fireEvent.click(selectBtn);

    await waitFor(() => expect(mocks.saveFavoriteSong).toHaveBeenCalledTimes(1));
    expect(onUpdateUser).toHaveBeenCalled();
  });
});
