import { describe, expect, it } from "vitest";
import { swipeDirection } from "./discover-swipe";

describe("swipeDirection", () => {
  it("accepts deliberate swipes and short flicks in either direction", () => {
    expect(swipeDirection(-60, 10, 0, false)).toBe(1);
    expect(swipeDirection(20, 4, 700, false)).toBe(-1);
    expect(swipeDirection(-20, 4, -700, false)).toBe(1);
  });

  it("ignores canceled, vertical, slow, and reversed gestures", () => {
    expect(swipeDirection(-60, 0, -700, true)).toBe(0);
    expect(swipeDirection(-20, 25, -700, false)).toBe(0);
    expect(swipeDirection(-20, 4, -300, false)).toBe(0);
    expect(swipeDirection(-20, 4, 700, false)).toBe(0);
  });
});
