/** Shared between the app and the edge function. A recommendation, not a recording limit. */
export const KEEP_TARGET_MIN_SECONDS = 90;
export const KEEP_TARGET_MAX_SECONDS = 120;
export const KEEP_TARGET_LENGTH = "1:30–2:00";
export const KEEP_WORDS_PER_MINUTE = 195;
export const KEEP_TARGET_MIN_WORDS = 300;
export const KEEP_TARGET_MAX_WORDS = 390;
export const KEEP_TARGET_WORD_RANGE = `${KEEP_TARGET_MIN_WORDS}–${KEEP_TARGET_MAX_WORDS}`;

/** An approximate equal share of the whole message, not a quota. */
export function keepContributorWordGuide(contributorCount: number) {
  const people = Math.max(1, Math.floor(Number.isFinite(contributorCount) ? contributorCount : 1));
  return {
    min: Math.ceil(KEEP_TARGET_MIN_WORDS / people),
    max: Math.ceil(KEEP_TARGET_MAX_WORDS / people),
  };
}
