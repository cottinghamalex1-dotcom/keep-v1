import { captionCoverageGaps } from "./keep-caption-coverage";
import { captionTimingIsBroken } from "./keep-caption-timing";
import type { KeepProject } from "./keep-project";

export type CaptionRecoveryStatus = "syncing" | "failed" | "missing" | "timing" | "ready";

/** Only offer automatic recovery for a real saved voice and enabled captions.
 * "ready" keeps the floating reminder hidden; manual repair lives in the Captions editor. */
export function captionRecoveryStatus(
  project: Pick<KeepProject, "finalVoiceRecording" | "captionStyle" | "captionCues" | "captionWords" | "captionTimingEstimated"> & Partial<Pick<KeepProject, "messageParagraphs">>,
  syncing: boolean,
  failed: boolean,
): CaptionRecoveryStatus | null {
  const voice = project.finalVoiceRecording;
  if (!voice || voice.demo || (!voice.audioId && !voice.audioUrl) || project.captionStyle === "None") return null;
  if (syncing) return "syncing";
  if (failed) return "failed";
  if (!project.captionCues.some(cue => cue.text.trim())) return "missing";
  if (project.captionTimingEstimated || captionTimingIsBroken(project.captionWords ?? [], project.captionCues, voice.durationSec)) return "timing";
  const words = project.captionWords?.length ? project.captionWords : project.captionCues.map(c => ({word:c.text,start:c.start,end:c.end}));
  if (captionCoverageGaps(project.messageParagraphs?.join(" ") ?? "", words, voice.durationSec).length) return "timing";
  return "ready";
}

/** The recording handoff owns caption preparation; the creative-level page
 * should stay clear of caption reminders. Repair stays available in the editor
 * and before publishing for genuine issues with previously saved recordings. */
export function isCaptionRecoveryScreen(screen: string): boolean {
  return ["editor", "preview", "recipientPreview", "recipientReveal", "card"].includes(screen);
}
