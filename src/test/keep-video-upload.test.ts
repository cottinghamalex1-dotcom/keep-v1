import { expect, it } from "vitest";
import { checkKeepVideo, KEEP_VIDEO_MAX_BYTES, KEEP_VIDEO_MAX_SECONDS, KEEP_VIDEO_RECOMMENDED_SECONDS, remainingKeepVideos, needsKeepVideoTrim } from "@/lib/keep-video-upload";

it("accepts longer source videos for non-destructive trimming", () => {
  expect(checkKeepVideo(7 * 1024 * 1024, 3)).toBeNull();
  expect(checkKeepVideo(KEEP_VIDEO_MAX_BYTES, 10)).toBeNull();
  expect(checkKeepVideo(6 * 1024 * 1024, 120)).toBeNull();
  expect(KEEP_VIDEO_RECOMMENDED_SECONDS).toBe(3);
  expect(KEEP_VIDEO_MAX_SECONDS).toBe(5);
});
it("retains the source size and readable metadata safeguards", () => {
  expect(checkKeepVideo(KEEP_VIDEO_MAX_BYTES + 1, 8)).toMatch(/100 MB/i);
  expect(checkKeepVideo(4 * 1024 * 1024, Number.NaN)).toMatch(/length/i);
});
it("requires longer clips to be trimmed to 3–5 seconds, not short clips or synced selfies", () => {
  expect(needsKeepVideoTrim({kind:"video",videoDurationSec:120})).toBe(true);
  expect(needsKeepVideoTrim({kind:"video",videoDurationSec:120,videoStartSec:92,videoEndSec:96})).toBe(false);
  expect(needsKeepVideoTrim({kind:"video",videoDurationSec:120,videoStartSec:92,videoEndSec:98})).toBe(true);
  expect(needsKeepVideoTrim({kind:"video",videoDurationSec:120,videoStartSec:92,videoEndSec:94})).toBe(true);
  expect(needsKeepVideoTrim({kind:"video",videoDurationSec:2})).toBe(false);
  expect(needsKeepVideoTrim({kind:"video",isSelfie:true,videoDurationSec:120})).toBe(false);
});
it("limits ordinary videos to five, ignoring photos and synced selfie narration", () => {
  expect(remainingKeepVideos([{kind:"image"},{kind:"video",isSelfie:true}])).toBe(5);
  expect(remainingKeepVideos(Array.from({length:4},()=>({kind:"video"})))).toBe(1);
  expect(remainingKeepVideos(Array.from({length:5},()=>({kind:"video"})))).toBe(0);
});
