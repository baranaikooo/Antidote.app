import { computeMatchCompatibility, FEATURED_SONGS } from "@antidote/shared";
import { render } from "@testing-library/react";
import React from "react";
import { expect, it, vi } from "vitest";
import { CompatibilitySummary } from "./compatibility-summary";

vi.mock("react-native", () => ({
  Text: ({ children }: React.PropsWithChildren) => <span>{children}</span>,
}));
vi.mock("@/lib/theme-context", () => ({ useAppTheme: () => ({ palette: {} }) }));

function summary(input: Parameters<typeof computeMatchCompatibility>[0]) {
  return render(<CompatibilitySummary compatibility={computeMatchCompatibility(input)} />).container
    .textContent;
}

it("identifies shared values and the direction of the largest difference", () => {
  expect(summary({ viewerPriorities: [3, 2, 2, 1, 2], candidatePriorities: [4, 0, 3, 2, 1] })).toBe(
    "Pre vás oboch sú dôležité rodina a stabilita. Kariéra je dôležitejšia pre teba.",
  );
  expect(
    summary({ viewerPriorities: [5, 5, 0, 0, 0], candidatePriorities: [3, 2, 5, 0, 0] }),
  ).toContain("Stabilita je dôležitejšia pre druhú stranu.");
});

it("does not invent differences or shared values with missing or identical answers", () => {
  expect(summary({})).toBe("");
  expect(summary({ candidateTopPriority: "rodina" })).toBe("V druhom profile je dôležitá rodina.");
  expect(summary({ viewerTopPriority: "rodina", candidateTopPriority: "rodina" })).toBe(
    "Rodina je pre vás oboch dôležitá.",
  );
  expect(summary({ viewerPriorities: [5, 5, 0, 0, 0], candidatePriorities: [5, 5, 0, 0, 0] })).toBe(
    "Pre vás oboch sú dôležité rodina a kariéra.",
  );
});

it("distinguishes a shared song from a shared artist", () => {
  const song = FEATURED_SONGS[0];
  expect(summary({ viewerSong: song, candidateSong: song })).toBe(
    "Obaja ste si vybrali rovnakú skladbu.",
  );
  expect(summary({ viewerSong: song, candidateSong: { ...song, title: "Iná skladba" } })).toBe(
    `Obaja počúvate rovnakého interpreta – ${song.artist}.`,
  );
});

it("describes complement alignment when seeking an opposite priority", () => {
  expect(
    summary({
      viewerPriorities: [0, 2, 0, 5, 3],
      viewerPriorityModes: ["same", "same", "complement", "same", "same"],
      candidatePriorities: [0, 2, 5, 0, 3],
    }),
  ).toContain("V kategórii stabilita hľadáš opak a druhý profil ťa dopĺňa.");
});
