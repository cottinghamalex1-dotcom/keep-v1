import { keepOpeningLeadSeconds } from "@/lib/keep-opening-timing";
import { KEEP_MUSIC_TAIL_SECONDS } from "@/lib/keep-audio";

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (value: number) => { const t = clamp(value); return t * t * (3 - 2 * t); };
const between = (time: number, start: number, end: number) => smooth((time - start) / Math.max(.01, end - start));

/** Keep the reveal on the narration's own clock, including legacy exports
 * whose music-only lead was shorter. Never shift or skip the spoken audio. */
export function renderedOpeningLead(message: string | undefined, narration: number, duration: number) {
  const expected = keepOpeningLeadSeconds(message, true);
  const measured = duration - narration - KEEP_MUSIC_TAIL_SECONDS;
  return Number.isFinite(measured) && measured >= 2.5 && measured <= 14.1 ? measured : expected;
}

export function cinematicOpeningFrame(seconds: number, lead: number, message: string | undefined) {
  const words = (message ?? "").trim().split(/\s+/).filter(Boolean);
  const short = lead < 5;
  const titleEnd = short ? .35 : .85;
  const wordStart = short ? .45 : 1.05;
  const fadeStart = Math.max(wordStart + .25, lead - (short ? .65 : 1.55));
  // Reveal in place, avoiding line reflow; leave a reading beat before the dissolve.
  const wordStep = short ? 0 : Math.min(.23, Math.max(.065, (fadeStart - wordStart - 2.1) / Math.max(1, words.length)));
  const textFade = between(seconds, fadeStart, Math.max(fadeStart + .25, lead - .6));
  const veil = 1 - between(seconds, fadeStart, lead);
  // Existing MP4s have a baked-in dark title card. Keep the cover opaque until
  // that title has disappeared and the first rendered photo is fully emerging.
  const dissolve = between(seconds, Math.max(0, lead - .35), lead + .45);
  return {
    words,
    titleOpacity: 1 - between(seconds, 0, titleEnd),
    eyebrowOpacity: words.length ? 1 - textFade : 1 - between(seconds, 0, titleEnd),
    eyebrowLift: between(seconds, 0, titleEnd),
    quoteOpacity: 1 - textFade,
    veil,
    coverOpacity: 1 - dissolve,
    wordOpacity: words.map((_, i) => between(seconds, wordStart + i * wordStep, wordStart + i * wordStep + (short ? .15 : .32))),
    finished: seconds >= lead + .45,
  };
}
