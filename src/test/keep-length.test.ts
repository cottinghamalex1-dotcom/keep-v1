import { expect, it } from "vitest";
import { countKeepWords, estimateKeepFilmSeconds, formatKeepTime, getKeepLengthFeedback, KEEP_TARGET_MIN_WORDS, KEEP_TARGET_MAX_WORDS, KEEP_TARGET_LENGTH, keepMomentGuide, keepContributorWordGuide, keepLengthPolicy } from "@/lib/keep-length";
it("scales the spoken target across one to ten contributors", () => {
  expect(Array.from({length:10},(_,i)=>keepLengthPolicy(i+1).targetSeconds)).toEqual([120,120,140,160,180,210,240,270,300,330]);
  expect(keepLengthPolicy(1).minSeconds).toBe(105);
  expect(keepLengthPolicy(5).speakingGuide).toBe("30–40 seconds");
  expect(keepLengthPolicy(0)).toEqual(keepLengthPolicy(1));
  expect(keepLengthPolicy(NaN)).toEqual(keepLengthPolicy(1));
  expect(keepLengthPolicy()).toEqual(keepLengthPolicy(1));
});
it("provides flexible word guidance for every speaker",()=>{
  expect(Array.from({length:6},(_,i)=>keepContributorWordGuide(i+1))).toEqual([{min:200,max:250},{min:105,max:125},{min:80,max:95},{min:70,max:85},{min:65,max:75},{min:60,max:75}]);
  expect(KEEP_TARGET_LENGTH).toBe("1:45–2:00");
  expect(KEEP_TARGET_MIN_WORDS).toBe(200);
  expect(KEEP_TARGET_MAX_WORDS).toBe(250);
  expect(formatKeepTime(estimateKeepFilmSeconds(225))).toBe("2:00");
});
it("counts words and never blocks longer messages",()=>{
  expect(countKeepWords("   Hey, Hannah.\n\nI love you   so much. ")).toBe(7);
  expect(countKeepWords("")).toBe(0);
  expect(getKeepLengthFeedback(0)).toMatch(/no required length/i);
  expect(getKeepLengthFeedback(180)).toMatch(/shorter Keep/i);
  expect(getKeepLengthFeedback(225)).toMatch(/sweet spot/i);
  expect(getKeepLengthFeedback(530)).toMatch(/longer/i);
});
it("uses the group target before recording and actual duration afterwards",()=>{
  expect(keepMomentGuide()).toEqual({min:23,max:38,ideal:28});
  expect(keepMomentGuide(undefined,5)).toEqual({min:36,max:60,ideal:45});
  expect(keepMomentGuide(225,5)).toEqual({min:45,max:75,ideal:56});
  expect(keepMomentGuide(60,5)).toEqual({min:12,max:20,ideal:15});
});
