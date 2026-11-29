import { expect, it } from "vitest";
import { countKeepWords, estimateKeepFilmSeconds, formatKeepTime, getKeepLengthFeedback, KEEP_TARGET_MIN_WORDS, KEEP_TARGET_MAX_WORDS, KEEP_TARGET_MIN_SECONDS, KEEP_TARGET_MAX_SECONDS, KEEP_TARGET_LENGTH, keepMomentGuide, keepContributorWordGuide } from "@/lib/keep-length";

it("keeps the natural writing target in the 90–120 second window", () => {
  expect(KEEP_TARGET_MIN_WORDS).toBe(260);
  expect(KEEP_TARGET_MAX_WORDS).toBe(350);
  expect(formatKeepTime(estimateKeepFilmSeconds(260))).toBe("1:32");
  expect(formatKeepTime(estimateKeepFilmSeconds(350))).toBe("2:00");
  expect(formatKeepTime(estimateKeepFilmSeconds(305))).toBe("1:46");
});

it("counts words across multiline uploaded and edited text", () => {
  expect(countKeepWords("   Hey, Hannah.\n\nI love you   so much. ")).toBe(7);
  expect(countKeepWords("")).toBe(0);
  expect(countKeepWords("   \n\t  ")).toBe(0);
});

it("provides gentle guidance, never blocks out-of-range messages", () => {
  expect(getKeepLengthFeedback(0)).toMatch(/no required length/i);
  expect(getKeepLengthFeedback(180)).toMatch(/shorter Keep/i);
  expect(getKeepLengthFeedback(305)).toMatch(/sweet spot/i);
  expect(getKeepLengthFeedback(530)).toMatch(/longer/i);
});

it("keeps the transcript recommendation in the shared duration policy", () => {
  expect(KEEP_TARGET_LENGTH).toBe("1:30–2:00");
  expect(estimateKeepFilmSeconds(KEEP_TARGET_MIN_WORDS)).toBeGreaterThanOrEqual(KEEP_TARGET_MIN_SECONDS);
  expect(estimateKeepFilmSeconds(KEEP_TARGET_MAX_WORDS)).toBeLessThanOrEqual(KEEP_TARGET_MAX_SECONDS);
});

it("divides the whole transcript among the contributors, without imposing a minimum", () => {
  expect(keepContributorWordGuide(2)).toEqual({ min: 130, max: 175 });
  expect(keepContributorWordGuide(3)).toEqual({ min: 87, max: 117 });
  expect(keepContributorWordGuide(8)).toEqual({ min: 33, max: 44 });
});

it("suggests fewer moments by default while respecting actual short or long recordings", () => {
  expect(keepMomentGuide()).toEqual({min:19,max:31,ideal:23});
  expect(keepMomentGuide(90)).toEqual({min:18,max:30,ideal:23});
  expect(keepMomentGuide(120)).toEqual({min:24,max:40,ideal:30});
  expect(keepMomentGuide(60)).toEqual({min:12,max:20,ideal:15});
  expect(keepMomentGuide(180)).toEqual({min:36,max:60,ideal:45});
});
