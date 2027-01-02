import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { expect, it, vi } from "vitest";
import { ProfileVisibilityPreview } from "./profile-visibility-preview";

const verification = vi.hoisted(() => vi.fn());
vi.mock("@/components/didit-verification", () => ({ useLivenessStatus: verification }));
vi.mock("react-native", () => ({
  View: "div",
  Text: "span",
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: "div" },
  FadeIn: { duration: () => ({ reduceMotion: () => undefined }) },
  ReduceMotion: { System: "system" },
}));
vi.mock("lucide-react-native", () => ({ Lock: () => null, Eye: () => null, EyeOff: () => null }));
vi.mock("@/lib/theme-context", () => ({ useAppTheme: () => ({ palette: {} }) }));
vi.mock("@/lib/haptics", () => ({ useHaptic: () => vi.fn() }));
vi.mock("@/components/profile-sheet", () => ({
  ProfileAction: ({ label, onPress }: { label: string; onPress: () => void }) => (
    <button onClick={onPress}>{label}</button>
  ),
}));
vi.mock("@/components/profile-card-details", () => ({
  HiddenFieldNote: ({ block }: { block: { field: string; reason: string } }) => (
    <span>{`${block.field}:${block.reason}`}</span>
  ),
  MatchCardIdentity: ({ name, city, verified }: { name: string; city?: string | null; verified: boolean }) => (
    <><span>{name}</span>{city && <span>{city}</span>}{verified && <span>Overený</span>}</>
  ),
  ProfileCardDetails: ({ answer, compatibility }: { answer: string; compatibility?: unknown }) => (
    <span>{compatibility ? "Self-match" : answer}</span>
  ),
}));
vi.mock("@/components/story-moments-card", () => ({
  StoryMomentsCard: ({ videos }: { videos: string[] }) => <span>{videos.join(",")}</span>,
}));

const profile = { name: "Daniela", age: 30, city: "Nitra" };

it("starts on the public card without a self-match and mounts clips only in the private preview", () => {
  verification.mockReturnValue({ data: { state: "verified" } });
  render(
    <ProfileVisibilityPreview ownerId="owner" profile={profile} videos={["second", "first"]} answer="Moja odpoveď" />
  );
  expect(screen.getByText("Overený")).toBeTruthy();
  expect(screen.getByText("Daniela")).toBeTruthy();
  expect(screen.getByText("Moja odpoveď")).toBeTruthy();
  expect(screen.queryByText("second,first")).toBeNull();
  fireEvent.click(screen.getByText("Náhľad po súhlase"));
  expect(screen.getByText("second,first")).toBeTruthy();
  fireEvent.click(screen.getByText("Späť na kartu"));
  expect(screen.queryByText("second,first")).toBeNull();
});

it("omits the video action when there are no clips", () => {
  verification.mockReturnValue({ data: { state: "pending" } });
  render(<ProfileVisibilityPreview ownerId="owner" profile={profile} videos={[]} />);
  expect(screen.queryByText("Overený")).toBeNull();
  expect(screen.queryByText("Náhľad po súhlase")).toBeNull();
  expect(screen.getByText("Zatiaľ nemáš žiadne videá.")).toBeTruthy();
});

it("hides city or videos and shows the intentional omission reason when configured", () => {
  verification.mockReturnValue({ data: { state: "verified" } });
  const { rerender } = render(
    <ProfileVisibilityPreview
      ownerId="owner"
      profile={profile}
      videos={["clip"]}
      hiddenField={{ field: "city", reason: "Pendlujem medzi dvoma mestami." }}
    />,
  );
  expect(screen.queryByText("Nitra")).toBeNull();
  expect(screen.getByText("city:Pendlujem medzi dvoma mestami.")).toBeTruthy();

  rerender(
    <ProfileVisibilityPreview
      ownerId="owner"
      profile={profile}
      videos={["clip"]}
      hiddenField={{ field: "moments", reason: "Po prvej hlasovke." }}
      priorityModes={["same", "same", "complement", "same", "same"]}
    />,
  );
  expect(screen.getByText("Nitra")).toBeTruthy();
  expect(screen.getByText("moments:Po prvej hlasovke.")).toBeTruthy();
  expect(screen.queryByText("Náhľad po súhlase")).toBeNull();
  expect(screen.getByText("Hľadáš opak: Stabilita")).toBeTruthy();
});
