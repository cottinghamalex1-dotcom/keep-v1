/** Keep's preferred spoken length is a flexible guideline, never a limit. */
// Most creators read their words briskly; a cautious estimate is more useful
// than promising a longer finished recording. Actual timing comes from the audio.
import { narrationBudget } from "./keep-tier-limits";
import type { KeepTier } from "./keep-pricing";
import { keepOpeningLeadSeconds, KEEP_MUSIC_TAIL_SECONDS } from "../../supabase/functions/keep-render/composition";
import { keepLengthPolicy, KEEP_WORDS_PER_MINUTE, KEEP_TARGET_LENGTH, KEEP_ESTIMATED_FILM_OVERHEAD_SECONDS } from "../../supabase/functions/keep-ai/length-policy";
export * from "../../supabase/functions/keep-ai/length-policy";

export const KEEP_PHOTO_MIN_SECONDS = 5;
export const KEEP_PHOTO_MAX_SECONDS = 10;
export const KEEP_PHOTO_PACE = `${KEEP_PHOTO_MIN_SECONDS}–${KEEP_PHOTO_MAX_SECONDS} seconds`;

/** Match the guide to actual narration when available; otherwise use the middle of the target. */
export function keepMomentGuide(seconds?: number, contributorCount = 1, tier: KeepTier | null = null, opening?: string) {
  const policy = keepLengthPolicy(contributorCount);
  const recommended = seconds && Number.isFinite(seconds) && seconds > 0
    ? seconds
    : (policy.minSeconds + policy.targetSeconds) / 2 - (policy.people === 1 ? KEEP_ESTIMATED_FILM_OVERHEAD_SECONDS : 0);
  const duration = Math.min(recommended, narrationBudget(tier, opening));
  const min = Math.max(1, Math.ceil(duration / KEEP_PHOTO_MAX_SECONDS));
  const max = Math.max(min, Math.floor(duration / KEEP_PHOTO_MIN_SECONDS));
  const ideal = Math.max(min, Math.min(max, Math.round(duration / ((KEEP_PHOTO_MIN_SECONDS + KEEP_PHOTO_MAX_SECONDS) / 2))));
  const perPersonMin = Math.max(1, Math.ceil(min / policy.people));
  const perPersonMax = Math.max(perPersonMin, Math.floor(max / policy.people));
  return { min, max, ideal, perPerson: { min: perPersonMin, max: perPersonMax } };
}

export function countKeepWords(text: string): number {
  return (text.trim().match(/\S+/gu) ?? []).length;
}

export function estimateKeepSeconds(wordCount: number): number {
  return Math.round(Math.max(0, wordCount) * 60 / KEEP_WORDS_PER_MINUTE);
}

/** Estimate the completed film, including the opening and ending, not just narration. */
export function estimateKeepFilmSeconds(wordCount: number, opening?: string): number {
  const overhead = opening === undefined
    ? KEEP_ESTIMATED_FILM_OVERHEAD_SECONDS
    : keepOpeningLeadSeconds(opening.trim().slice(0, 160), true) + KEEP_MUSIC_TAIL_SECONDS;
  return wordCount > 0 ? wordCount * 60 / KEEP_WORDS_PER_MINUTE + overhead : 0;
}

export function formatKeepTime(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

export function getKeepLengthFeedback(wordCount: number, contributorCount = 1): string {
  const policy = keepLengthPolicy(contributorCount);
  if (!wordCount) return "Start with what matters most. There is no required length.";
  if (wordCount < policy.minWords) return "A shorter Keep can be just as meaningful. Consider adding another specific memory or what this person means to you.";
  if (wordCount > policy.maxWords) return "A little longer than the sweet spot. Trim if you'd like—or keep every word.";
  return policy.people === 1 ? `Right in the sweet spot for a ${KEEP_TARGET_LENGTH} Keep.` : "Right in the sweet spot for a heartfelt group Keep.";
}
