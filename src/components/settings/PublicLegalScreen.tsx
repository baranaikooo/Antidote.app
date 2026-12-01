import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useTheme } from "@/hooks/use-theme";
import { LegalPage } from "./LegalAndSettings";
import type { LegalSection } from "./legal-content";

export function PublicLegalScreen({
  title,
  body,
  siblingTo,
  siblingLabel,
}: {
  title: string;
  body: LegalSection[];
  siblingTo: "/privacy" | "/terms";
  siblingLabel: string;
}) {
  useTheme();
  const navigate = useNavigate();
  const scrollRef = useRef<HTMLElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: "auto" });
  }, [title]);

  return (
    <div className="app-shell app-main relative h-[100dvh] w-full overflow-hidden">
      <main
        ref={scrollRef}
        className="app-main-viewport mx-auto h-full max-w-2xl overflow-y-auto overscroll-contain px-5 pt-safe md:!pt-10"
      >
        <LegalPage
          title={title}
          body={body}
          backLabel="Späť na úvod"
          onBack={() => void navigate({ to: "/" })}
          footer={
            <div className="mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-border/60 pt-5 text-xs text-muted-foreground">
              <Link
                to={siblingTo}
                className="font-medium text-foreground underline underline-offset-4 hover:opacity-80"
              >
                {siblingLabel}
              </Link>
              <a
                href="mailto:hello@antidote.app"
                className="font-medium text-accent-ink underline underline-offset-4 hover:opacity-80"
              >
                hello@antidote.app
              </a>
            </div>
          }
        />
      </main>
    </div>
  );
}
