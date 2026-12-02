import type { KeepProject } from "./keep-project";
import { composeSelfieStory, withoutSelfieScenes } from "./keep-selfie-story";
import { contributorStoryLayout, missingReviewedMoments, personalStoryMoments, prepareKeepStory } from "./keep-story-layout";

/**
 * Media-grid positions and film-scene positions are different when a Keep has
 * text cards, intro/outro selfie video, or rearranged photos. Remove by stable
 * moment ID, never by an index from a different list.
 */
export function removeEditableMoment(project: KeepProject, id: string): KeepProject {
  if (!id) return project;
  const base = project.selfieBaseMedia?.length
    ? project.selfieBaseMedia
    : withoutSelfieScenes(project.memories);
  const source = [...base, ...withoutSelfieScenes(project.memories).filter(moment => !base.some(item => item.id === moment.id))];
  if (!source.some(moment => moment.id === id && !moment.isSelfie)) return project;
  const nextBase = source.filter(moment => moment.id !== id);
  const scenes = (project.selfieVideos ?? []).length
    ? composeSelfieStory(nextBase, project.selfieVideos ?? [],
      project.finalVoiceRecording?.durationSec ?? 150, project)
    : project.memories.filter(moment => moment.id !== id);
  return {
    ...project,
    automaticContributorAlignment: project.memories.some(moment => moment.id === id) ? false : project.automaticContributorAlignment,
    selfieBaseMedia: nextBase,
    memories: scenes,
    readMemoryOrder: project.readMemoryOrder.filter(momentId => momentId !== id),
    ...(project.reviewedMomentIds ? { reviewedMomentIds: project.reviewedMomentIds.filter(momentId => momentId !== id) } : {}),
  };
}

/** Framing has its own editable source order, and the next index must be
 * saved in the same update as the deletion. Preserve automatic timing if
 * enabled and keep the next review focused on the surviving moment's ID. */
export function removeFramedMoment(project: KeepProject, id: string, nextIndex: number): KeepProject {
  let next = removeEditableMoment(project, id);
  if (next === project) return project;
  if (project.automaticContributorAlignment && project.memories.some(moment => moment.id === id)) {
    const layout = contributorStoryLayout(next, personalStoryMoments(next));
    if (layout) next = { ...next, ...layout };
  }
  const intended = personalStoryMoments(project).filter(moment => moment.id !== id)[nextIndex];
  const remaining = personalStoryMoments(next);
  const survivingIndex = intended ? remaining.findIndex(moment => moment.id === intended.id) : -1;
  next = { ...next, framingReviewIndex: survivingIndex >= 0 ? survivingIndex : Math.max(0, Math.min(nextIndex, remaining.length - 1)) };
  // An existing editor may now have no media. Use its real words, not
  // the editor's demo-photo fallback, while preserving narration and finishes.
  if (project.framingReviewOrigin === "editor" && !next.memories.length && !remaining.length && !missingReviewedMoments(next).length) {
    next = { ...next, ...prepareKeepStory({ ...next, creativePrepared: false }, [], "words") };
  }
  return next;
}

/** True when a real voice already has a durable recording we must not overwrite
 * with a new take that failed to save to IndexedDB. */
export function shouldPreserveExistingVoice(
  previousVoiceAvailable: boolean, incomingStored: boolean,
): boolean {
  return previousVoiceAvailable && !incomingStored;
}

/** A caption editor must never save an out-of-range or zero-length phrase,
 * including when a user clears a numeric field on mobile Safari. */
export function clampCaptionRange(start: number, end: number, duration: number) {
  const total = Number.isFinite(duration) ? Math.max(0.2, duration) : 1;
  const nextStart = Number.isFinite(start) ? start : 0;
  const nextEnd = Number.isFinite(end) ? end : nextStart + 0.1;
  const clampedStart = Math.max(0, Math.min(total - 0.1, nextStart));
  return {
    start: clampedStart,
    end: Math.min(total, Math.max(clampedStart + 0.1, nextEnd)),
  };
}
