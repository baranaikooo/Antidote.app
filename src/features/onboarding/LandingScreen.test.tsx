import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Landing } from "./LandingScreen";

vi.mock("@/components/GoogleSignInButton", () => ({
  GoogleSignInButton: () => <button type="button">Pokračovať cez Google</button>,
}));

describe("Landing", () => {
  it("reveals Google sign-in after selecting an answer", () => {
    render(<Landing onGoogle={vi.fn()} />);

    expect(
      screen.getByRole("heading", { name: "Čo by si radšej stratil/a na jeden rok?" }),
    ).toBeVisible();
    expect(
      screen.queryByText("Zoznamka, kde sa najprv počujete hlasom a až potom odhalíte tvár."),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pokračovať cez Google" })).not.toBeInTheDocument();
    const signInCopy = "Podľa odpovedí ti odporučíme ľudí.";
    expect(screen.queryByText(signInCopy)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Možnosť cestovať" }));
    expect(screen.getByText(signInCopy)).toBeVisible();

    expect(screen.getByText("Antidote")).toBeVisible();
    expect(screen.getByRole("button", { name: "Možnosť cestovať" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Pokračovať cez Google" })).toBeVisible();
  });

  it("omits the question label and separate returning-user button", () => {
    render(<Landing onGoogle={vi.fn()} />);
    expect(screen.queryByText("Otázka na rozbeh")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Už mám účet/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Možnosť cestovať" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("exposes a quick theme switcher on the welcome header", () => {
    const onToggleTheme = vi.fn();
    render(<Landing onGoogle={vi.fn()} isDark={false} onToggleTheme={onToggleTheme} />);
    fireEvent.click(screen.getByRole("button", { name: "Prepnúť na tmavý režim" }));
    expect(onToggleTheme).toHaveBeenCalledOnce();
  });

  it("links to public privacy policy and terms", () => {
    render(<Landing onGoogle={vi.fn()} />);
    expect(screen.getByRole("link", { name: "Ochrana súkromia" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    expect(screen.getByRole("link", { name: "Podmienky" })).toHaveAttribute("href", "/terms");
  });
});
