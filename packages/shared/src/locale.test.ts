import { describe, expect, it } from "vitest";
import {
  normalizeLocale,
  normalizeLocaleMode,
  pickLocaleText,
  resolveLocale,
} from "./locale";

describe("locale helpers", () => {
  it("normalizes Slovak, Czech, and English tags", () => {
    expect(normalizeLocale("sk-SK")).toBe("sk");
    expect(normalizeLocale("cs_CZ")).toBe("cs");
    expect(normalizeLocale("cz")).toBe("cs");
    expect(normalizeLocale("en-GB")).toBe("en");
    expect(normalizeLocale("de-DE")).toBeNull();
  });

  it("normalizes locale modes including system", () => {
    expect(normalizeLocaleMode("system")).toBe("system");
    expect(normalizeLocaleMode("cs")).toBe("cs");
    expect(normalizeLocaleMode("fr")).toBeNull();
  });

  it("auto-detects system locale and respects explicit override", () => {
    expect(resolveLocale("system", "sk-SK")).toBe("sk");
    expect(resolveLocale("system", "cs-CZ")).toBe("cs");
    expect(resolveLocale("system", "en-US")).toBe("en");
    expect(resolveLocale("system", "de-DE")).toBe("en");
    expect(resolveLocale("cs", "en-US")).toBe("cs");
  });

  it("picks the matching localized string", () => {
    expect(pickLocaleText("sk", "Ahoj", "Čau", "Hi")).toBe("Ahoj");
    expect(pickLocaleText("cs", "Ahoj", "Čau", "Hi")).toBe("Čau");
    expect(pickLocaleText("en", "Ahoj", "Čau", "Hi")).toBe("Hi");
  });
});
