import { captionTimingIsBroken } from "./keep-caption-timing";
import type { KeepProject } from "./keep-project";

export type CaptionRecoveryStatus = "syncing" | "failed" | "missing" | "timing" | "ready";

/** Only offer automatic recovery for a real saved voice and enabled captions.
 * "ready" keeps the floating reminder hidden; manual repair lives in the Captions editor. */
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
