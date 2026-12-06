import { Pencil } from "lucide-react";
import { StoryMomentsCard } from "@/components/StoryMomentsCard";
import { DisclosureSummary } from "@/components/ui/disclosure-summary";
import type { ProfileEditorSection } from "@/components/ProfileEditor";
import { useHaptic } from "@/hooks/use-haptics";
import {
  orderProfileVideoSlots,
  PROFILE_PROMPTS,
  readProfileCustomization,
  type ProfileCustomization,
} from "@/lib/profile-customization";

export function ProfileOverview({
  customization,
  snippets,
  name,
  age,
  onEdit,
  onRecord,
  onUpload,
  onRemove,
  onCustomizationChange,
  busy = false,
}: {
  customization: ProfileCustomization;
  snippets: string[];
  name?: string | null;
  age?: number | null;
  onEdit: (section: ProfileEditorSection) => void;
  onRecord?: (slot: number) => void;
  onUpload?: (slot: number) => void;
  onRemove?: (slot: number) => void;
  onCustomizationChange?: (customization: ProfileCustomization) => void;
  busy?: boolean;
}) {
  const haptic = useHaptic();
  const { answers, featuredPrompt, videoOrder } = customization;
  const answered = PROFILE_PROMPTS.filter(({ id }) => answers[id]?.trim());
  const lead = answered.find(({ id }) => id === featuredPrompt) ?? answered[0];
  const otherAnswers = answered.filter(({ id }) => id !== lead?.id);
  const { filled, all } = orderProfileVideoSlots(videoOrder, snippets);

  function moveVideo(slot: number, direction: -1 | 1) {
    if (!onCustomizationChange) return;
    const nextSlot = filled[filled.indexOf(slot) + direction];
    if (nextSlot === undefined) return;
    haptic("tap");
    const nextOrder = videoOrder.map((index) =>
      index === slot ? nextSlot : index === nextSlot ? slot : index,
    );
    onCustomizationChange(readProfileCustomization(answers, featuredPrompt, nextOrder));
  }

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
        <StoryMomentsCard
          slots={all.map((slot) => ({ slot, url: snippets[slot] || "" }))}
          name={name}
          age={age}
          busy={busy}
          onRecord={onRecord}
          onUpload={onUpload}
          onRemove={onRemove}
          onMove={onCustomizationChange ? moveVideo : undefined}
          videoLabelPrefix="Tvoj videomoment"
        />
        <p className="text-sm text-muted-foreground">
          {filled.length} zo 4 videomomentov · Po vzájomnom súhlase
        </p>
      </section>
    </>
  );
}
