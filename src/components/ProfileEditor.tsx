import { useEffect, useId, useRef, useState } from "react";
import { MatchCardIdentity } from "@/components/MatchCardIdentity";
import { ProfileCardDetails } from "@/components/ProfileCardDetails";
import { ProfileVideoGrid } from "@/components/ProfileVisibilityPreview";
import { StoryMomentsCard } from "@/components/StoryMomentsCard";
import { useHaptic } from "@/hooks/use-haptics";
import { computeMatchCompatibility } from "@/lib/match-compatibility";
import {
  featuredProfileAnswer,
  orderProfileVideoSlots,
  PROFILE_PROMPTS,
  readProfileCustomization,
  REFLECTION_MAX_LENGTH,
  type ProfileCustomization,
  type ProfilePrompt,
} from "@/lib/profile-customization";
import type { UserProfile } from "@/lib/resonance";

export type ProfileEditorSection = "questions" | "moments";

export function ProfileEditor({
  user,
  snippets,
  initialMode,
  initialSection,
  initialCustomization,
  onChange,
  onBlur,
  onRecord,
  onUpload,
  onRemove,
  busy = false,
}: {
  user: UserProfile;
  snippets: string[];
  initialMode: "edit" | "preview";
  initialSection?: ProfileEditorSection;
  initialCustomization: ProfileCustomization;
  onChange: (customization: ProfileCustomization) => void;
  onBlur: () => void;
  onRecord: (slot: number) => void;
  onUpload: (slot: number) => void;
  onRemove: (slot: number) => void;
  busy?: boolean;
}) {
  const group = useId();
  const haptic = useHaptic();
  const [mode, setMode] = useState(initialMode);
  const [consented, setConsented] = useState(false);
  const [draft, setDraft] = useState(initialCustomization);
  const pendingSection = useRef(initialSection);
  const { filled: filledSlots, all: orderedSlots } = orderProfileVideoSlots(
    draft.videoOrder,
    snippets,
  );

  useEffect(() => {
    if (mode !== "edit" || !pendingSection.current) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(`${group}-${pendingSection.current}`);
      if (!target) return;
      pendingSection.current = undefined;
      target.focus({ preventScroll: true });
      target.scrollIntoView?.({ block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [group, mode]);

  function editAnswer(id: ProfilePrompt, value: string) {
    const text = value.trim();
    const changed = text !== (draft.answers[id]?.trim() ?? "");
    let featuredPrompt = draft.featuredPrompt;
    if (changed) {
      if (text) featuredPrompt = id;
      else if (featuredPrompt === id) featuredPrompt = null;
    }
    const answers = { ...draft.answers, [id]: value };
    setDraft({ ...draft, answers, featuredPrompt });
    if (changed) onChange(readProfileCustomization(answers, featuredPrompt, draft.videoOrder));
  }

  function moveVideo(slot: number, direction: -1 | 1) {
    const nextSlot = filledSlots[filledSlots.indexOf(slot) + direction];
    if (nextSlot === undefined) return;
    haptic("tap");
    const videoOrder = draft.videoOrder.map((index) =>
      index === slot ? nextSlot : index === nextSlot ? slot : index,
    );
    setDraft({ ...draft, videoOrder });
    onChange(readProfileCustomization(draft.answers, draft.featuredPrompt, videoOrder));
  }

  return (
    <div className="profile-editor px-4 pb-4">
      <div className="personal-segments" role="group" aria-label="Zobrazenie profilu">
        <button
          type="button"
          className="personal-segment"
          aria-pressed={mode === "edit"}
          onClick={() => {
            haptic("tap");
            setMode("edit");
          }}
        >
          Upraviť
        </button>
        <button
          type="button"
          className="personal-segment"
          aria-pressed={mode === "preview"}
          onClick={() => {
            haptic("tap");
            setMode("preview");
          }}
        >
          Náhľad
        </button>
      </div>
      {mode === "edit" ? (
        <div className="grid gap-5">
          <fieldset className="grid gap-3">
            <legend id={`${group}-questions`} className="personal-heading mb-2" tabIndex={-1}>
              Profilové otázky
            </legend>
            <p className="text-sm text-muted-foreground">
              Odpovede sa ukladajú automaticky. Keď upravíš neprázdnu odpoveď, zobrazí sa na tvojej
              karte v Spojeniach.
            </p>
            {PROFILE_PROMPTS.map(({ id, question }) => (
              <div className="profile-editor-answer" key={id}>
                <label className="font-medium" htmlFor={`${group}-${id}`}>
                  {question}
                </label>
                <textarea
                  id={`${group}-${id}`}
                  value={draft.answers[id] ?? ""}
                  onChange={(event) => editAnswer(id, event.target.value)}
                  onBlur={onBlur}
                  rows={2}
                  maxLength={REFLECTION_MAX_LENGTH}
                  className="min-w-0 rounded-xl bg-background px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-accent"
                />
              </div>
            ))}
          </fieldset>
          <section className="grid gap-2" aria-labelledby={`${group}-moments`}>
            <h3 className="personal-heading" id={`${group}-moments`} tabIndex={-1}>
              Videomomenty
            </h3>
            <p className="text-sm text-muted-foreground">
              Videá sa sprístupnia po vzájomnom súhlase. Potiahnutím prepínaš sloty.
            </p>
            <StoryMomentsCard
              slots={orderedSlots.map((slot) => ({ slot, url: snippets[slot] || "" }))}
              name={user.name}
              age={user.age}
              prompt={featuredProfileAnswer(draft)}
              busy={busy}
              onRecord={onRecord}
              onUpload={onUpload}
              onRemove={onRemove}
              onMove={moveVideo}
              videoLabelPrefix="Tvoj videomoment"
            />
          </section>
        </div>
      ) : (
        <div className="grid gap-3">
          <div className="personal-segments" role="group" aria-label="Viditeľnosť profilu">
            <button
              type="button"
              className="personal-segment"
              aria-pressed={!consented}
              onClick={() => {
                haptic("tap");
                setConsented(false);
              }}
            >
              V Spojeniach
            </button>
            <button
              type="button"
              className="personal-segment"
              aria-pressed={consented}
              onClick={() => {
                haptic("tap");
                setConsented(true);
              }}
            >
              Po súhlase
            </button>
          </div>
          {consented ? (
            <ProfileVideoGrid
              videos={filledSlots.map((slot) => snippets[slot]!)}
              name={user.name}
              age={user.age}
              prompt={featuredProfileAnswer(draft)}
            />
          ) : (
            <article className="match-card" aria-label="Náhľad karty v Spojeniach">
              <MatchCardIdentity
                name={user.name}
                age={user.age}
                city={user.city}
                orbSeed={user.id || user.name}
              />
              <ProfileCardDetails
                answer={featuredProfileAnswer(draft)}
                prompt={draft.featuredPrompt}
                compatibility={computeMatchCompatibility({
                  viewerPriorities: user.priorityDistribution,
                  viewerTopPriority: user.topPriority,
                  candidatePriorities: user.priorityDistribution,
                  candidateTopPriority: user.topPriority,
                  viewerSong: user.favoriteSong,
                  candidateSong: user.favoriteSong,
                })}
                favoriteSong={user.favoriteSong}
                voiceIntroUrl={user.voiceIntroUrl}
                voiceIntroDuration={user.voiceIntroDuration}
              />
            </article>
          )}
        </div>
      )}
    </div>
  );
}
