import { describe, expect, it } from "vitest";
import {
  DEFAULT_PRIORITY_MATCH_MODES,
  WEEKLY_NOTE_TTL_MS,
  applyProfilePrefsToCustomization,
  encodeProfilePrefs,
  featuredProfileAnswer,
  formatWeeklyNote,
  parseProfilePrefs,
  parseWeeklyNote,
  readProfileCustomization,
  readWeeklyNote,
  stripProfilePrefs,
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

describe("profile prefs helpers (mirror/complement + hidden field)", () => {
  it("omits prefs payload when all modes are default and no field is hidden", () => {
    expect(encodeProfilePrefs(DEFAULT_PRIORITY_MATCH_MODES, null)).toBeNull();
    const parsed = parseProfilePrefs(null);
    expect(parsed.priorityModes).toEqual(DEFAULT_PRIORITY_MATCH_MODES);
    expect(parsed.hiddenField).toBeNull();
  });

  it("round-trips priority modes and hidden field while stripping metadata from visible answers", () => {
    const base = readProfileCustomization(
      { curiosity: "Analógové fotoaparáty" },
      "curiosity",
      [0, 1, 2, 3],
    );
    const updated = applyProfilePrefsToCustomization(base, {
      priorityModes: ["same", "same", "complement", "complement", "same"],
      hiddenField: { field: "city", reason: "  Pendlujem  medzi dvoma mestami. " },
    });

    expect(updated.answers.curiosity).toBe(
      "Analógové fotoaparáty\nPrefs [00110|city]: Pendlujem medzi dvoma mestami.",
    );
    expect(visibleProfileReflection(updated.answers.curiosity)).toBe("Analógové fotoaparáty");
    expect(featuredProfileAnswer(updated)).toBe("Analógové fotoaparáty");

    const reparsed = readProfileCustomization(
      updated.answers,
      updated.featuredPrompt,
      updated.videoOrder,
    );
    expect(reparsed.priorityModes).toEqual(["same", "same", "complement", "complement", "same"]);
    expect(reparsed.hiddenField).toEqual({
      field: "city",
      reason: "Pendlujem medzi dvoma mestami.",
    });
  });

  it("does not expose metadata-only curiosity slot as featured or visible answer", () => {
    const base = readProfileCustomization({}, null, [0, 1, 2, 3]);
    const updated = applyProfilePrefsToCustomization(base, {
      hiddenField: { field: "song", reason: "Hudbu radšej ukážem naživo." },
    });
    expect(stripProfilePrefs(updated.answers.curiosity)).toBeNull();
    expect(visibleProfileReflection(updated.answers.curiosity)).toBeNull();
    const reparsed = readProfileCustomization(updated.answers, "curiosity", updated.videoOrder);
    expect(reparsed.featuredPrompt).toBeNull();
    expect(reparsed.hiddenField).toEqual({
      field: "song",
      reason: "Hudbu radšej ukážem naživo.",
    });
  });

  it("clears curiosity slot cleanly when prefs reset to defaults without legacy text", () => {
    const base = readProfileCustomization({}, null, [0, 1, 2, 3]);
    const withPrefs = applyProfilePrefsToCustomization(base, {
      priorityModes: ["complement", "same", "same", "same", "same"],
      hiddenField: { field: "moments", reason: "Po prvej hlasovke." },
    });
    const reset = applyProfilePrefsToCustomization(withPrefs, {
      priorityModes: DEFAULT_PRIORITY_MATCH_MODES,
      hiddenField: null,
    });
    expect(reset.answers.curiosity).toBeUndefined();
    expect(reset.hiddenField).toBeNull();
    expect(reset.priorityModes).toEqual(DEFAULT_PRIORITY_MATCH_MODES);
  });
});
