/** Milestone-based preparation progress. Percentages are weighted estimates,
 * not elapsed-time animations or claims about account/cloud backup. */
export type VoiceSaveStage = "finalizing" | "collecting" | "combining" | "saving" | "savingMoments" | "savingDraft";
export type VoiceSaveProgress = { stage: VoiceSaveStage; completed?: number; total?: number };
export type VoiceSectionProgress = { completed: number; total: number };
export type VoiceProgressDisplay = {
  key: string;
  percent: number;
  label: string;
  detail?: string;
  phaseSeconds: number;
  captionSections: number;
  aligning: boolean;
  completedSections: number;
};

export function voiceProgressDisplay(
  saving: VoiceSaveProgress | undefined,
  syncing: boolean,
  sections: VoiceSectionProgress | null | undefined,
  recordingDurationSec: number | undefined,
): VoiceProgressDisplay {
  const expectedSections = Math.max(1, Math.ceil((recordingDurationSec || 18) / 18));
  if (syncing) {
    if (!sections?.total) return { key: "preparing", percent: 35, label: "Preparing your recording", phaseSeconds: 6, captionSections: expectedSections, aligning: false, completedSections: 0 };
    const total = Math.max(1, sections.total);
    const completed = Math.min(total, Math.max(0, sections.completed));
    if (completed === total) return { key: "verifying", percent: 95, label: "Checking everything is in sync", phaseSeconds: 4, captionSections: 0, aligning: false, completedSections: completed };
    return {
      key: `aligning-${completed}`, percent: 35 + Math.round(60 * completed / total),
      label: "Matching your words to your voice",
      detail: `${completed} of ${total} sections prepared`,
      phaseSeconds: 0, captionSections: total - completed, aligning: true, completedSections: completed,
    };
  }
  const stage = saving?.stage ?? "saving";
  const details: Record<VoiceSaveStage, { percent: number; label: string; phaseSeconds: number }> = {
    finalizing: { percent: 5, label: "Finalizing your recording", phaseSeconds: 6 },
    collecting: { percent: 5, label: "Gathering contributors’ recordings", phaseSeconds: 15 },
    combining: { percent: 15, label: "Bringing voices together", phaseSeconds: 10 },
    saving: { percent: 22, label: "Saving your voice", phaseSeconds: 5 },
    savingMoments: { percent: 27, label: "Saving your recorded moments", phaseSeconds: 5 },
    savingDraft: { percent: 32, label: "Saving your recording details", phaseSeconds: 4 },
  };
  const info = details[stage];
  const total = saving?.total ?? 0;
  const completed = Math.min(total, Math.max(0, saving?.completed ?? 0));
  return {
    ...info,
    key: stage === "collecting" ? `${stage}-${completed}` : stage,
    percent: stage === "collecting" && total > 0 ? 5 + Math.round(9 * completed / total) : info.percent,
    ...(stage === "collecting" && total > 0 ? { detail: `${completed} of ${total} recordings collected` } : {}),
    captionSections: expectedSections, aligning: false, completedSections: 0,
  };
}

function timeRange(low: number, high: number): string {
  if (high <= 60) {
    const start = Math.max(5, Math.floor(low / 5) * 5);
    const end = Math.max(start + 5, Math.ceil(high / 5) * 5);
    return `${start}–${end} sec`;
  }
  const start = Math.max(0.5, Math.floor(low / 30) / 2);
  const end = Math.max(start + 0.5, Math.ceil(high / 30) / 2);
  return `${start}–${end} min`;
}

/** Use recording length until section timings are known, then adapt to the
 * measured pace. If a stage exceeds its estimate, show elapsed time rather
 * than counting down to zero or prematurely claiming completion. */
export function voiceTimeEstimate(
  progress: VoiceProgressDisplay,
  phaseElapsedSec: number,
  alignmentElapsedSec: number,
): string {
  const elapsed = Math.max(0, phaseElapsedSec);
  const completed = progress.completedSections;
  const measured = completed > 0 ? Math.max(5, (alignmentElapsedSec - elapsed) / completed) : 15;
  const sectionSeconds = completed > 0 ? (measured * 0.8 + 15 * 0.2) : 15;
  const currentBudget = progress.aligning ? sectionSeconds : progress.phaseSeconds;
  if (elapsed >= Math.max(20, currentBudget * 1.75)) return "Taking longer than estimated";
  const remaining = progress.aligning
    ? Math.max(3, sectionSeconds - elapsed) + Math.max(0, progress.captionSections - 1) * sectionSeconds + 3
    : Math.max(2, progress.phaseSeconds - elapsed) + progress.captionSections * sectionSeconds + (progress.captionSections > 0 ? 3 : 0);
  return `About ${timeRange(remaining * 0.65, remaining * 1.45)} left`;
}

export function voiceElapsedLabel(elapsedSec: number): string {
  const seconds = Math.max(0, Math.floor(elapsedSec));
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${minutes}m ${seconds % 60}s elapsed` : `${seconds}s elapsed`;
}
