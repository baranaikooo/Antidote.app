import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createPortal } from "react-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useProfileCustomizationAutosave } from "@/hooks/use-profile-customization-autosave";
import type { UserProfile } from "@/lib/resonance";
import { AssetDossier as ProfileDossier } from "./AssetDossier";

const mocks = vi.hoisted(() => ({
  searchFavoriteSongs: vi.fn(),
  saveFavoriteSong: vi.fn(),
  saveProfileCustomization: vi.fn(),
  saveProfileVoiceIntro: vi.fn(),
  removeProfileVoiceIntro: vi.fn(),
  fetchSharedProfileVideos: vi.fn(),
  capturedVideo: vi.fn<() => Blob>(),
}));

vi.mock("@/lib/favorite-song", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/favorite-song")>();
  return {
    ...actual,
    searchFavoriteSongs: mocks.searchFavoriteSongs,
    saveFavoriteSong: mocks.saveFavoriteSong,
  };
});
vi.mock("@/lib/supabase", () => ({
  supabase: {},
  saveProfileCustomization: mocks.saveProfileCustomization,
  saveProfileVoiceIntro: mocks.saveProfileVoiceIntro,
  removeProfileVoiceIntro: mocks.removeProfileVoiceIntro,
}));
vi.mock("@/lib/conversations", () => ({
  fetchSharedProfileVideos: mocks.fetchSharedProfileVideos,
}));
vi.mock("@/hooks/use-haptics", () => ({ useHaptic: () => () => {} }));
vi.mock("@/components/VideoRecorderModal", () => ({
  VideoRecorderModal: ({
    slotIndex,
    onCapture,
    onClose,
  }: {
    slotIndex: number | null;
    onCapture: (index: number, video: Blob) => Promise<void>;
    onClose: () => void;
  }) =>
    slotIndex === null
      ? null
      : createPortal(
          <div role="dialog" aria-modal="true" aria-label="Mock kamera">
            <button type="button" onClick={onClose}>
              Zavrieť mock kameru
            </button>
            <button type="button" onClick={() => void onCapture(slotIndex, mocks.capturedVideo())}>
              Uložiť mock video
            </button>
          </div>,
          document.body,
        ),
}));

type DossierProps = Omit<ComponentProps<typeof ProfileDossier>, "profileAutosave">;

function DossierWithAutosave({ user: initialUser, onUpdateUser, ...props }: DossierProps) {
  const [user, setUser] = useState<UserProfile | null>(initialUser);
  const update: DossierProps["onUpdateUser"] = (updater) => {
    setUser(updater);
    onUpdateUser(updater);
  };
  const profileAutosave = useProfileCustomizationAutosave(user?.id, update);
  return (
    user && (
      <ProfileDossier
        {...props}
        user={user}
        onUpdateUser={update}
        profileAutosave={profileAutosave}
      />
    )
  );
}

function AssetDossier(props: DossierProps) {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <DossierWithAutosave {...props} />
    </QueryClientProvider>
  );
}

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
  vi.unstubAllGlobals();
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
    expect(screen.getByRole("region", { name: "Hlasová vizitka" })).toBeVisible();
    expect(screen.queryByRole("region", { name: "Záujmy" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Videomomenty" })).toBeVisible();
    expect(screen.queryByText("Okruh hľadania")).not.toBeInTheDocument();
    expect(screen.queryByText("Koho hľadáš")).not.toBeInTheDocument();
    expect(screen.getByText("Bezpečný")).toBeVisible();

    expect(screen.getAllByRole("button", { name: "Nastavenia" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Nastavenia" }));
    expect(onSettings).toHaveBeenCalledOnce();
  });

  it("shows a saved voice intro player and allows quick theme toggling from the profile header", () => {
    const onToggleTheme = vi.fn();
    const user: UserProfile = {
      ...baseUser,
      voiceIntroPath: "user-1/intro_123_abc.webm",
      voiceIntroUrl: "https://example.com/intro.webm",
      voiceIntroDuration: 8,
    };
    render(
      <AssetDossier
        user={user}
        isDark={false}
        onToggleTheme={onToggleTheme}
        onUpdateUser={vi.fn()}
        onBack={vi.fn()}
        onSettings={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "Prehrať: Tvoj hlas na karte" })).toBeVisible();
    expect(screen.getByText("0:08")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Prepnúť na tmavý režim" }));
    expect(onToggleTheme).toHaveBeenCalledOnce();
  });

  it("automatically saves the latest edited answer and video order, and previews the answer", async () => {
    const onUpdateUser = vi.fn();
    const user = {
      ...baseUser,
      videoUrls: ["https://example.com/first.mp4", "https://example.com/second.mp4"],
    };
    mocks.saveProfileCustomization.mockResolvedValue(undefined);
    render(
      <AssetDossier
        user={user}
        onUpdateUser={onUpdateUser}
        onBack={vi.fn()}
        onSettings={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Upraviť profil" }));
    await screen.findByRole("dialog", { name: "Tvoj profil" });
    fireEvent.change(screen.getByRole("textbox", { name: "Ako vyzerá tvoj ideálny voľný deň?" }), {
      target: { value: "Prechádzka a dobrá káva." },
    });
    expect(screen.queryByRole("radio", { name: /Ukázať v Spojeniach/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Uložiť profil" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Záujmy" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Nasledujúci moment" }));
    fireEvent.click(screen.getByRole("button", { name: "Nastaviť video 2 ako profilové" }));

    fireEvent.click(screen.getByRole("button", { name: "Náhľad" }));
    const preview = screen.getByRole("article", { name: "Náhľad karty v Spojeniach" });
    expect(preview).toHaveTextContent("Prechádzka a dobrá káva.");
    expect(preview).not.toHaveTextContent("Ráno behám pri Dunaji.");
    expect(screen.queryByLabelText("Profilové video 1")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Po súhlase" }));
    expect(screen.getByLabelText("Profilové video 1")).toHaveAttribute("src", user.videoUrls[1]);
    expect(await screen.findByText("Zmeny sú uložené.")).toBeVisible();
    expect(mocks.saveProfileCustomization).toHaveBeenCalledWith("user-1", {
      answers: { values: "Ráno behám pri Dunaji.", free_day: "Prechádzka a dobrá káva." },
      featuredPrompt: "free_day",
      videoOrder: [1, 0, 2, 3],
    });
  });

  it("saves deletion after an in-flight write and keeps old private answers private", async () => {
    let finishFirstWrite!: () => void;
    const firstWrite = new Promise<void>((resolve) => {
      finishFirstWrite = resolve;
    });
    mocks.saveProfileCustomization.mockReturnValueOnce(firstWrite).mockResolvedValue(undefined);
    const user = {
      ...baseUser,
      sharedReflection: null,
      customization: {
        answers: { values: "Staršia súkromná odpoveď." },
        featuredPrompt: null,
        videoOrder: [0, 1, 2, 3],
      },
    };
    render(
      <AssetDossier user={user} onUpdateUser={vi.fn()} onBack={vi.fn()} onSettings={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Upraviť profil" }));
    const answer = await screen.findByRole("textbox", {
      name: "Ako vyzerá tvoj ideálny voľný deň?",
    });
    fireEvent.change(answer, { target: { value: "Káva." } });
    await waitFor(() => expect(mocks.saveProfileCustomization).toHaveBeenCalledTimes(1));
    fireEvent.change(answer, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Zavrieť editor profilu" }));
    expect(mocks.saveProfileCustomization).toHaveBeenCalledTimes(1);

    finishFirstWrite();
    await waitFor(() =>
      expect(mocks.saveProfileCustomization).toHaveBeenLastCalledWith("user-1", {
        answers: { values: "Staršia súkromná odpoveď." },
        featuredPrompt: null,
        videoOrder: [0, 1, 2, 3],
      }),
    );
    expect(mocks.saveProfileCustomization).toHaveBeenCalledTimes(2);
  });

  it("keeps the edited answer available to retry after a failed autosave", async () => {
    mocks.saveProfileCustomization
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValue(undefined);
    render(
      <AssetDossier user={baseUser} onUpdateUser={vi.fn()} onBack={vi.fn()} onSettings={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Upraviť profil" }));
    const answer = await screen.findByRole("textbox", {
      name: "Ako vyzerá tvoj ideálny voľný deň?",
    });
    fireEvent.change(answer, { target: { value: "Káva." } });
    const retry = await screen.findByRole("button", { name: "Skúsiť znova" });
    expect(answer).toHaveValue("Káva.");
    fireEvent.click(retry);
    expect(await screen.findByText("Zmeny sú uložené.")).toBeVisible();
    expect(mocks.saveProfileCustomization).toHaveBeenCalledTimes(2);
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

    fireEvent.change(screen.getByLabelText("Vyhľadať skladbu alebo vložiť odkaz zo Spotify"), {
      target: { value: "Blinding Lights" },
    });

    await waitFor(() => expect(mocks.searchFavoriteSongs).toHaveBeenCalledWith("Blinding Lights"), {
      timeout: 1500,
    });
    expect(await screen.findByText("Blinding Lights")).toBeVisible();

    const selectBtn = screen.getByRole("button", { name: "Vybrať" });
    expect(selectBtn).toHaveClass("profile-bento-select-btn");
    fireEvent.click(selectBtn);

    await waitFor(() => expect(mocks.saveFavoriteSong).toHaveBeenCalledTimes(1));
    expect(onUpdateUser).toHaveBeenCalled();
  });

  it("closes the modal profile drawer while VideoRecorderModal is open and restores it on close", async () => {
    render(
      <AssetDossier user={baseUser} onUpdateUser={vi.fn()} onBack={vi.fn()} onSettings={vi.fn()} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Upraviť videomomenty" }));
    await screen.findByRole("dialog", { name: "Tvoj profil" });

    fireEvent.click(screen.getByRole("button", { name: "Nasledujúci moment" }));
    fireEvent.click(screen.getByRole("button", { name: "Nahrať video 2 kamerou" }));
    expect(screen.getByRole("dialog", { name: "Tvoj profil" })).toHaveAttribute(
      "data-state",
      "closed",
    );
    const cameraDialog = await screen.findByRole("dialog", { name: "Mock kamera" });
    expect(cameraDialog).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Zavrieť mock kameru" }));
    await waitFor(() =>
      expect(screen.getByRole("dialog", { name: "Tvoj profil" })).toHaveAttribute(
        "data-state",
        "open",
      ),
    );
  });

  it("uses the original camera clip when it fits the profile upload limit", async () => {
    const blob = new Blob([new Uint8Array(4.75 * 1024 * 1024)], { type: "video/webm" });
    const createObjectURL = vi.fn().mockReturnValue("blob:original-video");
    mocks.capturedVideo.mockReturnValue(blob);
    vi.stubGlobal(
      "URL",
      class extends URL {
        static createObjectURL = createObjectURL;
      },
    );
    vi.stubGlobal(
      "HTMLCanvasElement",
      class extends HTMLCanvasElement {
        captureStream(): MediaStream {
          throw new Error("A clip within the limit must not be re-encoded");
        }
      },
    );
    vi.stubGlobal("MediaRecorder", vi.fn());

    render(
      <AssetDossier
        user={{ ...baseUser, id: "00000000-0000-0000-0000-000000000001" }}
        onUpdateUser={vi.fn()}
        onBack={vi.fn()}
        onSettings={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Upraviť videomomenty" }));
    fireEvent.click(await screen.findByRole("button", { name: "Nasledujúci moment" }));
    fireEvent.click(await screen.findByRole("button", { name: "Nahrať video 2 kamerou" }));
    fireEvent.click(await screen.findByRole("button", { name: "Uložiť mock video" }));
    await waitFor(() => expect(createObjectURL).toHaveBeenCalledExactlyOnceWith(blob));
  });
});
