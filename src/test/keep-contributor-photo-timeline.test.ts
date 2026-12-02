import { describe, expect, it } from "vitest";
import type { KeepProject, MediaItem } from "../lib/keep-project";
import { alignContributorMoments, prepareKeepStory } from "../lib/keep-story-layout";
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
});
