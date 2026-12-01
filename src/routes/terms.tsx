import { createFileRoute } from "@tanstack/react-router";
import { PublicLegalScreen } from "@/components/settings/PublicLegalScreen";
import { TERMS_BODY } from "@/components/settings/legal-content";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [{ title: "Podmienky používania — Antidote" }],
  }),
  component: TermsRoute,
});

function TermsRoute() {
  return (
    <PublicLegalScreen
      title="Podmienky používania"
      body={TERMS_BODY}
      siblingTo="/privacy"
      siblingLabel="Ochrana súkromia"
    />
  );
}
