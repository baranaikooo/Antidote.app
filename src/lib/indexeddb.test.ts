import { describe, expect, it } from "vitest";
import { onboardingSnippetKey } from "@/lib/indexeddb";

describe("onboardingSnippetKey", () => {
  it("scopes snippet keys by userId and slot index", () => {
    expect(onboardingSnippetKey("user-a", 0)).toBe("user-a:snippet_1");
    expect(onboardingSnippetKey("user-b", 0)).toBe("user-b:snippet_1");
    expect(onboardingSnippetKey("user-a", 0)).not.toBe(onboardingSnippetKey("user-b", 0));
    expect(onboardingSnippetKey("user-a", 3)).toBe("user-a:snippet_4");
  });
});
