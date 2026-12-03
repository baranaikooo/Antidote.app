import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import type { LegalSection } from "./legal-content";

export function LegalPage({
  title,
  onBack,
  body,
  backLabel = "Nastavenia",
  footer,
}: {
  title: string;
  onBack: () => void;
  body: LegalSection[];
  backLabel?: string;
  footer?: ReactNode;
}) {
  return (
    <div className="personal-screen">
      <header className="personal-header">
        <button onClick={onBack} className="personal-action mb-2 inline-flex items-center gap-2">
          <ArrowLeft className="size-4" aria-hidden="true" /> {backLabel}
        </button>
        <h1 className="personal-title">{title}</h1>
        <p className="personal-intro">Posledná aktualizácia: 3. december 2026</p>
      </header>

      <div>
        {body.map((s, i) => (
          <section key={i} className="personal-section">
            <h2 className="personal-heading mb-3">{s.h}</h2>
            <div className="space-y-3">
              {s.p.map((line, j) => (
                <p key={j} className="leading-relaxed text-muted-foreground">
                  {line.split(/([a-zA-Z0-9._%+-]+@antidote\.app)/g).map((part, idx) =>
                    part.endsWith("@antidote.app") ? (
                      <a
                        key={idx}
                        href={`mailto:${part}`}
                        className="font-medium text-accent-ink underline underline-offset-4 hover:opacity-80"
                      >
                        {part}
                      </a>
                    ) : (
                      part
                    ),
                  )}
                </p>
              ))}
            </div>
          </section>
        ))}
      </div>

      {footer ?? (
        <p className="mt-6 text-center text-xs text-muted-foreground">
          Toto je informatívne zhrnutie pravidiel. V prípade nejasností nás kontaktuj cez sekciu{" "}
          <span className="text-foreground">Kontakt</span>.
        </p>
      )}
    </div>
  );
}
