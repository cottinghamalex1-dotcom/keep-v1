import type { CaptionCue } from "@/lib/keep-project";
import { recoverCaptionTiming } from "@/lib/keep-caption-timing";

export type ReadingFrame = { start: number; end: number; text: string };

/** Short time-aligned reading moments rather than a transcript to scroll. */
export function makeReadingFrames(
  cues: CaptionCue[],
  paragraphs: string[],
  duration: number,
): ReadingFrame[] {
  const seconds = Math.max(1, Number.isFinite(duration) ? duration : 150);
  const corrected = recoverCaptionTiming([], cues, seconds).cues
    .filter(c => c.text?.trim() && Number.isFinite(c.start) && Number.isFinite(c.end) && c.end > c.start);
  if (corrected.length > 0) {
    const groups: ReadingFrame[] = [];
    let text = "";
    let start = corrected[0]!.start;
    let count = 0;
    for (let i=0; i<corrected.length; i++) {
      const cue = corrected[i]!;
      const piece = cue.text.trim();
      if (!text) start = cue.start;
      text = text ? text + " " + piece : piece;
      count += piece.split(/\s+/u).length;
      const next = corrected[i+1];
      // Stay within roughly 3–4 lines on a phone; use real caption
      // timestamps to turn each set of spoken phrases into one moment.
      if (count >= 12 || !next || count >= 9 && next.text.split(/\s+/u).length > 5) {
        groups.push({ start: Math.max(0,start), end: Math.min(seconds,Math.max(start+.1,cue.end+0.55)), text });
        text = "";
        count = 0;
      }
    }
    return groups;
  }
  // A published legacy Keep may not have usable per-word timings.
  // Preserve its full message as a readable, honestly estimated fallback.
  const words = paragraphs.join(" ").trim().split(/\s+/u).filter(Boolean);
  if (!words.length) return [];
  const grouped: string[] = [];
  for (let i=0; i<words.length; i+=14) grouped.push(words.slice(i,i+14).join(" "));
  return grouped.map((text,i)=>({ text,start:i*seconds/grouped.length,end:(i+1)*seconds/grouped.length }));
}
export function frameAtTime(frames: ReadingFrame[], time: number): number {
  if (!frames.length || !Number.isFinite(time) || time < 0) return -1;
  for (let i=frames.length-1;i>=0;i--) {
    const frame=frames[i]!;
    if(time + 0.015 >= frame.start) return time <= frame.end + 0.15 ? i : -1;
  }
  return -1;
}

/**
 * The Listen & Read view is a reading experience, not video subtitles.
 * Never leave the entire reading area blank between phrases: hold the last
 * passage until the next one begins. Before pressing Play, show the opening
 * passage so listeners know what they are about to experience.
 */
export function readingFrameAtTime(frames: ReadingFrame[], time: number): number {
  if (!frames.length) return -1;
  if (!Number.isFinite(time) || time <= frames[0]!.start) return 0;
  for (let i = frames.length - 1; i >= 0; i--) {
    if (time + 0.015 >= frames[i]!.start) return i;
  }
  return 0;
}

export type LetterWord = { text: string; start: number; end: number; speakerName?: string };

/** Locate the authored word offset of each change of speaker, including
 * a returning contributor (A → B → A). Blank paragraphs do not create turns. */
function speakerScript(paragraphs: string[], speakers: string[], names: string[]) {
  const words: string[] = [];
  const breaks: number[] = [];
  const turnNames: string[] = [];
  let firstName = "";
  let prior = "";
  paragraphs.forEach((p, index) => {
    const next = p.trim().split(/\s+/u).filter(Boolean);
    if (!next.length) return;
    const speaker = speakers[index] ?? "";
    if (!words.length) firstName = names[index]?.trim() ?? "";
    if (words.length && prior && speaker && speaker !== prior) {
      breaks.push(words.length);
      turnNames.push(names[index]?.trim() ?? "");
    }
    words.push(...next);
    prior = speaker;
  });
  return { words, breaks, firstName, turnNames };
}

/** Sentence boundaries are word offsets, not caption-cue boundaries. Cues
 * often contain only part of a sentence or have lost their punctuation. */
function sentenceBreaks(words: string[]): number[] {
  return words.flatMap((word, i) => {
    if (i === words.length - 1) return [];
    const trimmed = word.replace(/["'”’\)\]\}]+$/u, "");
    if (!/[.!?…]$/u.test(trimmed)) return [];
    // Keep titles, initials and common abbreviations with the rest of their
    // sentence (and don't mistake a trailing ellipsis for a lowercase start).
    if (/^(?:Mr|Mrs|Ms|Dr|Prof|Rev|St|Jr|Sr|vs|e\.g|i\.e)\.$/iu.test(trimmed) ||
        /^(?:\p{L}\.){2,}$/u.test(trimmed) ||
        (/^(?![AI]\.)\p{Lu}\.$/u.test(trimmed) && /^\p{Lu}/u.test(words[i + 1] ?? ""))) return [];
    if (/(?:\.{2,}|…)$/u.test(trimmed) && /^\p{Ll}/u.test(words[i + 1] ?? "")) return [];
    return [i + 1];
  });
}

/** Use the same boundaries for the static letter, preserving the authored
 * wording, punctuation, and whitespace within every sentence. */
export function splitLetterSentences(text: string): string[] {
  const words = [...text.matchAll(/\S+/gu)];
  if (!words.length) return [];
  const offsets = [0, ...sentenceBreaks(words.map(word => word[0])).map(index => words[index]!.index!), text.length];
  return offsets.slice(1).map((end, i) => text.slice(offsets[i], end).trim());
}

const normalizedWord = (word: string) => word.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Align older published Keeps' actual caption transcript to the saved script.
 * Normalization ignores punctuation/case; insertions and omissions do not
 * shift every later speaker or sentence boundary. Bound the allocation for very long text. */
function alignedScriptBreaks(script: string[], breaks: number[], spoken: LetterWord[]): number[] {
  if (!breaks.length || !script.length || !spoken.length) return [];
  const a = script.map(normalizedWord);
  const b = spoken.map(word => normalizedWord(word.text));
  const n = a.length, m = b.length;
  if (n === m && a.every((word,i) => word === b[i])) return breaks;
  if ((n+1)*(m+1) > 4_000_000) return breaks.map(index => Math.round(index / n * m));
  const width = m + 1;
  const directions = new Uint8Array((n+1)*width);
  let prior = Uint32Array.from({length:width},(_,i)=>i);
  let row = new Uint32Array(width);
  // Direction 1 = diagonal (match/substitute), 2 = omitted script word,
  // 3 = inserted spoken word. Use an exact match over an edit on ties.
  for (let i = 1; i <= n; i++) {
    row[0] = i;
    directions[i*width] = 2;
    for (let j = 1; j <= m; j++) {
      const diagonal = prior[j-1]! + Number(a[i-1] !== b[j-1]);
      const deletion = prior[j]! + 1;
      const insertion = row[j-1]! + 1;
      const cost = Math.min(diagonal, deletion, insertion);
      row[j] = cost;
      directions[i*width+j] = diagonal === cost ? 1 : deletion === cost ? 2 : 3;
    }
    [prior,row] = [row,prior];
  }
  const map = new Array<number>(n);
  let i = n, j = m;
  while (i > 0 && j > 0) {
    const direction = directions[i*width+j];
    if (direction === 1) { map[i-1] = j-1; i--; j--; }
    else if (direction === 2) { map[i-1] = j; i--; }
    else j--;
  }
  while (i > 0) { map[i-1] = 0; i--; }
  return breaks.map(index => map[index] ?? m);
}

function groupSentences(words: LetterWord[], breaks: Set<number>): LetterWord[][] {
  const groups: LetterWord[][] = [];
  let passage: LetterWord[] = [];
  words.forEach((word, index) => {
    if (passage.length && breaks.has(index)) {
      groups.push(passage);
      passage = [];
    }
    passage.push(word);
  });
  if (passage.length) groups.push(passage);
  return groups;
}

/** The actual sender attribution is supplied by the published Keep.
 * Format the app's ampersand-joined contributors as a letter sign-off. */
export function hearSignature(from: string): string {
  const names = from.trim().replace(/\s+/gu, " ").split(/\s+&\s+/u).filter(Boolean);
  if (names.length < 2) return names[0] ?? "";
  return names.slice(0, -1).join(", ") + " and " + names.at(-1);
}

export const HEAR_SIGNATURE_HOLD_SECONDS = 1;
export function hearSignatureWritingSeconds(signature: string): number {
  return Math.max(2.4, Math.min(5.5, (Array.from(signature).length + 10) * .09));
}

/** Start at the exact end of the final spoken caption, with no added pause.
 * A very early final cue needs independent confirmation from the saved script:
 * otherwise it could be an incomplete legacy caption track, not silence.
 * When timing is unavailable or untrustworthy, wait for the recording to end. */
export function hearSignatureStartSeconds(letter: LetterWord[][], duration: number, authoredParagraphs: string[] = []): number {
  const last = letter.at(-1)?.at(-1);
  if (!last || !Number.isFinite(last.end) || last.end <= 0 || last.end >= duration) return duration;
  if (last.end < duration - 4) {
    const script = authoredParagraphs.join(" ").split(/\s+/u).map(normalizedWord).filter(Boolean);
    const spoken = letter.flatMap(group => group.map(word => normalizedWord(word.text))).filter(Boolean);
    const tail = script.slice(-3);
    if (!tail.length || tail.length > spoken.length ||
        !tail.every((word, i) => word === spoken[spoken.length - tail.length + i])) return duration;
  }
  return last.end;
}

/**
 * Build one continuous letter from the original timed speech. A caption cue
 * may cover a phrase rather than individual words; distribute its words
 * within that measured interval without borrowing time from adjacent cues.
 * Legacy Keeps without cues use a word-weighted estimate of the saved text.
 */
export function makeTimedLetter(
  cues: CaptionCue[],
  paragraphs: string[],
  duration: number,
  speakerIds: string[] = [],
  speakerHandoffs: number[] = [],
  speakerNames: string[] = [],
): LetterWord[][] {
  const seconds = Math.max(1, Number.isFinite(duration) ? duration : 150);
  const corrected = recoverCaptionTiming([], cues, seconds).cues
    .filter(cue => cue.text?.trim() && Number.isFinite(cue.start) && Number.isFinite(cue.end) && cue.end > cue.start);
  const split = (text: string) => text.trim().split(/\s+/u).filter(Boolean);
  const timed = (words: string[], start: number, end: number): LetterWord[] => words.map((text, index) => ({
    text,
    start: start + (end - start) * index / words.length,
    end: start + (end - start) * (index + 1) / words.length,
  }));
  const script = speakerScript(paragraphs, speakerIds, speakerNames);
  const handoffs = Array.from(new Set(speakerHandoffs.filter(t => Number.isFinite(t) && t > 0 && t < seconds))).sort((a,b) => a-b);

  if (!corrected.length) {
    const groups = paragraphs.map(split).filter(words => words.length);
    const total = groups.reduce((sum, words) => sum + words.length, 0);
    // Keep actual take boundaries for timing, but don't assume the stored
    // paragraphs are complete sentences: older Keeps can store cue fragments.
    const anchors = [{word:0,time:0}, ...(handoffs.length === script.breaks.length
      ? script.breaks.map((word,i) => ({word,time:handoffs[i]!})) : []), {word:total,time:seconds}];
    const at = (offset: number) => {
      const right = anchors.findIndex((point,i) => i > 0 && offset <= point.word);
      if (right < 1) return seconds;
      const left = anchors[right-1]!, next = anchors[right]!;
      return left.time + (next.time-left.time) * (offset-left.word) / Math.max(1,next.word-left.word);
    };
    const names = new Map([[0, script.firstName], ...script.breaks.map((word,i) => [word, script.turnNames[i]!] as [number, string])]);
    let count = 0;
    const fallback = groups.flatMap(words => {
      const speakerName = names.get(count);
      const start = at(count);
      count += words.length;
      const passage = timed(words, start, at(count));
      if (speakerName && passage[0]) passage[0].speakerName = speakerName;
      return passage;
    });
    return groupSentences(fallback, new Set([...script.breaks, ...sentenceBreaks(script.words)]));
  }

  const words = corrected.flatMap(cue => {
    const start = Math.max(0, Math.min(seconds, cue.start));
    const end = Math.max(start, Math.min(seconds, cue.end));
    return timed(split(cue.text), start, end);
  });
  const scriptSentences = sentenceBreaks(script.words);
  const alignedBreaks = alignedScriptBreaks(script.words, [...script.breaks, ...scriptSentences], words);
  const aligned = alignedBreaks.slice(0, script.breaks.length);
  const sentenceBoundaries = new Set(sentenceBreaks(words.map(word => word.text)));
  // The saved script retains punctuation that speech recognition can drop.
  // Only borrow its boundaries when the neighboring spoken words agree,
  // rather than splitting unrelated or manually corrected captions.
  scriptSentences.forEach((offset, i) => {
    const index = alignedBreaks[script.breaks.length + i];
    if (index === undefined || index <= 0 || index >= words.length) return;
    const matches = (scriptIndex: number, spokenIndex: number) => {
      const authored = normalizedWord(script.words[scriptIndex] ?? "");
      return !!authored && authored === normalizedWord(words[spokenIndex]?.text ?? "");
    };
    if (matches(offset, index) && matches(offset - 1, index - 1)) {
      sentenceBoundaries.add(index);
    }
  });
  // Actual joined recording times are authoritative. If the caption cue spans
  // a handoff, script alignment can identify the correct word within that cue
  // even when its interpolated timestamp is a fraction of a second early.
  const indices = handoffs.length ? handoffs.map((time,i) => {
    const match = handoffs.length === aligned.length ? aligned[i] : undefined;
    const matchedWord = match === undefined ? undefined : words[match];
    const spanningCue = corrected.find(cue => cue.start < time - .001 && cue.end > time + .001);
    // When the handoff falls in silence or at the beginning of a cue,
    // use that next cue's first word, even if script alignment disagrees.
    if (spanningCue && matchedWord &&
        matchedWord.start >= spanningCue.start && matchedWord.start < spanningCue.end &&
        matchedWord.start >= time - .25 && matchedWord.start <= time + 1) return match!;
    return words.findIndex(word => word.start >= time - .001);
  }) : aligned;
  const boundaries = new Set(indices.filter(index => index > 0 && index < words.length));
  if (script.firstName && words[0]) words[0].speakerName = script.firstName;
  // Only label identifiable turns. An unmatched or collapsed legacy handoff
  // must not shift later names onto the wrong person's recording.
  if (indices.length === script.turnNames.length) {
    indices.forEach((index, i) => {
      const speakerName = script.turnNames[i];
      if (speakerName && boundaries.has(index) && indices.indexOf(index) === indices.lastIndexOf(index)) {
        words[index]!.speakerName = speakerName;
      }
    });
  }

  return groupSentences(words, new Set([...boundaries, ...sentenceBoundaries]));
}

/** A seek, pause, or buffering state is always derived from the voice clock. */
export function letterAtTime(letter: LetterWord[][], time: number, finished = false): LetterWord[][] {
  if (!Number.isFinite(time) || time < 0) return [];
  if (finished) return letter;
  return letter.map(passage => passage.filter(word => word.start <= time + 0.001))
    .filter(passage => passage.length > 0);
}

/** A continuous left-to-right reveal, bounded by the original spoken word.
 *  It finishes within the authored interval and never advances on a pause. */
export function letterWordRevealAtTime(word: LetterWord, time: number): number {
  if (!Number.isFinite(time)) return 0;
  const duration = Math.min(.24, Math.max(.001, word.end - word.start));
  return Math.min(1, Math.max(0, (time - word.start) / duration));
}
