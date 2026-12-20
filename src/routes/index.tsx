import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AntidoteLogo } from "@/components/AntidoteLogo";
import { OfflineBanner } from "@/components/OfflineBanner";
import { ThemeToggleButton } from "@/components/ThemeToggleButton";
import { Toaster } from "@/components/ui/sonner";
import { Landing } from "@/features/onboarding/LandingScreen";
import { useTheme } from "@/hooks/use-theme";
import { getCurrentUser, onAuthStateChange, supabase } from "@/lib/supabase";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Antidote" },
      {
        name: "description",
        content:
          "Slovenská zoznamovacia aplikácia bez swipovania. Prihlásenie cez Google, párovanie podľa hodnôt a spoločná otázka na začiatku rozhovoru.",
      },
      { property: "og:title", content: "Antidote — Nájdi svoju kognitívnu rezonanciu" },
      { property: "og:description", content: "Žiadne swipovanie. Iba psychológia." },
    ],
  }),
  component: AntidoteWebApp,
});

function AntidoteWebApp() {
  const [theme, setTheme] = useTheme();
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    void getCurrentUser()
      .then((user) => {
        if (active) setSignedInEmail(user?.email ?? null);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setChecking(false);
      });

    const {
      data: { subscription },
    } = onAuthStateChange((_event, session) => {
      if (!active) return;
      setSignedInEmail(session?.user?.email ?? null);
      setChecking(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const isDark =
    theme === "dark" ||
    (theme === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

  const toggleTheme = () => {
    setTheme(isDark ? "light" : "dark");
  };

  return (
    <div className="app-shell relative min-h-[100dvh] w-full overflow-x-hidden bg-background">
      <OfflineBanner />
      <Toaster />
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-2xl flex-col px-5">
        {checking ? (
          <div
            className="flex min-h-[80vh] flex-col items-center justify-center text-center"
            role="status"
            aria-label="Načítavam Antidote"
          >
            <AntidoteLogo markClassName="h-9" />
            <p className="mt-3 text-sm font-medium text-muted-foreground">Načítavam Antidote…</p>
          </div>
        ) : signedInEmail ? (
          <main className="welcome-screen">
            <header className="welcome-brand">
              <div className="welcome-brand-center">
                <AntidoteLogo markClassName="welcome-logo" showWordmark={false} />
                <span>Antidote</span>
              </div>
              <ThemeToggleButton
                isDark={isDark}
                onToggle={toggleTheme}
                className="welcome-theme-toggle"
              />
            </header>
            <div className="welcome-intro">
              <h1>Antidote pokračuje v mobilnej aplikácii</h1>
              <p className="welcome-tagline">
                Prihlásený účet: {signedInEmail}. Spojenia, hlasové odpovede a videomomenty sú
                dostupné priamo v appke pre Android a iOS.
              </p>
            </div>
            <div className="welcome-actions flex flex-col gap-3">
              <a
                href="antidote://"
                className="inline-flex min-h-12 items-center justify-center rounded-full bg-accent px-6 py-3 text-sm font-semibold text-accent-foreground transition-opacity hover:opacity-90"
              >
                Otvoriť aplikáciu Antidote
              </a>
              <button
                type="button"
                onClick={() => void supabase.auth.signOut()}
                className="inline-flex min-h-12 items-center justify-center rounded-full bg-card px-6 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted cursor-pointer"
              >
                Odhlásiť sa
              </button>
            </div>
            <footer className="welcome-legal">
              <a href="/privacy">Ochrana súkromia</a>
              <span aria-hidden="true">·</span>
              <a href="/terms">Podmienky</a>
            </footer>
          </main>
        ) : (
          <Landing
            isDark={isDark}
            onToggleTheme={toggleTheme}
            onGoogle={() => {
              void getCurrentUser().then((user) => setSignedInEmail(user?.email ?? null));
            }}
          />
        )}
      </div>
    </div>
  );
}
