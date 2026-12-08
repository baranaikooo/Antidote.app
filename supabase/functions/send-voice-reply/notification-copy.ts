export type NotificationKind = "voice_reply" | "message" | "new_match";

export function notificationGenericTitle(kind: NotificationKind): string {
  if (kind === "message") return "Máš novú správu";
  if (kind === "new_match") return "Nová spoločná otázka";
  return "Máš novú odpoveď";
}

export function notificationPreviewTitle(
  kindOrIsMessage: NotificationKind | boolean,
  senderName: string | null,
  senderGender: string | null,
) {
  const kind: NotificationKind =
    typeof kindOrIsMessage === "boolean"
      ? kindOrIsMessage
        ? "message"
        : "voice_reply"
      : kindOrIsMessage;
  const name = senderName?.replace(/\s+/g, " ").trim();
  if (!name) return "";
  if (kind === "message") {
    if (senderGender === "female") return `${name} vám napísala`;
    if (senderGender === "male") return `${name} vám napísal`;
    return `${name} vám píše`;
  }
  if (kind === "new_match") {
    if (senderGender === "female") return `${name} ti položila prvú otázku`;
    if (senderGender === "male") return `${name} ti položil prvú otázku`;
    return `${name} začal/a rozhovor`;
  }
  if (senderGender === "female") return `${name} vám poslala hlasovú odpoveď`;
  if (senderGender === "male") return `${name} vám poslal hlasovú odpoveď`;
  return `${name} vám posiela hlasovú odpoveď`;
}
