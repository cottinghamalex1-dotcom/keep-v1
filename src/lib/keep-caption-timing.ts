import type { CaptionCue, CaptionWord } from "./keep-project";

/** Keep source timestamps intact. Long provider phrases (and legacy oversized
 * display cues) are divided into short, balanced display-only sections. Their
 * internal boundaries are estimated by word count within the measured cue,
 * not stored as measured individual word timings. Good neighboring cues,
 * including later contributors' timing, must never move. */
export function splitOversizedCaptionCues(cues: CaptionCue[], limit = 5): CaptionCue[] {
  // Preserve already-short measured phrases even in Short mode.
  const max = Math.max(5, Number.isFinite(limit) ? Math.floor(limit) : 5);
  let changed = false;
  const result = cues.flatMap((cue, index) => {
    const tokens = cue.text.trim().split(/\s+/u).filter(Boolean);
    if (tokens.length <= max || !Number.isFinite(cue.start) || !Number.isFinite(cue.end) || cue.start < 0 || cue.end <= cue.start) return [cue];
    // Don't extend into the next caption even if the older source overlaps it.
    const nextStart = cues[index + 1]?.start;
    const end = nextStart !== undefined && nextStart > cue.start ? Math.min(cue.end, nextStart) : cue.end;
    const span = end - cue.start;
    const sections: CaptionCue[] = [];
    let offset = 0;
    // Keep sentence boundaries where the recognizer provided punctuation,
    // then balance each sentence so a long sentence doesn't end in an orphan.
    const sentenceEnds = tokens.flatMap((token, i) => /[.!?]["'”’)]*$/u.test(token) || i === tokens.length - 1 ? [i + 1] : []);
    for (const sentenceEnd of sentenceEnds) {
      const count = Math.ceil((sentenceEnd - offset) / max);
      for (let i = 0; i < count; i++) {
        const length = Math.ceil((sentenceEnd - offset) / (count - i));
        const start = cue.start + span * offset / tokens.length;
        const text = tokens.slice(offset, offset + length).join(" ");
        offset += length;
        sections.push({ text, start, end: offset === tokens.length ? end : cue.start + span * offset / tokens.length });
      }
    }
    changed = true;
    return sections;
  });
  return changed ? result : cues;
}

/** Regroup measured words; keep phrase-level metadata intact. */
export const groupTimedWords = (words: CaptionWord[], limit = 5): CaptionCue[] => {
  const cues: CaptionCue[] = [];
  let group: CaptionWord[] = [];
  const flush = () => {
    if (!group.length) return;
    const text = group.map((w) => w.word).join(" ").replace(/\s+([,.!?;:])/g, "$1").trim();
    if (text) cues.push({ text, start: Math.max(0, group[0]!.start - 0.05), end: group[group.length - 1]!.end + 0.16 });
    group = [];
  };
  for (const word of words) {
    if (word.phrase) {
      flush();
      const prior = cues[cues.length - 1];
      if (prior && prior.end > word.start && prior.start < word.start) prior.end = word.start;
      cues.push({ text: word.word.trim(), start: word.start, end: word.end });
      continue;
    }
    const prev = group[group.length - 1];
    if (prev && word.start - prev.end > 0.72) flush();
    group.push(word);
    if (group.length >= limit || (limit > 2 && /[.!?]$/.test(word.word))) flush();
  }
  flush();
  return splitOversizedCaptionCues(cues, limit);
};

/**
 * The timestamp transcription provider can occasionally return batches of words
 * with zero durations or identical timestamps. Those cues disappear or pile up
 * in the player even though the narration and transcription are preserved.
 */
const valid = (n: number) => Number.isFinite(n) && n >= 0;
/** Spoken word count is a better timing weight than character count.
 * In particular, a one-word caption must not last as long as a six-word phrase. */
const spokenWords = (text: string) => (text.trim().match(/\S+/gu) ?? []).length;
const weight = (text: string) => Math.max(0.7, spokenWords(text)) + (/[.!?]$/.test(text.trim()) ? 0.2 : 0);

export function captionTimingIsBroken(words: CaptionWord[], cues: CaptionCue[], duration: number): boolean {
  if (!valid(duration) || duration <= 0 || !cues.length) return false;
  if (cues.some((cue) => !valid(cue.start) || !valid(cue.end) || cue.end <= cue.start || cue.end > duration + 2)) return true;
  // Some timestamp providers assign a handful of words to 10–15 seconds,
  // while all their values remain finite and technically in range. These are
  // broken timings, not deliberate slow narration.
  const stretched = cues.some((cue) => cue.end - cue.start > Math.max(7, spokenWords(cue.text) * 1.25 + 1.5));
  if (stretched) return true;
  const reversed = cues.slice(1).some((cue, index) => cue.start + 0.05 < cues[index]!.start);
  if (reversed) return true;
  // Silence between phrases is not, on its own, an invalid timestamp.
  // The player keeps the prior phrase visible until the next one starts.

  const tinyCues = cues.filter((cue) => cue.end - cue.start < 0.18).length;
  const delay = cues[0]!.start;
  const largeGap = cues.slice(1).some((cue, index) => cue.start - cues[index]!.end > Math.max(3, duration * 0.07));
  if (tinyCues >= Math.max(3, Math.ceil(cues.length * 0.24))) return true;

  if (words.length >= 10) {
    const tinyWords = words.filter((word) => !valid(word.start) || !valid(word.end) || word.end - word.start <= 0.045).length;
    const repeated = words.slice(1).filter((word, i) => Math.abs(word.start - words[i]!.start) < 0.03).length;
    const badWords = tinyWords / words.length > 0.22 || repeated / words.length > 0.19;
    if (badWords) return true;
    if (delay > Math.max(6, duration * 0.23) && largeGap) return true;
  }
  // An implausibly late first caption with a full-length spoken transcript.
  return delay > Math.max(10, duration * 0.3) && cues.length > 3;
}

function spreadByWords<T>(values: T[], duration: number, content: (item: T) => string, range: (item: T, start: number, end: number) => T): T[] {
  if (!values.length) return [];
  const usable = Math.max(0.3, duration - 0.1);
  const weights = values.map((v) => weight(content(v)));
  const total = weights.reduce((sum, n) => sum + n, 0) || 1;
  let offset = 0;
  return values.map((item, i) => {
    const start = Math.min(usable, offset / total * usable);
    offset += weights[i]!;
    const end = i === values.length - 1 ? duration : Math.min(duration, offset / total * usable + 0.1);
    return range(item, Math.max(0, Number(start.toFixed(3))), Math.max(start + 0.08, Number(end.toFixed(3))));
  });
}

export function recoverCaptionTiming(
  words: CaptionWord[],
  cues: CaptionCue[],
  duration: number,
): { words: CaptionWord[]; cues: CaptionCue[]; repaired: boolean } {
  if (!captionTimingIsBroken(words, cues, duration)) return { words, cues, repaired: false };

  const safeDuration = Math.max(0.5, duration);
  const tinyWords = words.length ? words.filter(w => !valid(w.start) || !valid(w.end) || w.end - w.start <= 0.045).length / words.length : 0;
  const repeatedWords = words.length > 1 ? words.slice(1).filter((w,i) => Math.abs(w.start - words[i]!.start) < 0.03).length / (words.length - 1) : 0;
  const tinyCues = cues.filter(c => c.end - c.start < 0.18).length;
  const reversedCues = cues.slice(1).some((cue,i) => cue.start + 0.05 < cues[i]!.start);
  const invalidCues = cues.some(c => !valid(c.start) || !valid(c.end) || c.end <= c.start || c.end > duration + 2);
  const fullyCollapsed = tinyWords > 0.22 || repeatedWords > 0.19 ||
    tinyCues >= Math.max(3, Math.ceil(cues.length * 0.24)) || reversedCues || invalidCues;

  // For a widespread collapse of provider timestamps there are no trustworthy
  // anchors left. Spread the existing words across the voice recording.
  if (fullyCollapsed) {
    const correctedWords = spreadByWords(words, safeDuration, w => w.word, (w, start, end) => ({ ...w, start, end }));
    const correctedCues = spreadByWords(cues, safeDuration, c => c.text, (c, start, end) => ({ ...c, start, end }));
    return { words: correctedWords, cues: correctedCues, repaired: true };
  }

  // A few abnormally long phrases are a different failure: most timestamps
  // remain credible. Keep their exact starts and all later good alignment.
  // Never globally re-time an entire Keep because one phrase stretched.
  const correctedCues = cues.map(c => {
    const start = Math.max(0, Math.min(safeDuration - 0.08, c.start));
    const maxSpan = Math.max(7, spokenWords(c.text) * 1.25 + 1.5);
    const end = Math.min(safeDuration, Math.max(start + 0.08, Math.min(c.end, start + maxSpan - 0.03)));
    return { ...c, start, end };
  });
  const correctedWords = words.map(w => {
    const start = Math.max(0, Math.min(safeDuration - 0.08, w.start));
    const end = Math.min(safeDuration, Math.max(start + 0.08, Math.min(w.end, start + 2.5)));
    return { ...w, start, end };
  });
  return { words: correctedWords, cues: correctedCues, repaired: true };
}

/** Upgrade an editable saved Keep without replacing manually corrected text
 * or bypassing the existing caption recovery safeguards. */
export function normalizeSavedCaptionLength<T extends {
  captionCues: CaptionCue[]; captionWords?: CaptionWord[]; captionWordsPerCue?: number;
  finalVoiceRecording: { durationSec: number } | null;
}>(project: T): T {
  const duration = project.finalVoiceRecording?.durationSec ?? 0;
  if (captionTimingIsBroken(project.captionWords ?? [], project.captionCues, duration)) return project;
  const cues = splitOversizedCaptionCues(project.captionCues, project.captionWordsPerCue);
  if (cues === project.captionCues || captionTimingIsBroken(project.captionWords ?? [], cues, duration)) return project;
  return { ...project, captionCues: cues };
}

export { captionAtTime } from "../../supabase/functions/keep-render/composition";

/** A final quality gate may re-align missing or unreliable automatic cues, never manual edits. */
export function needsFinalCaptionAlignment(project: {
  captionStyle: string; captionCues: CaptionCue[]; captionWords?: CaptionWord[];
  captionTimingEstimated?: boolean; captionWordsPerCue?: number;
  finalVoiceRecording: { durationSec: number; demo?: boolean; audioId?: string | undefined; audioUrl?: string } | null;
}): boolean {
  const take = project.finalVoiceRecording;
  if (project.captionStyle === "None" || !take || take.demo || !(take.audioId || take.audioUrl) || !Number.isFinite(take.durationSec) || take.durationSec <= 0) return false;
  const cues = project.captionCues;
  const words = project.captionWords ?? [];
  if (!cues.length) return true;
  if (!words.length) return false;
  const grouped = groupTimedWords(words, project.captionWordsPerCue ?? 5);
  if (grouped.length !== cues.length || grouped.some((c, i) => c.text !== cues[i]?.text || c.start !== cues[i]?.start || c.end !== cues[i]?.end)) return false;
  return !!project.captionTimingEstimated || captionTimingIsBroken(words, cues, take.durationSec);
}
