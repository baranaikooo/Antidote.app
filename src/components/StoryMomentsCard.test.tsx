import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StoryMomentsCard } from "./StoryMomentsCard";

vi.mock("@/hooks/use-haptics", () => ({ useHaptic: () => () => {} }));

afterEach(() => {
  cleanup();
});

describe("StoryMomentsCard", () => {
  const videos = [
    "https://example.com/moment-1.mp4",
    "https://example.com/moment-2.mp4",
    "https://example.com/moment-3.mp4",
  ];

  it("renders 4:5 rounded-3xl story card with muted looping video, progress segments, and overlay", () => {
    const { container } = render(
      <StoryMomentsCard videos={videos} name="Ema" age={27} prompt="Ranná káva na balkóne." />,
    );

    const card = container.querySelector(".story-moments-card") as HTMLElement;
    expect(card).toHaveClass("aspect-[4/5]", "rounded-3xl");
    expect(screen.getByText("Ema, 27")).toBeVisible();
    expect(screen.getByText("Ranná káva na balkóne.")).toBeVisible();

    const video = screen.getByLabelText("Profilové video 1") as HTMLVideoElement;
    expect(video).toHaveAttribute("src", videos[0]);
    expect(video).toHaveAttribute("autoplay");
    expect(video).toHaveAttribute("loop");
    expect(video).toHaveAttribute("playsinline");
    expect(video.muted).toBe(true);

    const muteButton = screen.getByRole("button", { name: "Zapnúť zvuk" });
    expect(muteButton).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(muteButton);
    expect(video.muted).toBe(false);
    expect(screen.getByRole("button", { name: "Vypnúť zvuk" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("switches moments via side arrows and left/right third tap zones", () => {
    const { container } = render(<StoryMomentsCard videos={videos} name="Ema" age={27} />);

    const card = container.querySelector(".story-moments-card") as HTMLElement;
    vi.spyOn(card, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      right: 300,
      bottom: 375,
      width: 300,
      height: 375,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    fireEvent.click(screen.getByRole("button", { name: "Nasledujúci moment" }));
    expect(screen.getByLabelText("Profilové video 2")).toHaveAttribute("src", videos[1]);

    // Tap right third -> moment 3
    fireEvent.pointerDown(card, { clientX: 250, clientY: 180 });
    fireEvent.pointerUp(card, { clientX: 250, clientY: 180 });
    expect(screen.getByLabelText("Profilové video 3")).toHaveAttribute("src", videos[2]);

    // Tap left third -> moment 2
    fireEvent.pointerDown(card, { clientX: 40, clientY: 180 });
    fireEvent.pointerUp(card, { clientX: 40, clientY: 180 });
    expect(screen.getByLabelText("Profilové video 2")).toHaveAttribute("src", videos[1]);

    fireEvent.click(screen.getByRole("button", { name: "Predošlý moment" }));
    expect(screen.getByLabelText("Profilové video 1")).toHaveAttribute("src", videos[0]);
  });

  it("supports horizontal swipe gestures to switch moments", () => {
    const { container } = render(<StoryMomentsCard videos={videos} name="Ema" age={27} />);
    const card = container.querySelector(".story-moments-card") as HTMLElement;

    // Swipe left -> next moment
    fireEvent.pointerDown(card, { clientX: 220, clientY: 200 });
    fireEvent.pointerMove(card, { clientX: 150, clientY: 202 });
    fireEvent.pointerUp(card, { clientX: 150, clientY: 202 });
    expect(screen.getByLabelText("Profilové video 2")).toHaveAttribute("src", videos[1]);

    // Swipe right -> previous moment
    fireEvent.pointerDown(card, { clientX: 100, clientY: 200 });
    fireEvent.pointerMove(card, { clientX: 180, clientY: 202 });
    fireEvent.pointerUp(card, { clientX: 180, clientY: 202 });
    expect(screen.getByLabelText("Profilové video 1")).toHaveAttribute("src", videos[0]);
  });
});
