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

export type LetterWord = { text: string; start: number; end: number };

/**
 * Build one continuous letter from the original timed speech. A caption cue
 * may cover a phrase rather than individual words; distribute its words
 * within that measured interval without borrowing time from adjacent cues.
 * Legacy Keeps without cues use a word-weighted estimate of the saved text.
 */
export function makeTimedLetter(cues: CaptionCue[], paragraphs: string[], duration: number): LetterWord[][] {
  const seconds = Math.max(1, Number.isFinite(duration) ? duration : 150);
  const corrected = recoverCaptionTiming([], cues, seconds).cues
    .filter(cue => cue.text?.trim() && Number.isFinite(cue.start) && Number.isFinite(cue.end) && cue.end > cue.start);
  const split = (text: string) => text.trim().split(/\s+/u).filter(Boolean);
  const timed = (words: string[], start: number, end: number) => words.map((text, index) => ({
    text,
    start: start + (end - start) * index / words.length,
    end: start + (end - start) * (index + 1) / words.length,
  }));

  if (!corrected.length) {
    const groups = paragraphs.map(split).filter(words => words.length);
    const total = groups.reduce((sum, words) => sum + words.length, 0);
    let count = 0;
    return groups.map(words => {
      const start = count / total * seconds;
      count += words.length;
      return timed(words, start, count / total * seconds);
    });
  }

  const letter: LetterWord[][] = [];
  let passage: LetterWord[] = [];
  for (const cue of corrected) {
    const start = Math.max(0, Math.min(seconds, cue.start));
    const end = Math.max(start, Math.min(seconds, cue.end));
    for (const word of timed(split(cue.text), start, end)) {
      passage.push(word);
      if (passage.length >= 38 || (passage.length >= 15 && /[.!?]["'”’)]?$/u.test(word.text))) {
        letter.push(passage);
        passage = [];
      }
    }
  }
  if (passage.length) letter.push(passage);
  return letter;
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
