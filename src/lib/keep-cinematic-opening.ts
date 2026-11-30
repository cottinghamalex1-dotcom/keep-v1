import { keepOpeningLeadSeconds, KEEP_OPENING_PHOTO_FADE_SECONDS } from "@/lib/keep-opening-timing";
import { cameraMotion, sceneDuration, LEGACY_KEEP_MUSIC_TAIL_SECONDS, type FilmMoment } from "../../supabase/functions/keep-render/composition";
import { KEEP_MUSIC_TAIL_SECONDS } from "@/lib/keep-audio";

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (value: number) => { const t = clamp(value); return t * t * (3 - 2 * t); };
const between = (time: number, start: number, end: number) => smooth((time - start) / Math.max(.01, end - start));

/** Keep the reveal on the narration's own clock, including legacy exports
 * whose music-only lead was shorter. Never shift or skip the spoken audio. */
export function renderedOpeningLead(message: string | undefined, narration: number, duration: number) {
  const expected = keepOpeningLeadSeconds(message, true);
  const candidates = [KEEP_MUSIC_TAIL_SECONDS, LEGACY_KEEP_MUSIC_TAIL_SECONDS]
    .map(tail => duration - narration - tail)
    .filter(value => Number.isFinite(value) && value >= 2.5 && value <= 14.1);
  return candidates.sort((a,b)=>Math.abs(a-expected)-Math.abs(b-expected))[0] ?? expected;
}

/** The original cover moves through three distinct beats. The name survives
 * the invitation fade, then leaves with the dedication; the veil/film transition
 * happens afterward so the first spoken caption is never covered by intro text. */
export function cinematicOpeningFrame(seconds: number, lead: number, message: string | undefined) {
  const words = (message ?? "").trim().split(/\s+/).filter(Boolean);
  const short = lead < 5;
  // Let the card identity and invitation fade in place before the name moves.
  // Begin the message only after the name has settled.
  const invitationEnd = short ? .22 : .55;
  const introductionEnd = short ? .46 : 1.3;
  const wordStart = short ? .48 : 1.3;
  const textExitStart = Math.max(wordStart + .25, lead - (short ? 1.15 : 2.5));
  const textExitEnd = lead - (short ? .68 : 1.4);
  // Keep the whole phrase in its final arrangement while each word emerges,
  // reserving a quiet reading beat before the name and words fade together.
  const wordStep = short ? 0 : Math.min(.22, Math.max(.055, (textExitStart - wordStart - 1.65 - .36) / Math.max(1, words.length - 1)));
  const textFade = between(seconds, textExitStart, textExitEnd);
  const invitationFade = between(seconds, 0, invitationEnd);
  const nameLift = between(seconds, invitationEnd, introductionEnd);
  const veilLift = between(seconds, textExitEnd, lead - (short ? .05 : .12));
  // The existing rendered title is gone ~1.5s before narration. Dissolve
  // onto its emerging photography only after the dedication is fully gone.
  // The overlay is completely gone at voice/caption onset, not afterward.
  const dissolve = between(seconds, Math.max(textExitEnd, lead - (short ? .45 : 1.12)), lead);
  return {
    words,
    invitationOpacity: 1 - invitationFade,
    eyebrowOpacity: 1 - invitationFade,
    detailsOpacity: 1 - invitationFade,
    nameOpacity: 1 - textFade,
    nameLift,
    quoteOpacity: 1 - textFade,
    veil: 1 - veilLift,
    coverOpacity: 1 - dissolve,
    wordOpacity: words.map((_, i) => between(seconds, wordStart + i * wordStep, wordStart + i * wordStep + (short ? .15 : .36))),
    finished: seconds >= lead,
  };
}

export type OpeningCoverCamera = {
  objectPosition: string;
  transformOrigin: string;
  transform: string;
};

/** The cover is the opening camera, not a new centered crop. When it is the
 * film's first shot, follow the identical narration-scaled camera tween used
 * by both Shotstack and the live player, including the 1.5s photo lead-in.
 * A separately selected cover keeps its own framing and dissolves to shot 1. */
export function openingCoverCamera(
  moments: readonly FilmMoment[],
  index: number,
  seconds: number,
  lead: number,
  narrationDuration?: number,
): OpeningCoverCamera | undefined {
  const item = moments[index];
  if (!item) return undefined;
  const cam = cameraMotion(item, index);
  const photoLead = KEEP_OPENING_PHOTO_FADE_SECONDS;
  const elapsed = Math.max(0, seconds - (lead - photoLead));
  const fraction = index === 0
    ? clamp(elapsed / Math.max(.1, sceneDuration(moments, 0, narrationDuration) + photoLead))
    : 0;
  const scale = cam.from + (cam.to - cam.from) * fraction;
  const shift = cam.shift[0] + (cam.shift[1] - cam.shift[0]) * fraction;
  const position = `${cam.focusX}% ${cam.focusY}%`;
  return {
    objectPosition: position,
    transformOrigin: position,
    transform: `translateX(${shift}%) scale(${scale})`,
  };
}
