import { describe, expect, it } from "vitest";
import {
  formatProfileDilemma,
  parseProfileDilemma,
  readProfileCustomization,
  readProfileDilemma,
} from "./profile-customization";

describe("profile dilemma helpers", () => {
  it("formats and parses valid A vs. B dilemmas while sanitizing delimiters", () => {
    const encoded = formatProfileDilemma({
      optionA: "  Hory | les [A] ",
      optionB: "More [B] v lete",
      pick: "B",
    });
    expect(encoded).toBe("A vs. B: Hory / les | More v lete [B]");
    expect(parseProfileDilemma(encoded)).toEqual({
      optionA: "Hory / les",
      optionB: "More v lete",
      pick: "B",
    });
  });

  it("returns null for empty options or legacy plain-text answers", () => {
    expect(formatProfileDilemma({ optionA: " ", optionB: "More", pick: "A" })).toBeNull();
    expect(parseProfileDilemma("Rád chodím na kávu a do lesa.")).toBeNull();
  });

  it("reads the dilemma from featured or free_day slot without losing legacy values", () => {
    const encoded = formatProfileDilemma({
      optionA: "Nočný vlak",
      optionB: "Ranné mesto",
      pick: "A",
    })!;
    const customization = readProfileCustomization(
      { values: "Úprimnosť", free_day: encoded },
      "free_day",
      [0, 1, 2, 3],
    );
    expect(readProfileDilemma(customization)).toEqual({
      optionA: "Nočný vlak",
      optionB: "Ranné mesto",
      pick: "A",
    });
    expect(customization.answers.values).toBe("Úprimnosť");
  });
});
