import { describe, expect, it } from "vitest";
import { videoWindow } from "../../supabase/functions/keep-render/video-window";
import { spreadMemories } from "@/lib/keep-story-layout";
import { updateMomentTrim } from "@/lib/keep-framing";
import { newProject, type MediaItem } from "@/lib/keep-project";
const video:MediaItem={id:"v",kind:"video",source:"upload",url:"blob:video",displayDurationSec:15};
const photo:MediaItem={id:"p",kind:"image",source:"upload",url:"blob:photo"};
describe("non-destructive trim",()=>{
 it("bounds selections by actual source duration",()=>{
  expect(videoWindow({videoStartSec:5,videoEndSec:9},15)).toEqual({start:5,end:9,length:4});
  expect(videoWindow({},15)).toEqual({start:0,end:15,length:15});
  expect(videoWindow({videoStartSec:14.99,videoEndSec:17},15)).toEqual({start:14.5,end:15,length:.5});
 });
 it("preserves crop, source and other moments and assigns remaining narration time to photos",()=>{
  const project={...newProject(),memories:[video,photo],selfieBaseMedia:[video,photo]};
  const trimmed=updateMomentTrim(project,"v",{videoStartSec:5,videoEndSec:9,videoDurationSec:15,displayDurationSec:4});
  expect(trimmed.memories[0]).toMatchObject({url:video.url,videoStartSec:5,videoEndSec:9,displayDurationSec:4});
  expect(trimmed.selfieBaseMedia).toEqual(trimmed.memories);
  expect(trimmed.memories[1]).toBe(photo);
  const film=spreadMemories(trimmed.memories,20);
  expect(film.map(m=>m.displayDurationSec)).toEqual([4,16]);
 });
});
