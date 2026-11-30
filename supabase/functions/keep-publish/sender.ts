type SenderFields = {
  voiceMode?: "solo" | "together" | undefined;
  contributors?: { name: string }[] | undefined;
  cardEngraving?: string[] | undefined;
  senderName?: string | undefined;
};

/** Sender identity is independent of whether the physical card is engraved.
 * Preserve the creator's chosen attribution, including family/relationship names. */
export function authoredKeepSender(project: SenderFields): string {
  const contributors = project.voiceMode === "together"
    ? (project.contributors ?? []).map(c => c.name.trim()).filter(Boolean)
    : [];
  return contributors.join(" & ")
    || (project.cardEngraving?.[1] ?? "").trim().replace(/^FROM(?:\s+|$)/i, "").trim()
    || project.senderName?.trim()
    || "";
}

/** Use only the creator's first name when no attribution was authored.
 * Do not derive a name from an email or disclose their full account name. */
export function accountSenderFirstName(displayName: unknown, metadata?: unknown): string {
  const clean = (value: unknown) => typeof value === "string" && !value.includes("@") ? value.trim() : "";
  const data = metadata && typeof metadata === "object" ? metadata as Record<string, unknown> : {};
  const name = clean(displayName) || clean(data["first_name"]) || clean(data["given_name"])
    || clean(data["display_name"]) || clean(data["full_name"]) || clean(data["name"]);
  return (name.split(/\s+/)[0] ?? "").slice(0, 100);
}
