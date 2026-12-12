import { render, screen } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ThreadBubbleText } from "./thread-bubble-text";

const mocks = vi.hoisted(() => ({
  os: "android" as "android" | "ios",
}));

vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return mocks.os;
    },
  },
  Text: ({
    children,
    style,
    textBreakStrategy,
    ...rest
  }: {
    children?: React.ReactNode;
    style?: unknown;
    textBreakStrategy?: string;
  }) => (
    <span
      data-break-strategy={textBreakStrategy}
      data-style={JSON.stringify(style)}
      {...(rest as Record<string, unknown>)}
    >
      {children}
    </span>
  ),
}));

describe("ThreadBubbleText", () => {
  beforeEach(() => {
    mocks.os = "android";
  });

  it("applies simple break strategy, visible overflow, and trailing width buffer on Android", () => {
    const { container } = render(
      <ThreadBubbleText style={{ fontSize: 16, lineHeight: 22 }}>
        mas do polnoci na odpoved
      </ThreadBubbleText>,
    );

    const outer = container.firstElementChild as HTMLElement;
    expect(outer.dataset.breakStrategy).toBe("simple");
    expect(outer.dataset.style).toContain('"overflow":"visible"');
    expect(screen.getByText("mas do polnoci na odpoved")).toBeTruthy();
    expect(outer.querySelector("span")?.textContent).toBe(" ");
  });

  it("renders plain text without the Android buffer on iOS", () => {
    mocks.os = "ios";
    const { container } = render(
      <ThreadBubbleText style={{ fontSize: 16, lineHeight: 22 }}>
        mas do polnoci na odpoved
      </ThreadBubbleText>,
    );

    const outer = container.firstElementChild as HTMLElement;
    expect(outer.querySelector("span")).toBeNull();
    expect(outer.dataset.style).not.toContain('"overflow":"visible"');
  });
});
