import { expect, it } from "vitest";
import { countKeepWords, estimateKeepSeconds, estimateKeepFilmSeconds, formatKeepTime, getKeepLengthFeedback, KEEP_TARGET_MIN_WORDS, KEEP_TARGET_MAX_WORDS, KEEP_TARGET_LENGTH, keepMomentGuide, keepContributorWordGuide, keepLengthPolicy, KEEP_WORDS_PER_MINUTE, KEEP_BASIC_MAX_WORDS } from "@/lib/keep-length";
it("scales the spoken target across one to ten contributors", () => {
  expect(Array.from({length:10},(_,i)=>keepLengthPolicy(i+1).targetSeconds)).toEqual([120,120,140,160,180,210,240,270,300,330]);
  expect(keepLengthPolicy(1).minSeconds).toBe(105);
  expect(keepLengthPolicy(5).speakingGuide).toBe("30–40 seconds");
  expect(keepLengthPolicy(0)).toEqual(keepLengthPolicy(1));
  expect(keepLengthPolicy(NaN)).toEqual(keepLengthPolicy(1));
  expect(keepLengthPolicy()).toEqual(keepLengthPolicy(1));
});
it("provides flexible word guidance for every speaker",()=>{
  expect(Array.from({length:6},(_,i)=>keepContributorWordGuide(i+1))).toEqual([{min:305,max:350},{min:185,max:215},{min:140,max:170},{min:115,max:150},{min:105,max:135},{min:100,max:135}]);
  expect(KEEP_TARGET_LENGTH).toBe("1:45–2:00");
  expect(KEEP_TARGET_MIN_WORDS).toBe(305);
  expect(KEEP_TARGET_MAX_WORDS).toBe(350);
  expect(formatKeepTime(estimateKeepFilmSeconds(335))).toBe("1:55");
});
it("counts words and never blocks longer messages",()=>{
  expect(countKeepWords("   Hey, Hannah.\n\nI love you   so much. ")).toBe(7);
  expect(countKeepWords("")).toBe(0);
  expect(getKeepLengthFeedback(0)).toMatch(/no required length/i);
  expect(getKeepLengthFeedback(180)).toMatch(/shorter Keep/i);
  expect(getKeepLengthFeedback(335)).toMatch(/sweet spot/i);
  expect(getKeepLengthFeedback(530)).toMatch(/longer/i);
});
it("uses the group target before recording and actual duration afterwards",()=>{
  expect(keepMomentGuide()).toEqual({min:10,max:19,ideal:13,perPerson:{min:10,max:19}});
  expect(keepMomentGuide(undefined,5)).toEqual({min:18,max:36,ideal:24,perPerson:{min:4,max:7}});
  expect(keepMomentGuide(225,5)).toEqual({min:23,max:45,ideal:30,perPerson:{min:5,max:9}});
  expect(keepMomentGuide(60,5)).toEqual({min:6,max:12,ideal:8,perPerson:{min:2,max:2}});
});

it("calibrates to recorded speaking pace and includes actual dedication and ending", () => {
  expect(KEEP_WORDS_PER_MINUTE).toBe(200);
  expect(estimateKeepSeconds(300)).toBe(90);
  expect(formatKeepTime(estimateKeepFilmSeconds(300))).toBe("1:44");
  expect(formatKeepTime(estimateKeepFilmSeconds(285))).toBe("1:40");
  expect(estimateKeepFilmSeconds(300, "a".repeat(160))).toBeCloseTo(108.153846);
  expect(estimateKeepFilmSeconds(300, "")).toBe(104);
  expect(estimateKeepFilmSeconds(0)).toBe(0);
  expect(estimateKeepFilmSeconds(KEEP_BASIC_MAX_WORDS, "a".repeat(160))).toBeLessThanOrEqual(60);
  expect(estimateKeepFilmSeconds(KEEP_TARGET_MIN_WORDS)).toBeGreaterThanOrEqual(105);
  expect(estimateKeepFilmSeconds(KEEP_TARGET_MAX_WORDS)).toBeLessThanOrEqual(120);
});

it("recommends a photo every 5–10 seconds and divides the same range among contributors", () => {
  expect(keepMomentGuide(90)).toMatchObject({min:9,max:18,ideal:12});
  expect(keepMomentGuide(90,2).perPerson).toEqual({min:5,max:9});
  expect(keepMomentGuide(90,3).perPerson).toEqual({min:3,max:6});
  expect(keepMomentGuide(90,4).perPerson).toEqual({min:3,max:4});
  expect(keepMomentGuide(91)).toMatchObject({min:10,max:18});
  expect(keepMomentGuide(3)).toMatchObject({min:1,max:1,ideal:1});
});

it("keeps Basic and Signature photo suggestions within the narration budget without imposing a photo limit", () => {
  const basicDefault = keepMomentGuide(undefined, 1, "basic");
  expect(basicDefault).toMatchObject({min:5,max:9,ideal:6});
  expect(keepMomentGuide(500, 1, "basic")).toEqual(basicDefault);
  expect(keepMomentGuide(500, 2, "signature").max).toBe(33);
  expect(keepMomentGuide(500, 7, "deluxe").max).toBe(100);
});
