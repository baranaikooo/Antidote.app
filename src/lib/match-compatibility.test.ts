import { describe, expect, it } from "vitest";
import { computeMatchCompatibility } from "./match-compatibility";

describe("computeMatchCompatibility", () => {
  it("computes value overlap percentage and shared priority labels from token distributions", () => {
    const result = computeMatchCompatibility({
      viewerPriorities: [4, 1, 3, 1, 1],
      candidatePriorities: [3, 1, 4, 1, 1],
      viewerSong: {
        title: "505",
        artist: "Arctic Monkeys",
        artworkUrl: null,
        previewUrl: null,
        spotifyUrl: "https://open.spotify.com/track/1",
      },
      candidateSong: {
        title: "Do I Wanna Know?",
        artist: "arctic monkeys",
        artworkUrl: null,
        previewUrl: null,
        spotifyUrl: "https://open.spotify.com/track/2",
      },
    });

    expect(result).toEqual({
      priorities: [
        { label: "Rodina", viewer: 4, candidate: 3 },
        { label: "Kariéra", viewer: 1, candidate: 1 },
        { label: "Stabilita", viewer: 3, candidate: 4 },
        { label: "Tvorivosť", viewer: 1, candidate: 1 },
        { label: "Sloboda", viewer: 1, candidate: 1 },
      ],
      overlapPct: 90,
      sharedPriorities: ["Rodina", "Stabilita"],
      candidateTopHighlights: [],
      sameArtist: true,
      sameTrack: false,
      sharedArtistName: "arctic monkeys",
    });
  });

  it("falls back to shared top priority and detects matching song titles", () => {
    const result = computeMatchCompatibility({
      viewerTopPriority: "kreativita",
      candidateTopPriority: "kreativita",
      viewerSong: {
        title: "Jazda",
        artist: "Kali",
        artworkUrl: null,
        previewUrl: null,
        spotifyUrl: "https://open.spotify.com/track/1",
      },
      candidateSong: {
        title: "jazda",
        artist: "Kali",
        artworkUrl: null,
        previewUrl: null,
        spotifyUrl: "https://open.spotify.com/track/1",
      },
    });

    expect(result).toEqual({
      overlapPct: null,
      sharedPriorities: ["Tvorivosť"],
      candidateTopHighlights: [],
      sameArtist: true,
      sameTrack: true,
      sharedArtistName: "Kali",
    });
  });
});
