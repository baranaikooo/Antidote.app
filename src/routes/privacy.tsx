import { createFileRoute } from "@tanstack/react-router";
import { PublicLegalScreen } from "@/components/settings/PublicLegalScreen";
import { PRIVACY_BODY } from "@/components/settings/legal-content";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [{ title: "Ochrana súkromia — Antidote" }],
  }),
  component: PrivacyRoute,
});

function PrivacyRoute() {
  return (
    <PublicLegalScreen
      title="Ochrana súkromia"
      body={PRIVACY_BODY}
      siblingTo="/terms"
      siblingLabel="Podmienky používania"
    />
  );
}
