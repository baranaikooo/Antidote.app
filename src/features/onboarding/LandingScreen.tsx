import { useEffect, useRef, useState } from "react";
import { Check, Compass, Heart, Mic } from "lucide-react";

import { AntidoteLogo } from "@/components/AntidoteLogo";
import { GoogleSignInButton, type GoogleProfile } from "@/components/GoogleSignInButton";
import { ThemeToggleButton } from "@/components/ThemeToggleButton";
import { useHaptic } from "@/hooks/use-haptics";

const sampleQuestion = "Čo by si radšej stratil/a na jeden rok?";

export function Landing({
  onGoogle,
  isDark = false,
  onToggleTheme,
}: {
  onGoogle: (profile: GoogleProfile) => void;
  isDark?: boolean;
  onToggleTheme?: () => void;
}) {
  const haptic = useHaptic();
  const [choice, setChoice] = useState<"travel" | "love" | null>(null);
  const [showReturningLogin, setShowReturningLogin] = useState(false);
  const signIn = useRef<HTMLDivElement>(null);
  const showSignIn = Boolean(choice || showReturningLogin);

  useEffect(() => {
    if (!showSignIn) return;
    const element = signIn.current;
    element?.scrollIntoView?.({ block: "nearest" });
    if (showReturningLogin) {
      (element?.querySelector("button") ?? element)?.focus({ preventScroll: true });
    }
  }, [showSignIn, showReturningLogin]);

  const options = [
    { value: "travel", label: "Možnosť cestovať", icon: Compass },
    { value: "love", label: "Možnosť zamilovať sa", icon: Heart },
  ] as const;

  const choose = (nextChoice: "travel" | "love") => {
    haptic("medium");
    setChoice(nextChoice);
    setShowReturningLogin(false);
  };

  const questionOptions = (
    <div className="landing-options" role="group" aria-label="Vyber si odpoveď">
      {options.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          onClick={() => choose(value)}
          aria-pressed={choice === value}
          data-option={value}
          className="landing-option"
        >
          <span className="landing-option-icon" aria-hidden="true">
            <Icon size={21} />
          </span>
          <span>{label}</span>
          <span className="landing-option-state" aria-hidden="true">
            {choice === value && <Check size={19} />}
          </span>
        </button>
      ))}
    </div>
  );
  const returningLoginButton = (
    <button
      type="button"
      className="landing-returning-toggle"
      onClick={() => {
        haptic("tap");
        setShowReturningLogin(true);
      }}
    >
      Už mám účet · Prihlásiť sa
    </button>
  );

  return (
    <main className="welcome-screen">
      <header className="welcome-brand">
        <div className="welcome-brand-center">
          <div aria-hidden="true">
            <AntidoteLogo markClassName="welcome-logo" showWordmark={false} />
          </div>
          <span>Antidote</span>
        </div>
        {onToggleTheme && (
          <ThemeToggleButton
            isDark={isDark}
            onToggle={onToggleTheme}
            className="welcome-theme-toggle"
          />
        )}
      </header>
      <div className="welcome-card-wrap">
        <div className="welcome-intro">
          <span className="welcome-kicker">
            <Mic className="size-3.5 text-accent" aria-hidden="true" />
            Otázka na rozbeh
          </span>
          <h1>{sampleQuestion}</h1>
        </div>
      </div>
      <div className="welcome-actions">
        {questionOptions}
        <div role="status" className="sr-only">
          {choice && "Odpoveď vybraná. Môžeš pokračovať cez Google."}
        </div>
        {showSignIn ? (
          <div className="welcome-sign-in" ref={signIn} tabIndex={-1}>
            <GoogleSignInButton onSuccess={onGoogle} />
          </div>
        ) : (
          returningLoginButton
        )}
      </div>
    </main>
  );
}
