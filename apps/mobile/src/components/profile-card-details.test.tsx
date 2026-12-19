import React from "react";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { computeMatchCompatibility, formatProfileDilemma } from "@antidote/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProfileName, ProfileCardDetails, useProfileAudio } from "./profile-card-details";

const mocks = vi.hoisted(() => {
  const play = vi.fn();
  const pause = vi.fn();
  const replace = vi.fn();
  const seekTo = vi.fn();
  return {
    haptic: vi.fn(),
    setAudioModeAsync: vi.fn(),
    play,
    pause,
    replace,
    seekTo,
    player: { play, pause, replace, seekTo },
    useAudioPlayer: vi.fn(),
    status: {
      playing: false,
      isLoaded: false,
      didJustFinish: false,
      currentTime: 0,
      duration: 0,
      error: null as string | null,
    },
  };
});

vi.mock("react-native", () => ({
  ActivityIndicator: () => null,
  Linking: { openURL: vi.fn() },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Pressable: ({ children, onPress }: React.PropsWithChildren<{ onPress: () => void }>) => (
    <button onClick={onPress}>{children}</button>
  ),
  Text: ({ children }: React.PropsWithChildren) => <span>{children}</span>,
  View: ({
    children,
    accessibilityLabel,
  }: React.PropsWithChildren<{ accessibilityLabel?: string }>) => (
    <div aria-label={accessibilityLabel}>{children}</div>
  ),
}));
vi.mock("@/components/motion-pressable", async () => ({
  MotionPressable: (await import("react-native")).Pressable,
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: ({ children }: React.PropsWithChildren) => <div>{children}</div> },
  FadeInUp: { duration: () => ({ withInitialValues: () => ({ reduceMotion: () => ({}) }) }) },
  ReduceMotion: { System: "system" },
}));
vi.mock("lucide-react-native", () => ({
  Check: () => null,
  ChevronDown: () => null,
  ChevronUp: () => null,
  Disc3: () => null,
  ExternalLink: () => null,
  Mic: () => null,
  Pause: () => null,
  Play: () => null,
  ShieldCheck: () => null,
}));
vi.mock("@/typography", () => ({ typography: { title: "title" } }));
vi.mock("expo-audio", () => ({
  setAudioModeAsync: mocks.setAudioModeAsync,
  useAudioPlayer: (...args: unknown[]) => {
    mocks.useAudioPlayer(...args);
    return mocks.player;
  },
  useAudioPlayerStatus: () => mocks.status,
}));
vi.mock("expo-image", () => ({ Image: () => null }));
vi.mock("expo-router", () => ({ useFocusEffect: () => {} }));
vi.mock("@/lib/haptics", () => ({ useHaptic: () => mocks.haptic }));
vi.mock("@/lib/theme-context", () => ({ useAppTheme: () => ({ palette: {} }) }));
vi.mock("@/components/resonance-avatar", () => ({ ResonanceAvatar: () => null }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.setAudioModeAsync.mockResolvedValue(undefined);
  mocks.seekTo.mockResolvedValue(undefined);
  mocks.status = {
    playing: false,
    isLoaded: false,
    didJustFinish: false,
    currentTime: 0,
    duration: 0,
    error: null,
  };
});

it("shows both priority distributions, including zeros, only when expanded", () => {
  const compatibility = computeMatchCompatibility({
    viewerPriorities: [3, 2, 2, 1, 2],
    candidatePriorities: [4, 0, 3, 2, 1],
  });
  render(<ProfileCardDetails compatibility={compatibility} opener={<span>Otvoriť otázku</span>} />);
  expect(screen.getByText("Čo máme spoločné?").compareDocumentPosition(
    screen.getByText("Otvoriť otázku"),
  ) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByText("Kariéra")).toBeNull();
  fireEvent.click(screen.getByText("Čo máme spoločné?"));
  expect(screen.getByText("Zhoda priorít · 70 %")).toBeTruthy();
  expect(screen.getByLabelText("Kariéra. Ty 2 z 5, druhý profil 0 z 5")).toBeTruthy();
  fireEvent.click(screen.getByText("Čo máme spoločné?"));
  expect(screen.queryByText("Kariéra")).toBeNull();
  expect(mocks.haptic.mock.calls).toEqual([["tick"], ["tick"]]);
});

it("does not imply shared values when only one profile has answers", () => {
  const compatibility = computeMatchCompatibility({ candidateTopPriority: "rodina" });
  render(<ProfileCardDetails compatibility={compatibility} opener={<span>Otvoriť otázku</span>} />);
  expect(screen.queryByText("Čo máme spoločné?")).toBeNull();
  fireEvent.click(screen.getByText("Viac o profile"));
  expect(screen.getByText("V druhom profile je dôležitá rodina.")).toBeTruthy();
});

describe("useProfileAudio", () => {
  it("loads lazily on play and enables silent-mode playback", async () => {
    const url = "https://audio-ssl.itunes.apple.com/preview.m4a";
    const { result } = renderHook(() => useProfileAudio(url, { lazy: true }));

    expect(mocks.useAudioPlayer).toHaveBeenCalledWith(null, { updateInterval: 150 });
    expect(mocks.replace).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.play();
    });

    expect(mocks.setAudioModeAsync).toHaveBeenCalledWith({
      allowsRecording: false,
      playsInSilentMode: true,
    });
    expect(mocks.replace).toHaveBeenCalledWith(url);
    expect(mocks.play).toHaveBeenCalledTimes(1);
  });

  it("does not start playback if paused while audio session setup is pending", async () => {
    let resolveAudioMode!: () => void;
    mocks.setAudioModeAsync.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveAudioMode = resolve;
        }),
    );

    const { result } = renderHook(() =>
      useProfileAudio("https://audio-ssl.itunes.apple.com/preview.m4a", { lazy: true }),
    );

    let playPromise!: Promise<void>;
    act(() => {
      playPromise = result.current.play();
    });
    act(() => {
      result.current.pause();
    });
    await act(async () => {
      resolveAudioMode();
      await playPromise;
    });

    expect(mocks.pause).toHaveBeenCalledTimes(1);
    expect(mocks.play).not.toHaveBeenCalled();
  });

  it("seeks back to start when replaying a finished track", async () => {
    const url = "https://audio-ssl.itunes.apple.com/preview.m4a";
    mocks.status.isLoaded = true;
    mocks.status.didJustFinish = true;
    mocks.status.duration = 30;
    mocks.status.currentTime = 30;

    const { result } = renderHook(() => useProfileAudio(url));

    await act(async () => {
      await result.current.play();
    });

    await waitFor(() => expect(mocks.seekTo).toHaveBeenCalledWith(0));
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(mocks.play).toHaveBeenCalledTimes(1);
  });
});

it("keeps the owner's name and age visible and updates the badge when verification changes", () => {
  const name = "Daniela, 30";
  const { rerender } = render(<ProfileName name={name} verified={false} />);
  expect(screen.getByText(name)).toBeTruthy();
  expect(screen.queryByLabelText("Overený profil")).toBeNull();
  rerender(<ProfileName name={name} verified />);
  expect(screen.getByLabelText("Overený profil")).toBeTruthy();
  rerender(<ProfileName name={name} verified={false} />);
  expect(screen.queryByLabelText("Overený profil")).toBeNull();
  expect(screen.getByText(name)).toBeTruthy();
});

it("lets viewers guess a custom A vs. B dilemma and reveals the pick", () => {
  const encoded = formatProfileDilemma({
    optionA: "Nočný vlak bez cieľa",
    optionB: "Prázdne mesto ráno",
    pick: "B",
  });
  expect(encoded).toBe("A vs. B: Nočný vlak bez cieľa | Prázdne mesto ráno [B]");
  render(<ProfileCardDetails answer={encoded} opener={<span>Otvoriť otázku</span>} />);
  expect(screen.getByText("Tipni si, čo si vybral/a")).toBeTruthy();
  fireEvent.click(screen.getByText("Nočný vlak bez cieľa"));
  expect(screen.getByText(/Prekvapenie · vybral\/a si druhú voľbu/)).toBeTruthy();
  expect(screen.getByText("Jeho/jej voľba")).toBeTruthy();
  expect(mocks.haptic).toHaveBeenCalledWith("tick");
});

it("confirms a matching dilemma guess with success feedback", () => {
  const encoded = formatProfileDilemma({
    optionA: "Káva v daždi",
    optionB: "Ticho doma",
    pick: "A",
  });
  render(<ProfileCardDetails answer={encoded} opener={<span>Otvoriť otázku</span>} />);
  fireEvent.click(screen.getByText("Káva v daždi"));
  expect(screen.getByText(/Trafil\/a si · obaja prvá voľba/)).toBeTruthy();
  expect(mocks.haptic).toHaveBeenCalledWith("success");
});
