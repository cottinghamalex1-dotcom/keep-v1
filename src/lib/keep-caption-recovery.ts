import { captionTimingIsBroken } from "./keep-caption-timing";
import type { KeepProject } from "./keep-project";

export type CaptionRecoveryStatus = "syncing" | "failed" | "missing" | "timing" | "ready";

/** Only offer repair for a real saved voice and enabled captions. Valid-looking
 * timestamps can still sound wrong, so "ready" permits a manual re-sync. */
export function captionRecoveryStatus(
  project: Pick<KeepProject, "finalVoiceRecording" | "captionStyle" | "captionCues" | "captionWords" | "captionTimingEstimated">,
  syncing: boolean,
  failed: boolean,
): CaptionRecoveryStatus | null {
  const voice = project.finalVoiceRecording;
  if (!voice || voice.demo || (!voice.audioId && !voice.audioUrl) || project.captionStyle === "None") return null;
  if (syncing) return "syncing";
  if (failed) return "failed";
  if (!project.captionCues.some(cue => cue.text.trim())) return "missing";
  if (project.captionTimingEstimated || captionTimingIsBroken(project.captionWords ?? [], project.captionCues, voice.durationSec)) return "timing";
  return "ready";
}
