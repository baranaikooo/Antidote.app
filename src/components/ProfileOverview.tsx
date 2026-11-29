import { Film, Pencil, Plus } from "lucide-react";
import { DisclosureSummary } from "@/components/ui/disclosure-summary";
import type { ProfileEditorSection } from "@/components/ProfileEditor";
import {
  orderProfileVideoSlots,
  PROFILE_PROMPTS,
  type ProfileCustomization,
} from "@/lib/profile-customization";

export function ProfileOverview({
  customization,
  snippets,
  onEdit,
}: {
  customization: ProfileCustomization;
  snippets: string[];
  onEdit: (section: ProfileEditorSection) => void;
}) {
  const { answers, featuredPrompt, interests, videoOrder } = customization;
  const answered = PROFILE_PROMPTS.filter(({ id }) => answers[id]?.trim());
  const lead = answered.find(({ id }) => id === featuredPrompt) ?? answered[0];
  const otherAnswers = answered.filter(({ id }) => id !== lead?.id);
  const { filled, all } = orderProfileVideoSlots(videoOrder, snippets);

  return (
    <>
      <section
        className="profile-panel profile-questions"
        aria-labelledby="profile-questions-heading"
      >
        <div className="profile-panel-heading">
          <h3 id="profile-questions-heading">Profilové otázky</h3>
          <button
            type="button"
            className="profile-section-action"
            aria-label="Upraviť profilové otázky"
            onClick={() => onEdit("questions")}
          >
            <Pencil size={16} aria-hidden="true" /> Upraviť
          </button>
        </div>
        {lead ? (
          <>
            <div className="profile-featured-answer">
              <p className="text-sm font-medium text-muted-foreground">{lead.question}</p>
              <blockquote>{answers[lead.id]}</blockquote>
              <p className="profile-answer-visibility" data-public={lead.id === featuredPrompt}>
                {lead.id === featuredPrompt ? "V Spojeniach" : "Len pre teba"}
              </p>
            </div>
            {otherAnswers.length > 0 && (
              <details className="profile-more-answers">
                <DisclosureSummary>Ďalšie odpovede ({otherAnswers.length})</DisclosureSummary>
                <ul className="mt-2 grid gap-3">
                  {otherAnswers.map(({ id, question }) => (
                    <li key={id}>
                      <p className="text-sm text-muted-foreground">{question}</p>
                      <p className="mt-1 [overflow-wrap:anywhere]">{answers[id]}</p>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Zatiaľ nemáš vyplnené profilové otázky.</p>
        )}
      </section>

      <section
        className="profile-panel profile-interests"
        aria-labelledby="profile-interests-heading"
      >
        <div className="profile-panel-heading">
          <h3 id="profile-interests-heading">Záujmy</h3>
          <button
            type="button"
            className="profile-section-action"
            aria-label="Upraviť záujmy"
            onClick={() => onEdit("interests")}
          >
            <Pencil size={16} aria-hidden="true" /> Upraviť
          </button>
        </div>
        {interests.length ? (
          <ul className="flex flex-wrap gap-2" aria-label="Tvoje záujmy">
            {interests.map((interest) => (
              <li
                key={interest}
                className="rounded-full border border-foreground/15 bg-butter/25 px-3 py-1 text-sm font-medium text-foreground"
              >
                {interest}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Zatiaľ nemáš pridané záujmy.</p>
        )}
      </section>

      <section
        className="profile-panel profile-moments-overview"
        aria-labelledby="profile-moments-heading"
      >
        <div className="profile-panel-heading">
          <h3 id="profile-moments-heading">Videomomenty</h3>
          <button
            type="button"
            className="profile-section-action"
            aria-label="Upraviť videomomenty"
            onClick={() => onEdit("moments")}
          >
            <Pencil size={16} aria-hidden="true" /> Upraviť
          </button>
        </div>
        <ol className="profile-moment-slots" aria-label="Poradie videomomentov">
          {all.map((slot, position) => (
            <li key={slot} data-filled={Boolean(snippets[slot])}>
              {snippets[slot] ? (
                <>
                  <Film size={18} aria-hidden="true" />
                  <span className="text-sm tabular-nums" aria-hidden="true">
                    {position + 1}
                  </span>
                  <span className="sr-only">{`Video ${slot + 1}, poradie ${position + 1}`}</span>
                </>
              ) : (
                <>
                  <Plus size={18} aria-hidden="true" />
                  <span className="sr-only">Voľné miesto</span>
                </>
              )}
            </li>
          ))}
        </ol>
        <p className="text-sm text-muted-foreground">
          {filled.length} zo 4 videomomentov · Po vzájomnom súhlase
        </p>
      </section>
    </>
  );
}
