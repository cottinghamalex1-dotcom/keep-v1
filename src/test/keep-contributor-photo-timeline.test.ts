import { describe, expect, it } from "vitest";
import type { KeepProject, MediaItem } from "../lib/keep-project";
import { assignStoryMoments, alignContributorMoments, contributorStoryLayout, personalStoryMoments, prepareKeepStory, preserveUnusedContributorMoments, stagePreparedMedia, insertStagedMedia } from "../lib/keep-story-layout";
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
  it("uses the first photos that fit and never compresses a contributor below four seconds", () => {
    const p=project({finalVoiceRecording:{durationSec:26,demo:false,speakerHandoffs:[10,18]}});
    const alex=Array.from({length:15},(_,i)=>moment("a"+i,"a"));
    const mark=Array.from({length:5},(_,i)=>moment("b"+i,"b"));
    const diana=[moment("c0","c")];
    const result=alignContributorMoments(p,[...alex,...mark,...diana])!;
    expect(result.map(m=>m.id)).toEqual(["a0","a1","b0","b1","c0"]);
    expect(result.every(m=>m.displayDurationSec!>=4)).toBe(true);
    expect(result.at(-1)!.displayDurationSec).toBe(8);
    expect(sceneBoundary(result,1,26)).toBeCloseTo(10);
    expect(sceneBoundary(result,3,26)).toBeCloseTo(18);
    expect(sceneBoundary(result,4,26)).toBeCloseTo(26);
  });
  it("does not flash a photo or borrow a different contributor's photo in very short voice sections", () => {
    const p=project({finalVoiceRecording:{durationSec:20,demo:false,speakerHandoffs:[3.5,8]}});
    const result=alignContributorMoments(p,[moment("a0","a"),moment("b0","b"),moment("c0","c")])!;
    expect(result[0]!.source).toBe("text");
    expect(result[0]!.displayDurationSec).toBe(3.5);
    expect(result.slice(1).map(m=>m.id)).toEqual(["b0","c0"]);
  });
  it("reserves a selected video window while keeping photos at four seconds or longer", () => {
    const p=project({finalVoiceRecording:{durationSec:28,demo:false,speakerHandoffs:[12,20]}});
    const video:MediaItem={...moment("video","a"),kind:"video",videoStartSec:2,videoEndSec:6,videoDurationSec:12};
    const result=alignContributorMoments(p,[moment("a0","a"),moment("a1","a"),moment("a2","a"),video,moment("b","b"),moment("c","c")])!;
    expect(result.map(m=>m.id)).toEqual(["a0","a1","video","b","c"]);
    expect(result[0]!.displayDurationSec).toBe(4);
    expect(result[2]!.displayDurationSec).toBe(4);
    expect(sceneBoundary(result,2,28)).toBeCloseTo(12);
  });
  it("reassigns included and excluded uploads to a contributor who supplied no photos, then aligns them to his voice", () => {
    const p=project({finalVoiceRecording:{durationSec:24,demo:false,speakerHandoffs:[8,16]}});
    const local = Array.from({length:4},(_,i)=>({...moment("a"+i,"a"),focusX:22+i,persisted:true,remoteMediaId:"upload-"+i}));
    const layout=contributorStoryLayout(p,[...local,moment("c","c")])!;
    expect(layout.memories.some(m=>m.source==="text")).toBe(true);
    expect(layout.selfieBaseMedia.find(m=>m.id==="a2")?.excludedFromAutoFilm).toBe(true);
    const draft={...p,...layout,creativePrepared:true};
    const assigned=assignStoryMoments(draft,["a1","a2"],"b");
    expect(assigned.automaticContributorAlignment).toBe(false);
    expect(assigned.memories.find(m=>m.id==="a1")?.contributorId).toBe("b");
    expect(assigned.selfieBaseMedia?.find(m=>m.id==="a2")).toMatchObject({contributorId:"b",remoteMediaId:"upload-2",focusX:24,persisted:true,excludedFromAutoFilm:true});
    const realigned=contributorStoryLayout(assigned,personalStoryMoments(assigned))!;
    expect(realigned.memories.map(m=>m.id)).toEqual(["a0","a3","a1","a2","c"]);
    expect(realigned.memories.filter(m=>m.contributorId==="b").map(m=>m.displayDurationSec)).toEqual([4,4]);
    expect(sceneBoundary(realigned.memories,1,24)).toBeCloseTo(8);
    expect(sceneBoundary(realigned.memories,3,24)).toBeCloseTo(16);
    expect(personalStoryMoments({...assigned,...realigned})).toHaveLength(5);
  });
  it("validates contributor IDs, excludes synthetic text and selfie scenes, and allows shared moments", () => {
    const photo=moment("photo","a");
    const selfie={...moment("selfie","a"),isSelfie:true};
    const words={...moment("words"),source:"text" as const};
    const p=project({memories:[photo,selfie,words]});
    expect(assignStoryMoments(p,["photo"],"missing")).toBe(p);
    expect(assignStoryMoments(p,["selfie","words"],"b")).toBe(p);
    expect(assignStoryMoments({...p,voiceMode:"solo"},["photo"],"b").memories[0]).toBe(photo);
    const updated=assignStoryMoments(p,["photo","selfie","words"],"");
    expect(updated.memories[0]?.contributorId).toBe("");
    expect(updated.memories.slice(1)).toEqual([selfie,words]);
  });
  it("retains omitted originals without silently reinserting them into the film", () => {
    const p=project({finalVoiceRecording:{durationSec:16,demo:false,speakerHandoffs:[8,12]}});
    const media=[moment("a0","a"),moment("a1","a"),moment("a2","a"),moment("b","b"),moment("c","c")];
    const layout=contributorStoryLayout(p,media)!;
    expect(layout.memories.map(m=>m.id)).toEqual(["a0","a1","b","c"]);
    expect(layout.selfieBaseMedia.find(m=>m.id==="a2")?.excludedFromAutoFilm).toBe(true);
    const draft={...p,...layout,creativePrepared:true};
    expect(personalStoryMoments(draft)).toHaveLength(5);
    expect(prepareKeepStory(draft,personalStoryMoments(draft),"memories")).toEqual({});
    expect(composeSelfieStory(layout.selfieBaseMedia,[],16).map(m=>m.id)).toEqual(["a0","a1","b","c"]);
    expect(preserveUnusedContributorMoments(draft,[...layout.memories].reverse()).at(-1)?.id).toBe("a2");
    const longer=contributorStoryLayout({...draft,finalVoiceRecording:{durationSec:20,demo:false,speakerHandoffs:[12,16]}},personalStoryMoments(draft))!;
    expect(longer.memories.find(m=>m.id==="a2")?.excludedFromAutoFilm).toBeUndefined();
    expect(longer.memories.map(m=>m.id)).toEqual(["a0","a1","a2","b","c"]);
  });
});

describe("keep manual scene timing while staging uploads", () => {
  const first={...moment("a","a"),displayDurationSec:11,focusX:31};
  const clip={...moment("b","b"),kind:"video" as const,displayDurationSec:5,videoStartSec:3,videoEndSec:8,videoDurationSec:12};
  const fresh={...moment("fresh","a"),displayDurationSec:7,remoteMediaId:"remote-123"};
  const cut=()=>project({creativePrepared:true,automaticContributorAlignment:false,
    finalVoiceRecording:{durationSec:16,demo:false},memories:[first,clip],selfieBaseMedia:[first,clip]});
  it("keeps both actual cuts and the original video trim while staging a new upload once",()=>{
    const p=cut();
    const addition=stagePreparedMedia(p,[first,clip,fresh,fresh])!;
    const next={...p,...addition};
    expect(next.memories).toBe(p.memories);
    expect(sceneBoundary(next.memories,0,16)).toBe(11);
    expect(sceneBoundary(next.memories,1,16)).toBe(16);
    expect(next.memories[1]).toBe(clip);
    expect(next.selfieBaseMedia!.filter(x=>x.id==="fresh")).toEqual([{...fresh,excludedFromAutoFilm:true,stagedForFilm:true}]);
    expect(prepareKeepStory(next,personalStoryMoments(next),"memories")).toEqual({});
  });
  it("requires explicit placement and keeps all existing scene metadata and final running time",()=>{
    const p=cut();
    const next={...p,...stagePreparedMedia(p,[fresh])};
    expect(alignContributorMoments(project({finalVoiceRecording:{durationSec:16,demo:false,speakerHandoffs:[8,12]}}),personalStoryMoments(next))?.some(item=>item.id==="fresh")).toBe(false);
    const placed=insertStagedMedia(next,"fresh","a");
    expect(placed.memories.map(x=>x.id)).toEqual(["a","fresh","b"]);
    expect(placed.memories[0]).toBe(first);
    expect(placed.memories[2]).toBe(clip);
    expect(placed.memories[1]).toEqual(fresh);
    expect(sceneBoundary(placed.memories,2,16)).toBe(16);
    expect(insertStagedMedia(placed,"fresh","b")).toBe(placed);
  });
  it("does not auto-include a saved remote selfie in a rebuilt cut",()=>{
    const staged={...moment("guest","b"),isSelfie:true,stagedForFilm:true,excludedFromAutoFilm:true,kind:"video" as const};
    expect(composeSelfieStory([first,clip],[staged],16).map(x=>x.id)).toEqual(["a","b"]);
  });
});
