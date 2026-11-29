import { useEffect, useId, useRef, useState } from "react";
import { MatchCardIdentity } from "@/components/MatchCardIdentity";
import { ProfileCardDetails } from "@/components/ProfileCardDetails";
import { ProfileVideoGrid } from "@/components/ProfileVisibilityPreview";
import { SnippetRows } from "@/components/SnippetRows";
import {
  featuredProfileAnswer,
  MAX_PROFILE_INTERESTS,
  orderProfileVideoSlots,
  PROFILE_INTERESTS,
  PROFILE_PROMPTS,
  readProfileCustomization,
  REFLECTION_MAX_LENGTH,
  type ProfileCustomization,
  type ProfilePrompt,
} from "@/lib/profile-customization";
import type { UserProfile } from "@/lib/resonance";

export type ProfileEditorSection = "questions" | "interests" | "moments";

export function ProfileEditor({
  user,
  snippets,
  initialMode,
  initialSection,
  initialCustomization,
  saving,
  onSave,
  onRecord,
  onUpload,
  onRemove,
}: {
  user: UserProfile;
  snippets: string[];
  initialMode: "edit" | "preview";
  initialSection?: ProfileEditorSection;
  initialCustomization: ProfileCustomization;
  saving: boolean;
  onSave: (customization: ProfileCustomization) => Promise<void>;
  onRecord: (slot: number) => void;
  onUpload: (slot: number) => void;
  onRemove: (slot: number) => void;
}) {
  const group = useId();
  const [mode, setMode] = useState(initialMode);
  const [consented, setConsented] = useState(false);
  const [draft, setDraft] = useState(initialCustomization);
  const pendingSection = useRef(initialSection);
  const [message, setMessage] = useState<"saved" | "failed">();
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
    setMessage(undefined);
    setDraft((current) => ({
      ...current,
      answers: { ...current.answers, [id]: value },
      featuredPrompt:
        current.featuredPrompt === id && !value.trim() ? null : current.featuredPrompt,
    }));
  }

  function moveVideo(slot: number, direction: -1 | 1) {
    const nextSlot = filledSlots[filledSlots.indexOf(slot) + direction];
    if (nextSlot === undefined) return;
    setMessage(undefined);
    setDraft((current) => ({
      ...current,
      videoOrder: current.videoOrder.map((index) =>
        index === slot ? nextSlot : index === nextSlot ? slot : index,
      ),
    }));
  }

  async function save() {
    if (saving) return;
    setMessage(undefined);
    const clean = readProfileCustomization(
      draft.answers,
      draft.featuredPrompt,
      draft.interests,
      draft.videoOrder,
    );
    try {
      await onSave(clean);
      setDraft(clean);
      setMessage("saved");
    } catch {
      setMessage("failed");
    }
  }

  return (
    <div className="profile-editor px-4 pb-4">
      <div className="personal-segments" role="group" aria-label="Zobrazenie profilu">
        <button
          type="button"
          className="personal-segment"
          aria-pressed={mode === "edit"}
          onClick={() => setMode("edit")}
        >
          Upraviť
        </button>
        <button
          type="button"
          className="personal-segment"
          aria-pressed={mode === "preview"}
          onClick={() => setMode("preview")}
        >
          Náhľad
        </button>
      </div>
      {mode === "edit" ? (
        <form
          className="grid gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <fieldset className="grid gap-3" disabled={saving}>
            <legend id={`${group}-questions`} className="personal-heading mb-2" tabIndex={-1}>
              Profilové otázky
            </legend>
            <p className="text-sm text-muted-foreground">
              Odpovede sú voliteľné. Ostatní na karte v Spojeniach uvidia iba odpoveď, ktorú
              vyberieš.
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
                  rows={2}
                  maxLength={REFLECTION_MAX_LENGTH}
                  className="min-w-0 rounded-xl bg-background px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-accent"
                />
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name={`${group}-featured`}
                    className="size-4 accent-accent"
                    aria-label={`Ukázať v Spojeniach: ${question}`}
                    checked={draft.featuredPrompt === id}
                    disabled={!draft.answers[id]?.trim()}
                    onChange={() => {
                      setMessage(undefined);
                      setDraft((current) => ({ ...current, featuredPrompt: id }));
                    }}
                  />
                  Ukázať v Spojeniach
                </label>
              </div>
            ))}
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="radio"
                name={`${group}-featured`}
                className="size-4 accent-accent"
                checked={draft.featuredPrompt === null}
                onChange={() => {
                  setMessage(undefined);
                  setDraft((current) => ({ ...current, featuredPrompt: null }));
                }}
              />
              Nezobrazovať žiadnu odpoveď
            </label>
          </fieldset>
          <fieldset className="grid gap-2" disabled={saving}>
            <legend id={`${group}-interests`} className="personal-heading mb-2" tabIndex={-1}>
              Záujmy
            </legend>
            <p className="text-sm text-muted-foreground">
              Na karte v Spojeniach môžeš ukázať najviac {MAX_PROFILE_INTERESTS} záujmov.
            </p>
            <div className="flex flex-wrap gap-2">
              {PROFILE_INTERESTS.map((interest) => {
                const selected = draft.interests.includes(interest);
                return (
                  <button
                    key={interest}
                    type="button"
                    className="profile-interest"
                    aria-pressed={selected}
                    disabled={!selected && draft.interests.length === MAX_PROFILE_INTERESTS}
                    onClick={() => {
                      setMessage(undefined);
                      setDraft((current) => ({
                        ...current,
                        interests: selected
                          ? current.interests.filter((item) => item !== interest)
                          : [...current.interests, interest],
                      }));
                    }}
                  >
                    {interest}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <section className="grid gap-2" aria-labelledby={`${group}-moments`}>
            <h3 className="personal-heading" id={`${group}-moments`} tabIndex={-1}>
              Videomomenty
            </h3>
            <p className="text-sm text-muted-foreground">
              Videá sa sprístupnia po vzájomnom súhlase. Poradie zmeníš šípkami.
            </p>
            <fieldset disabled={saving}>
              <SnippetRows
                snippets={snippets}
                slotIndices={orderedSlots}
                onRecord={onRecord}
                onUpload={onUpload}
                onRemove={onRemove}
                onMove={moveVideo}
              />
            </fieldset>
          </section>
          <button className="match-card-action" type="submit" disabled={saving}>
            {saving ? "Ukladám…" : "Uložiť profil"}
          </button>
        </form>
      ) : (
        <div className="grid gap-3">
          <div className="personal-segments" role="group" aria-label="Viditeľnosť profilu">
            <button
              type="button"
              className="personal-segment"
              aria-pressed={!consented}
              onClick={() => setConsented(false)}
            >
              V Spojeniach
            </button>
            <button
              type="button"
              className="personal-segment"
              aria-pressed={consented}
              onClick={() => setConsented(true)}
            >
              Po súhlase
            </button>
          </div>
          {consented ? (
            <ProfileVideoGrid videos={filledSlots.map((slot) => snippets[slot]!)} />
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
                interests={draft.interests}
              />
            </article>
          )}
        </div>
      )}
      {message && (
        <p
          role={message === "failed" ? "alert" : "status"}
          className={message === "failed" ? "text-destructive" : "text-muted-foreground"}
        >
          {message === "failed"
            ? "Profil sa nepodarilo uložiť. Skús to znova."
            : "Profil je uložený."}
        </p>
      )}
    </div>
  );
}
