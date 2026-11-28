/** Prefer the user's saved name, then the name supplied at account registration.
 * Never derive a person's name from their email address.
 */
export function resolveKeepAccountName(profileName: unknown, metadata: unknown): string {
  const clean = (value: unknown) => typeof value === "string" ? value.trim() : "";
  const saved = clean(profileName);
  if (saved) return saved;
  if (!metadata || typeof metadata !== "object") return "";
  const data = metadata as Record<string, unknown>;
  const first = clean(data["first_name"]) || clean(data["given_name"]);
  const last = clean(data["last_name"]) || clean(data["family_name"]);
  return clean(data["full_name"]) || (first && last ? first + " " + last : "") ||
    clean(data["display_name"]) || clean(data["name"]) || [first, last].filter(Boolean).join(" ");
}
