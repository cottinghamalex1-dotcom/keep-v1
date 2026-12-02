import { describe, expect, it } from "vitest";
import type { KeepProject, MediaItem } from "../lib/keep-project";
import { alignContributorMoments, contributorStoryLayout, personalStoryMoments, prepareKeepStory, preserveUnusedContributorMoments } from "../lib/keep-story-layout";
import { composeSelfieStory } from "../lib/keep-selfie-story";
import { sceneBoundary } from "../lib/keep-film-timing";

const moment = (id: string, contributorId?: string): MediaItem => ({id, contributorId, kind:"image",source:"upload",url:"blob:"+id});
const project = (patch: Partial<KeepProject> = {}): KeepProject => ({
  voiceMode:"together", voiceRecordingLocation:"remote", contributors:[{id:"a",name:"Alex"},{id:"b",name:"Mark"},{id:"c",name:"Diane"}],
  messageParagraphs:["one","two","three"], paragraphSpeakers:["a","b","c"], memories:[],
  finalVoiceRecording:{durationSec:100,demo:false,speakerHandoffs:[40,65]},...patch
} as KeepProject);

describe("contributor photo alignment", () => {
  it("groups out-of-order uploads by the actual unequal voice sections, not photo count", () => {
    const media=[moment("c1","c"),moment("a1"),moment("b1","b"),moment("a2","a"),moment("c2","c"),moment("c3","c")];
    const result=alignContributorMoments(project(),media)!;
    expect(result.map(m=>m.id)).toEqual(["a1","a2","b1","c1","c2","c3"]);
    expect(sceneBoundary(result,1,100)).toBeCloseTo(40);
    expect(sceneBoundary(result,2,100)).toBeCloseTo(65);
    expect(sceneBoundary(result,5,100)).toBeCloseTo(100);
  });
  it("uses shared media or a neutral scene instead of another speaker's photos", () => {
    const result=alignContributorMoments(project(),[moment("a1","a"),moment("shared","")])!;
    expect(result[0]!.id).toBe("a1");
    expect(result.slice(1).some(m=>m.source==="text")).toBe(true);
    expect(result.map(m=>m.displayDurationSec).reduce<number>((a,b)=>a+(b??0),0)).toBeCloseTo(100);
  });
  it("handles a returning speaker without duplicating or dropping assets", () => {
    const p=project({paragraphSpeakers:["a","b","a"]});
    const result=alignContributorMoments(p,[moment("a1","a"),moment("a2","a"),moment("b1","b")])!;
    expect(result.map(m=>m.id)).toEqual(["a1","b1","a2"]);
    expect(sceneBoundary(result,0,100)).toBeCloseTo(40);
    expect(sceneBoundary(result,1,100)).toBeCloseTo(65);
  });
  it("does not change solo, unreliable handoffs or explicitly chosen selfie presentation", () => {
    const media=[moment("a1","a")];
    expect(alignContributorMoments(project({voiceMode:"solo"}),media)).toBeUndefined();
    expect(alignContributorMoments(project({finalVoiceRecording:{durationSec:100,demo:false,speakerHandoffs:[50]}}),media)).toBeUndefined();
    expect(alignContributorMoments(project({selfiePresentation:"full",selfieVideos:[moment("selfie")]}),media)).toBeUndefined();
  });
  it("builds aligned first-time stories and leaves prepared manual ordering intact", () => {
    const media=[moment("c","c"),moment("b","b"),moment("a","a")];
    const p=project({memories:media});
    expect(prepareKeepStory(p,media,"memories").memories?.map(m=>m.id)).toEqual(["a","b","c"]);
    expect(prepareKeepStory({...p,creativePrepared:true},media,"memories")).toEqual({});
  });
  it("uses the first photos that fit and never compresses a contributor below three seconds", () => {
    const p=project({finalVoiceRecording:{durationSec:24,demo:false,speakerHandoffs:[10,16]}});
    const alex=Array.from({length:15},(_,i)=>moment("a"+i,"a"));
    const mark=Array.from({length:5},(_,i)=>moment("b"+i,"b"));
    const diana=[moment("c0","c")];
    const result=alignContributorMoments(p,[...alex,...mark,...diana])!;
    expect(result.map(m=>m.id)).toEqual(["a0","a1","a2","b0","b1","c0"]);
    expect(result.every(m=>m.displayDurationSec!>=3)).toBe(true);
    expect(result.at(-1)!.displayDurationSec).toBe(8);
    expect(sceneBoundary(result,2,24)).toBeCloseTo(10);
    expect(sceneBoundary(result,4,24)).toBeCloseTo(16);
    expect(sceneBoundary(result,5,24)).toBeCloseTo(24);
  });
  it("does not flash a photo or borrow a different contributor's photo in very short voice sections", () => {
    const p=project({finalVoiceRecording:{durationSec:20,demo:false,speakerHandoffs:[2,8]}});
    const result=alignContributorMoments(p,[moment("a0","a"),moment("b0","b"),moment("c0","c")])!;
    expect(result[0]!.source).toBe("text");
    expect(result[0]!.displayDurationSec).toBe(2);
    expect(result.slice(1).map(m=>m.id)).toEqual(["b0","c0"]);
  });
  it("reserves a selected video window while keeping photos at three seconds or longer", () => {
    const p=project({finalVoiceRecording:{durationSec:25,demo:false,speakerHandoffs:[10,16]}});
    const video:MediaItem={...moment("video","a"),kind:"video",videoStartSec:2,videoEndSec:6,videoDurationSec:12};
    const result=alignContributorMoments(p,[moment("a0","a"),moment("a1","a"),moment("a2","a"),video,moment("b","b"),moment("c","c")])!;
    expect(result.map(m=>m.id)).toEqual(["a0","a1","video","b","c"]);
    expect(result[0]!.displayDurationSec).toBe(3);
    expect(result[2]!.displayDurationSec).toBe(4);
    expect(sceneBoundary(result,2,25)).toBeCloseTo(10);
  });
  it("retains omitted originals without silently reinserting them into the film", () => {
    const p=project({finalVoiceRecording:{durationSec:12,demo:false,speakerHandoffs:[6,9]}});
    const media=[moment("a0","a"),moment("a1","a"),moment("a2","a"),moment("b","b"),moment("c","c")];
    const layout=contributorStoryLayout(p,media)!;
    expect(layout.memories.map(m=>m.id)).toEqual(["a0","a1","b","c"]);
    expect(layout.selfieBaseMedia.find(m=>m.id==="a2")?.excludedFromAutoFilm).toBe(true);
    const draft={...p,...layout,creativePrepared:true};
    expect(personalStoryMoments(draft)).toHaveLength(5);
    expect(prepareKeepStory(draft,personalStoryMoments(draft),"memories")).toEqual({});
    expect(composeSelfieStory(layout.selfieBaseMedia,[],12).map(m=>m.id)).toEqual(["a0","a1","b","c"]);
    expect(preserveUnusedContributorMoments(draft,[...layout.memories].reverse()).at(-1)?.id).toBe("a2");
    const longer=contributorStoryLayout({...draft,finalVoiceRecording:{durationSec:15,demo:false,speakerHandoffs:[9,12]}},personalStoryMoments(draft))!;
    expect(longer.memories.find(m=>m.id==="a2")?.excludedFromAutoFilm).toBeUndefined();
    expect(longer.memories.map(m=>m.id)).toEqual(["a0","a1","a2","b","c"]);
  });
});
