import { describe, expect, it } from "vitest";
import { computeMatchCompatibility } from "./match-compatibility";

describe("computeMatchCompatibility with mirror vs complement modes", () => {
  it("preserves L1 mirror overlap when modes are omitted or all same", () => {
    const result = computeMatchCompatibility({
      viewerPriorities: [3, 2, 2, 1, 2],
      candidatePriorities: [4, 0, 3, 2, 1],
    });
    expect(result?.overlapPct).toBe(70);
    expect(result?.sharedPriorities).toEqual(["Rodina", "Stabilita"]);
    expect(result?.complementPriorities).toEqual([]);
  });

  it("scores complement priorities against 5 - viewerToken and rewards opposites", () => {
    const aligned = computeMatchCompatibility({
      viewerPriorities: [0, 2, 0, 5, 3],
      viewerPriorityModes: ["same", "same", "complement", "complement", "same"],
      candidatePriorities: [0, 2, 5, 0, 3],
    });
    expect(aligned?.overlapPct).toBe(100);
    expect(aligned?.complementPriorities).toEqual(["Stabilita", "Tvorivosť"]);
    expect(aligned?.sharedPriorities).toEqual(["Sloboda", "Kariéra"]);
    expect(aligned?.priorities?.[2]).toMatchObject({
      label: "Stabilita",
      viewer: 0,
      candidate: 5,
      mode: "complement",
      target: 5,
      complementAligned: true,
    });

    const clone = computeMatchCompatibility({
      viewerPriorities: [0, 2, 0, 5, 3],
      viewerPriorityModes: ["same", "same", "complement", "complement", "same"],
      candidatePriorities: [0, 2, 0, 5, 3],
    });
    expect(clone?.overlapPct).toBe(50);
    expect(clone?.complementPriorities).toEqual([]);
  });
});
