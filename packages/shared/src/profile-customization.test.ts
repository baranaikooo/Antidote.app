import { describe, expect, it } from "vitest";
import {
  WEEKLY_NOTE_TTL_MS,
  featuredProfileAnswer,
  formatWeeklyNote,
  parseWeeklyNote,
  readProfileCustomization,
  readWeeklyNote,
  visibleProfileReflection,
  weeklyNoteExpiryLabel,
} from "./profile-customization";

describe("weekly note helpers", () => {
  const start = Date.parse("2026-12-19T12:00:00.000Z");

  it("formats and parses an active weekly note while collapsing whitespace", () => {
    const encoded = formatWeeklyNote("  Tento   týždeň\nbehám ráno. ", start);
    expect(encoded).toBe("Stopa [2026-12-19T12:00:00.000Z]: Tento týždeň behám ráno.");
    expect(parseWeeklyNote(encoded, start + 2 * 24 * 60 * 60 * 1000)).toEqual({
      text: "Tento týždeň behám ráno.",
      createdAt: "2026-12-19T12:00:00.000Z",
      expiresAt: "2026-12-26T12:00:00.000Z",
      expired: false,
      daysLeft: 5,
    });
    expect(visibleProfileReflection(encoded, start)).toBe("Tento týždeň behám ráno.");
  });

  it("expires after 7 days and hides expired notes from viewers and featured save", () => {
    const encoded = formatWeeklyNote("Skúšam piecť chlieb.", start)!;
    const afterExpiry = start + WEEKLY_NOTE_TTL_MS;
    expect(parseWeeklyNote(encoded, afterExpiry)?.expired).toBe(true);
    expect(visibleProfileReflection(encoded, afterExpiry)).toBeNull();
    const customization = readProfileCustomization({ free_day: encoded }, "free_day", [0, 1, 2, 3]);
    expect(featuredProfileAnswer(customization, start)).toBe(encoded);
    expect(featuredProfileAnswer(customization, afterExpiry)).toBeNull();
  });

  it("hides legacy A vs. B dilemmas without breaking plain text answers", () => {
    expect(visibleProfileReflection("A vs. B: Hory | More [A]", start)).toBeNull();
    expect(visibleProfileReflection("Rád chodím na kávu a do lesa.", start)).toBe(
      "Rád chodím na kávu a do lesa.",
    );
    expect(formatWeeklyNote("   ", start)).toBeNull();
  });

  it("reads the note from free_day slot without losing legacy values and formats Slovak expiry", () => {
    const encoded = formatWeeklyNote("Konečne som dočítal knihu.", start)!;
    const customization = readProfileCustomization(
      { values: "Úprimnosť", free_day: encoded },
      "free_day",
      [0, 1, 2, 3],
    );
    expect(readWeeklyNote(customization, start)?.text).toBe("Konečne som dočítal knihu.");
    expect(customization.answers.values).toBe("Úprimnosť");
    expect(weeklyNoteExpiryLabel(0)).toBe("Vypršala");
    expect(weeklyNoteExpiryLabel(1)).toBe("Zmizne zajtra");
    expect(weeklyNoteExpiryLabel(3)).toBe("Zostávajú 3 dni");
    expect(weeklyNoteExpiryLabel(7)).toBe("Zostáva 7 dní");
  });
});
