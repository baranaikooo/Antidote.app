import { useState } from "react";
import { profilePromptQuestion, readProfileInterests } from "@/lib/profile-customization";

export function ProfileCardDetails({
  answer,
  prompt,
  interests,
}: {
  answer?: string | null;
  prompt?: string | null;
  interests?: readonly string[];
}) {
  const [expanded, setExpanded] = useState(false);
  const reflection = answer?.trim();
  const excerpt = reflection && Array.from(reflection).slice(0, 112).join("");
  const canExpand = Boolean(reflection && excerpt !== reflection);
  const question = profilePromptQuestion(prompt);
  const tags = readProfileInterests(interests);

  return (
    <>
      {reflection && (
        <div className="match-card-reflection">
          {question && (
            <p className="mb-1.5 text-sm font-medium text-muted-foreground">{question}</p>
          )}
          <blockquote className="[overflow-wrap:anywhere]">
            „{expanded || !canExpand ? reflection : `${excerpt}…`}“
          </blockquote>
          {canExpand && (
            <button
              type="button"
              className="match-card-more"
              aria-expanded={expanded}
              onClick={() => setExpanded((open) => !open)}
            >
              {expanded ? "Zobraziť menej" : "Čítať ďalej"}
            </button>
          )}
        </div>
      )}
      {tags.length > 0 && (
        <ul className="match-card-interests flex flex-wrap gap-2" aria-label="Záujmy">
          {tags.map((tag) => (
            <li
              key={tag}
              className="rounded-full border border-border bg-secondary/75 px-3 py-1 text-sm font-medium text-foreground"
            >
              {tag}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
