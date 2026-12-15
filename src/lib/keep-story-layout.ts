import type { KeepProject, MediaItem } from './keep-project';
import { selectedVideoLength } from '../../supabase/functions/keep-render/video-window';
import { defaultMotionAt } from './keep-film-timing';
import { composeSelfieStory } from './keep-selfie-story';

export type CreationStyle = 'memories' | 'words';
export const recommendedStyle = (count: number, seconds: number): CreationStyle => count >= Math.max(5, Math.ceil(seconds / 16)) ? 'memories' : 'words';

/** Prefer the editable source order, but never let a text-only or stale base
 * conceal real moments still present in the film. */
export function personalStoryMoments(project: Pick<KeepProject, "memories" | "selfieBaseMedia">): MediaItem[] {
  const moments = new Map<string, MediaItem>();
  for (const item of [...(project.selfieBaseMedia ?? []), ...project.memories]) {
    if (item.source === "text" || item.isSelfie) continue;
    const previous = moments.get(item.id);
    if (!previous || (!previous.url && item.url)) moments.set(item.id, item);
  }
  return [...moments.values()];
}

export function missingReviewedMoments(project: KeepProject, media = personalStoryMoments(project)): string[] {
  const available = new Set(media.filter(item => !!item.url).map(item => item.id));
  return (project.reviewedMomentIds ?? []).filter(id => !available.has(id));
}

export function spreadMemories(media: MediaItem[], duration: number): MediaItem[] {
  const seconds = Math.max(8, duration);
  // An explicitly selected clip keeps its chosen length when narration can
  // accommodate it. Other moments absorb the remaining narration time.
  const trimmed = media.map(item => item.kind === 'video' ? selectedVideoLength(item) : undefined);
  const selected = trimmed.reduce<number>((sum, length) => sum + (length ?? 0), 0);
  const otherCount = trimmed.filter(length => length === undefined).length;
  const useSelected = otherCount > 0 && seconds - selected >= otherCount * .6;
  return media.map((item, index) => ({
    ...item,
    displayDurationSec: useSelected ? trimmed[index] ?? (seconds - selected) / otherCount : selected > 0 && !otherCount ? seconds * (trimmed[index] ?? 0) / selected : seconds / Math.max(1, media.length),
    motion: item.motion ?? defaultMotionAt(index),
    transition: item.transition ?? (index % 3 === 1 ? 'fade' as const : 'dissolve' as const),
  }));
}

function wordScene(text: string, index: number): MediaItem {
  const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const words = text.trim().split(/\s+/);
  const rows: string[] = [];
  let row = '';
  for (const word of words) {
    if ((row + ' ' + word).trim().length > 24 && row) { rows.push(row); row = word; }
    else row = (row + ' ' + word).trim();
  }
  if (row) rows.push(row);
  const visible = rows.slice(0, 6);
  const lines = visible.map((part, j) => '<text x="540" y="' + (880 + (j - visible.length / 2) * 88) + '" fill="#f6f3ed" font-family="Georgia,serif" font-size="54" text-anchor="middle">' + escape(part) + '</text>').join('');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920"><rect width="1080" height="1920" fill="#111111"/><text x="540" y="340" fill="#c6b49a" font-family="Georgia,serif" font-size="42" text-anchor="middle">keep</text>' + lines + '</svg>';
  return { id: 'words-' + index, kind: 'image', source: 'text', name: 'Keep words', url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), displayDurationSec: 8, motion: 'in' };
}

export function arrangeWords(media: MediaItem[], paragraphs: string[], duration: number): MediaItem[] {
  const seconds = Math.max(8, duration);
  const phrases = paragraphs.join(' ').split(/(?<=[.!?])\s+/).map(p => p.trim()).filter(Boolean);
  const text = phrases.length ? phrases : ['Some things are worth keeping'];
  const photos = media.filter(item => item.source !== 'text');
  const photoCount = Math.min(photos.length, Math.floor(seconds / 18));
  const photoDuration = photoCount ? Math.min(7, seconds * .35 / photoCount) : 0;
  const photoDurations = photos.slice(0, photoCount).map(item => item.kind === 'video'
    ? Math.min(photoDuration, selectedVideoLength(item) ?? photoDuration) : photoDuration);
  const wordSeconds = seconds - photoDurations.reduce((sum, n) => sum + n, 0);
  const wordCount = Math.max(1, Math.ceil(wordSeconds / 9));
  const wordDuration = wordSeconds / wordCount;
  const result: MediaItem[] = [];
  let photoIndex = 0;
  for (let i = 0; i < wordCount; i++) {
    result.push({ ...wordScene(text[i % text.length]!, i), displayDurationSec: wordDuration });
    if (photoIndex < photoCount && i + 1 === Math.round((photoIndex + 1) * wordCount / (photoCount + 1))) {
      const photo = photos[photoIndex++]!;
      result.push({
        ...photo,
        displayDurationSec: photoDurations[photoIndex - 1]!,
        motion: photo.motion ?? defaultMotionAt(result.length),
        transition: photo.transition ?? 'dissolve',
      });
    }
  }
  return result;
}

export const MIN_CONTRIBUTOR_PHOTO_SECONDS = 4;

/** Use the actual joined recording's speaker handoffs, never caption guesses.
 * Fit only as many photos as can receive at least four seconds. Unassigned moments are shared; if a speaker
 * has none, a neutral title scene covers their time instead of misattributing
 * another contributor's photos. */
export function alignContributorMoments(project: KeepProject, media: MediaItem[]): MediaItem[] | undefined {
  const voice = project.finalVoiceRecording;
  // Respect intentionally selected selfie presentations, which use their own timing.
  if (project.selfieVideos?.length && (project.selfiePresentation === "full" || project.selfiePresentation === "bookends")) return;
  if (project.voiceMode !== 'together' || !voice || voice.demo || !Number.isFinite(voice.durationSec) || voice.durationSec <= 0 || !media.length) return;
  const people = new Map((project.contributors ?? []).map(person => [person.id, person.name]));
  const speakers = project.messageParagraphs.flatMap((paragraph, i) => paragraph.trim() ? [project.paragraphSpeakers?.[i]] : []);
  if (!speakers.length || speakers.some(id => !id || !people.has(id))) return;
  const runs = speakers.filter((id, i) => i === 0 || id !== speakers[i - 1]) as string[];
  const starts = [0, ...(voice.speakerHandoffs ?? [])];
  const ends = [...starts.slice(1), voice.durationSec];
  if (new Set(runs).size < 2 || starts.length !== runs.length || starts.some((start, i) => !Number.isFinite(start) || ends[i]! - start < .6)) return;
  type Entry = { item: MediaItem; index: number; minimum: number; owner?: string | undefined };
  const buckets = runs.map((id, i) => ({
    id, seconds: ends[i]! - starts[i]!, remaining: ends[i]! - starts[i]!, items: [] as Entry[],
  }));
  const entries: Entry[] = media.filter(item => !item.stagedForFilm).map((item, index) => ({
    item, index,
    minimum: item.kind === 'image' ? MIN_CONTRIBUTOR_PHOTO_SECONDS
      : Math.max(.6, selectedVideoLength(item) ?? Math.min(5, item.videoDurationSec || item.displayDurationSec || 5)),
    owner: item.contributorId ?? (project.voiceRecordingLocation === 'remote' && !item.remoteMediaId ? project.contributors?.[0]?.id : undefined),
  }));
  const place = (entry: Entry, options: typeof buckets) => {
    // Prefer uncovered runs, then the most available narration time.
    const bucket = options.filter(b => b.remaining + 1e-8 >= entry.minimum)
      .sort((a, b) => Number(!!a.items.length) - Number(!!b.items.length) || b.remaining - a.remaining)[0];
    if (!bucket) return; // No squeezing or borrowing another speaker's time.
    bucket.items.push(entry);
    bucket.remaining -= entry.minimum;
  };
  const owned = entries.filter(entry => buckets.some(bucket => bucket.id === entry.owner));
  const shared = entries.filter(entry => !buckets.some(bucket => bucket.id === entry.owner));
  // Reserve video windows before selecting photos. Photos are admitted in
  // upload order, so excess photos at the end remain available in the draft.
  const videoFirst = (list: Entry[]) => [...list.filter(e => e.item.kind === 'video'), ...list.filter(e => e.item.kind === 'image')];
  for (const entry of videoFirst(owned)) place(entry, buckets.filter(bucket => bucket.id === entry.owner));
  for (const entry of videoFirst(shared)) place(entry, buckets);
  return buckets.flatMap((bucket, index) => {
    if (!bucket.items.length) return [{ ...wordScene(people.get(bucket.id) || 'Keep', 10000 + index), displayDurationSec: bucket.seconds }];
    const photos = bucket.items.filter(entry => entry.item.kind === 'image').length;
    const videoSeconds = bucket.items.reduce((sum, entry) => sum + (entry.item.kind === 'video' ? entry.minimum : 0), 0);
    const photoSeconds = photos ? (bucket.seconds - videoSeconds) / photos : 0;
    return bucket.items.sort((a, b) => a.index - b.index).map(({ item, minimum }, i) => ({
      ...item,
      excludedFromAutoFilm: undefined,
      displayDurationSec: item.kind === 'image' ? photoSeconds : photos ? minimum : bucket.seconds * minimum / videoSeconds,
      motion: item.motion ?? defaultMotionAt(i),
      transition: item.transition ?? 'dissolve' as const,
    }));
  });
}

/** Attribute existing personal media by stable ID, including uploads outside
 * the timed film. Only film attribution changes; the original upload identity,
 * file, framing and timing stay intact until the creator aligns the film. */
export function assignStoryMoments(project: KeepProject, ids: readonly string[], contributorId: string): KeepProject {
  if (project.voiceMode !== "together" || (project.contributors?.length ?? 0) < 2 ||
      (contributorId !== "" && !project.contributors?.some(person => person.id === contributorId))) return project;
  const selected = new Set(ids);
  const eligible = new Set(personalStoryMoments(project).filter(item => selected.has(item.id)).map(item => item.id));
  const update = (item: MediaItem) => eligible.has(item.id) && !item.isSelfie && item.source !== "text" && item.contributorId !== contributorId
    ? { ...item, contributorId } : item;
  const memories = project.memories.map(update);
  const selfieBaseMedia = project.selfieBaseMedia?.map(update);
  if (memories.every((item, i) => item === project.memories[i]) &&
      (!selfieBaseMedia || selfieBaseMedia.every((item, i) => item === project.selfieBaseMedia?.[i]))) return project;
  return { ...project, memories, ...(selfieBaseMedia ? { selfieBaseMedia } : {}), automaticContributorAlignment: false };
}

/** Preserve unused original uploads alongside the timed film, never as film scenes. */
export function contributorStoryLayout(project: KeepProject, media: MediaItem[]) {
  const memories = alignContributorMoments(project, media);
  if (!memories) return;
  const included = new Set(memories.map(item => item.id));
  const unused = media.filter(item => !included.has(item.id)).map(item => ({ ...item, excludedFromAutoFilm: true }));
  return { memories, selfieBaseMedia: [...memories, ...unused], automaticContributorAlignment: true as const };
}

export function preserveUnusedContributorMoments(project: KeepProject, base: MediaItem[]): MediaItem[] {
  const included = new Set(base.map(item => item.id));
  return [...base, ...(project.selfieBaseMedia ?? []).filter(item => item.excludedFromAutoFilm && !included.has(item.id))];
}

export function stagePreparedMedia(project: KeepProject, incoming: readonly MediaItem[]): Partial<KeepProject> | undefined {
  if (!project.creativePrepared || project.automaticContributorAlignment !== false) return;
  const ordinary = project.memories.filter(item => !item.isSelfie && item.source !== 'text');
  if (!ordinary.length) return;
  const originals = personalStoryMoments(project);
  const known = new Set(originals.map(item => item.id));
  const pending: MediaItem[] = [];
  for (const item of incoming) {
    if (item.isSelfie || item.source === 'text' || known.has(item.id)) continue;
    pending.push(item);
    known.add(item.id);
  }
  if (!pending.length) return;
  const inFilm = new Set(ordinary.map(item => item.id));
  return { memories: project.memories, selfieBaseMedia: [
    ...ordinary, ...originals.filter(item => !inFilm.has(item.id)),
    ...pending.map(item => ({...item, excludedFromAutoFilm:true, stagedForFilm:true})),
  ] };
}

export function insertStagedMedia(project: KeepProject, id: string, afterId: string | undefined): KeepProject {
  const item = personalStoryMoments(project).find(item => item.id === id && item.stagedForFilm && item.excludedFromAutoFilm && item.url);
  if (!item || project.memories.some(scene => scene.id === id)) return project;
  const placed = {...item};
  delete placed.stagedForFilm;
  delete placed.excludedFromAutoFilm;
  const index = project.memories.findIndex(scene => scene.id === afterId);
  const outro = project.memories.findIndex(scene => scene.selfieRole === 'outro');
  const end = outro < 0 ? project.memories.length : outro;
  const at = index < 0 ? end : Math.min(end, index + 1);
  const memories = project.memories.slice();
  memories.splice(at, 0, placed);
  return {...project, memories, automaticContributorAlignment:false,
    selfieBaseMedia:preserveUnusedContributorMoments(project, memories.filter(scene=>!scene.isSelfie && scene.source!=='text'))};
}

// Assemble the timeline, not the creator's selected finishes. Returning to
// this step in an older draft must not reset manual timing or audio choices.
export function prepareKeepStory(project: KeepProject, personalMedia: MediaItem[], chosenStyle: CreationStyle): Partial<KeepProject> {
  if (missingReviewedMoments(project, personalMedia).length || personalMedia.some(item => !item.url)) {
    throw new Error("Some reviewed photos or videos are unavailable. Restore them before building your Keep.");
  }
  const staged = stagePreparedMedia(project, personalMedia);
  if (staged) return {...staged, reviewedMomentIds:[]};
  const filmIds = new Set(project.memories.filter(item => item.source !== "text" && !item.isSelfie).map(item => item.id));
  if (project.creativePrepared && project.memories.length && personalMedia.every(item => filmIds.has(item.id) || item.excludedFromAutoFilm)) return {};
  // Photos are the primary film whenever the creator supplied them.
  // A legacy words-only preference must not silently discard reviewed media.
  if (personalMedia.length) chosenStyle = 'memories';
  const duration = project.finalVoiceRecording?.durationSec ?? 150;
  const selfieTakes = project.selfieVideos ?? [];
  const aligned = chosenStyle === 'memories' ? contributorStoryLayout(project, personalMedia) : undefined;
  if (aligned) return { ...aligned, creationStyle: chosenStyle, creativePrepared: true, reviewedMomentIds: [] };
  const eligible = personalMedia.filter(item => !item.excludedFromAutoFilm);
  const base = selfieTakes.length && !eligible.length ? []
    : chosenStyle === 'memories' && eligible.length
      ? spreadMemories(eligible, duration)
      : arrangeWords(eligible, project.messageParagraphs, duration);
  return {
    memories: composeSelfieStory(base, selfieTakes, duration, project),
    selfieBaseMedia: preserveUnusedContributorMoments(project, base),
    automaticContributorAlignment: false,
    creationStyle: chosenStyle,
    creativePrepared: true,
    reviewedMomentIds: [],
  };
}
