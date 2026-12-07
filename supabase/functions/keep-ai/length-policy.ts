/** Shared recommendation for finished films, never a recording limit. */
export const KEEP_TARGET_MIN_SECONDS = 105;
export const KEEP_TARGET_MAX_SECONDS = 120;
export const KEEP_TARGET_LENGTH = "1:45–2:00";
// Calibrated December 2026 against seven completed Keep recordings (median 198 WPM).
// This is effective spoken pace, including natural pauses, not a speed to aim for.
export const KEEP_WORDS_PER_MINUTE = 200;
// Minimum cinematic dedication (7.5s) + closing music (6.5s).
// The client uses the actual dedication length when it is known.
export const KEEP_ESTIMATED_FILM_OVERHEAD_SECONDS = 14;
const wordsForSeconds = (seconds: number) => seconds * KEEP_WORDS_PER_MINUTE / 60;
const roundWords = (words: number) => Math.round(words / 5) * 5;
export const KEEP_TARGET_MIN_WORDS = Math.ceil(wordsForSeconds(KEEP_TARGET_MIN_SECONDS - KEEP_ESTIMATED_FILM_OVERHEAD_SECONDS) / 5) * 5;
export const KEEP_TARGET_MAX_WORDS = Math.floor(wordsForSeconds(KEEP_TARGET_MAX_SECONDS - KEEP_ESTIMATED_FILM_OVERHEAD_SECONDS) / 5) * 5;
export const KEEP_IDEAL_REVISION_ACTION = "Make it the ideal length";
export const KEEP_IDEAL_MIN_WORDS = roundWords(KEEP_TARGET_MIN_WORDS + (KEEP_TARGET_MAX_WORDS - KEEP_TARGET_MIN_WORDS) / 3);
export const KEEP_IDEAL_AIM_WORDS = roundWords((KEEP_IDEAL_MIN_WORDS + KEEP_TARGET_MAX_WORDS) / 2);
export const KEEP_TARGET_WORD_RANGE = `${KEEP_TARGET_MIN_WORDS}–${KEEP_TARGET_MAX_WORDS}`;
// Leave room even for the longest cinematic dedication (14s) and 6.5s music tail.
export const KEEP_BASIC_MIN_WORDS = 115;
export const KEEP_BASIC_MAX_WORDS = Math.floor(wordsForSeconds(60 - 14 - 6.5) / 5) * 5;
export const KEEP_BASIC_WORD_RANGE = `${KEEP_BASIC_MIN_WORDS}–${KEEP_BASIC_MAX_WORDS}`;
export function keepContributorCount(count?: number) {
  return Math.max(1, Math.floor(Number.isFinite(count) ? count! : 1));
}
const format = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
export function keepLengthPolicy(count?: number) {
  const people = keepContributorCount(count);
  const targetSeconds = people === 1 ? KEEP_TARGET_MAX_SECONDS : people === 2 ? 120 : people <= 5 ? 120 + (people - 2) * 20 : 180 + (people - 5) * 30;
  // Existing group targets refer to narration; single-voice targets are finished films.
  // Each group member gets a flexible share of about five seconds either side of the target.
  const perPersonSeconds = targetSeconds / people;
  const [min, max] = people === 1 ? [KEEP_TARGET_MIN_WORDS, KEEP_TARGET_MAX_WORDS] : [
    roundWords(wordsForSeconds(perPersonSeconds - 5)),
    roundWords(wordsForSeconds(perPersonSeconds + 5)),
  ];
  const targetLength = people === 1 ? KEEP_TARGET_LENGTH : format(targetSeconds);
  const speakingGuide = people === 1 ? "about 1:30–1:45" : people === 2 ? "about 1 minute" : people === 3 ? "45–50 seconds" : people === 4 ? "about 40 seconds" : "30–40 seconds";
  return { people, targetSeconds, minSeconds: people === 1 ? KEEP_TARGET_MIN_SECONDS : targetSeconds, targetLength, speakingGuide, minWords: min * people, maxWords: max * people, perPerson: {min,max} };
}
export function keepContributorWordGuide(contributorCount: number) {
  return keepLengthPolicy(contributorCount).perPerson;
}
