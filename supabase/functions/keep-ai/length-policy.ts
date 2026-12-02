/** Shared recommendation for narration, never a recording limit. */
export const KEEP_TARGET_MIN_SECONDS = 105;
export const KEEP_TARGET_MAX_SECONDS = 120;
export const KEEP_TARGET_LENGTH = "1:45–2:00";
export const KEEP_WORDS_PER_MINUTE = 125;
export const KEEP_ESTIMATED_FILM_OVERHEAD_SECONDS = 12;
export const KEEP_TARGET_MIN_WORDS = 200;
export const KEEP_TARGET_MAX_WORDS = 250;
export const KEEP_IDEAL_REVISION_ACTION = "Make it the ideal length";
export const KEEP_IDEAL_MIN_WORDS = 220;
export const KEEP_IDEAL_AIM_WORDS = 235;
export const KEEP_TARGET_WORD_RANGE = `${KEEP_TARGET_MIN_WORDS}–${KEEP_TARGET_MAX_WORDS}`;
export function keepContributorCount(count?: number) {
  return Math.max(1, Math.floor(Number.isFinite(count) ? count! : 1));
}
const format = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
export function keepLengthPolicy(count?: number) {
  const people = keepContributorCount(count);
  const targetSeconds = people === 1 ? 120 : people === 2 ? 120 : people <= 5 ? 120 + (people - 2) * 20 : 180 + (people - 5) * 30;
  const [min, max] = people === 1 ? [200,250] : people === 2 ? [105,125] : people === 3 ? [80,95] : people === 4 ? [70,85] : people === 5 ? [65,75] : [60,75];
  const targetLength = people === 1 ? KEEP_TARGET_LENGTH : format(targetSeconds);
  const speakingGuide = people === 1 ? "1:45–2:00" : people === 2 ? "about 1 minute" : people === 3 ? "45–50 seconds" : people === 4 ? "about 40 seconds" : "30–40 seconds";
  return { people, targetSeconds, minSeconds: people === 1 ? 105 : targetSeconds, targetLength, speakingGuide, minWords: min * people, maxWords: max * people, perPerson: {min,max} };
}
export function keepContributorWordGuide(contributorCount: number) {
  return keepLengthPolicy(contributorCount).perPerson;
}
