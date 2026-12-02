import type { KeepLibraryItem } from "@/components/keep-library-card";

type NamedContributor = { name?: string | null };

/** The creator is always the first entry in the voice setup. Show only the others. */
export function additionalContributorLabel(
  voiceMode?: string | null,
  contributors?: readonly NamedContributor[] | null,
  collaborative?: boolean | null,
): string | undefined {
  // Solo drafts can retain an earlier collaborative roster when switching modes.
  if (voiceMode === "solo") return undefined;
  if (voiceMode !== "together" && !collaborative && !(contributors && contributors.length > 1)) return undefined;

  const names = (contributors ?? []).slice(1)
    .map(person => person?.name?.trim())
    .filter((name): name is string => !!name);
  return names.length ? "With " + names.join(", ") : "Collaborative Keep";
}

/** Published Keeps describe the saved experience; unfinished Keeps use their draft roster. */
export function keepLibraryContributorLabel(keep: KeepLibraryItem): string | undefined {
  const published = keep.status === "ready" && !!keep.published_at;
  const saved = keep.published_project;
  const voiceMode = published ? saved?.voiceMode ?? keep.voice_mode : keep.voice_mode ?? saved?.voiceMode;
  const contributors = published
    ? saved?.contributors ?? keep.draft_contributors
    : keep.draft_contributors ?? saved?.contributors;
  return additionalContributorLabel(voiceMode, contributors, keep.collaborative);
}
