import { describe, expect, it } from "vitest";
import {
  CAPTION_CHOICES, captionAtTime, captionDisplayIntervals, captionLayout, cameraMotion, cameraGeometry,
  coverCrop, sceneBoundary, filmCardLayout, keepOpeningLeadSeconds, transitionSeconds,
} from "../../supabase/functions/keep-render/composition";
import { buildShotstackEdit, captionFontUrl, filmDuration, type RenderProject, type ShotstackSources } from "../../supabase/functions/keep-render/shotstack";
import { imageDimensions, probeDimensions } from "../../supabase/functions/keep-render/media-metadata";
import { renderRevisionHash, LEGACY_RENDER_COMPOSITION_VERSIONS } from "../../supabase/functions/keep-render/revision";
import { renderRevisionHash as collaborationHash } from "../../supabase/functions/keep-remote-voices/revision";
import { renderRevisionHash as recipientHash } from "../../supabase/functions/keep-publish/revision";

const p=():RenderProject=>({
  recipientName:"Dad",openingMessage:"The words I never want you to forget.",closingLine:"I love you, always.",
  cardEngraving:["DAD","FROM ALEX"],voicePath:"voice",voiceDuration:30,voiceVolume:65,musicVolume:40,
  captionStyle:"Story",captionPosition:"bottom",captionLines:3,visualStyle:"Warm",
  captionCues:[{text:"Dad, I just want you to know.",start:0.4,end:2},{text:"I still remember.",start:2.3,end:4},{text:"And you were there.",start:3.95,end:5}],
  memories:[
    {storagePath:"one",kind:"image",displayDurationSec:4,focusX:75,focusY:20,zoom:1.3,motion:"out",transition:"dissolve"},
    {storagePath:"two",kind:"image",displayDurationSec:4,focusX:25,focusY:50,zoom:1.12,motion:"left",transition:"cut"},
    {storagePath:"three",kind:"video",displayDurationSec:4,videoDurationSec:4,videoStartSec:1,zoom:1.2},
  ],
});
const s=():ShotstackSources=>({voiceUrl:"https://example.com/voice",musicUrl:"https://example.com/music",musicDurationSec:180,
  memoryUrls:{one:"https://example.com/one",two:"https://example.com/two",three:"https://example.com/three"},
  mediaDimensions:{one:{width:1600,height:900},two:{width:900,height:1600},three:{width:1080,height:1920,duration:4}},
});
describe("editor to MP4 composition parity",()=>{
  it("uses the same caption selection clock, keeping breaths and replacing overlaps",()=>{
    const project=p(),intervals=captionDisplayIntervals(project.captionCues,30);
    for(let i=0;i<30;i+=0.037){
      const interval=intervals.find(c=>i>=c.start&&i<c.end);
      expect(interval?.text).toBe(captionAtTime(project.captionCues,i,30)?.text);
    }
    expect(intervals).toHaveLength(3);
    const intro=keepOpeningLeadSeconds(project.openingMessage,true);
    const clips=buildShotstackEdit(project,s()).timeline.tracks.flatMap(t=>t.clips).filter(c=>project.captionCues.some(cue=>cue.text===c.asset.text));
    expect(clips.map(c=>c.asset.text)).toEqual(project.captionCues.map(c=>c.text));
    expect(clips[0]!.start).toBeCloseTo(intro+intervals[0]!.start,3);
    expect(clips[1]!.start).toBeCloseTo(clips[0]!.start+clips[0]!.length,3);
  });
  it.each(["top","middle","bottom"] as const)("explicitly uses the chosen %s position and caption line width",position=>{
    const project={...p(),captionPosition:position};
    const clip=buildShotstackEdit(project,s()).timeline.tracks.flatMap(t=>t.clips).find(c=>c.asset.text===project.captionCues[0]!.text)!;
    const layout=captionLayout("Story",position,3);
    expect(clip.position).toBe(position==="middle"?"center":position);
    expect(clip.offset?.y).toBeCloseTo(position==="top"?-layout.top:position==="bottom"?1-layout.top:0,3);
    expect(clip.width).toBe(Math.round(1080*layout.width));
    expect(clip.asset.font).toMatchObject({family:"KeepCaptionSerif400Italic",color:"#FFFFFF",size:90,weight:"400"});
    expect(clip.length).toBeGreaterThan(0);
  });
  it.each([50, 70, 73, 75, 100, 110, 125, 149, 150])("preserves caption font and position at %i%% size in the MP4", captionSize => {
    const project={...p(),captionSize};
    const layout=captionLayout(project.captionStyle,project.captionPosition,project.captionLines,captionSize);
    const base=captionLayout(project.captionStyle,project.captionPosition,project.captionLines);
    expect(layout).toEqual({...base,fontSize:Math.round(base.fontSize*captionSize/100)});
    const clip=buildShotstackEdit(project,s()).timeline.tracks.flatMap(t=>t.clips).find(c=>c.asset.text===project.captionCues[0]!.text)!;
    expect(clip.asset.font).toMatchObject({family:"KeepCaptionSerif400Italic",size:layout.fontSize,weight:"400"});
    expect(clip.position).toBe("bottom");
    expect(clip.width).toBe(Math.round(1080*base.width));
  });
  it.each(CAPTION_CHOICES.filter(c=>c.name!=="None").map(c=>c.name))("uses the shared %s caption design in the MP4",captionStyle=>{
    const project={...p(),captionStyle,captionSize:125};
    const layout=captionLayout(captionStyle,project.captionPosition,project.captionLines,project.captionSize);
    const edit=buildShotstackEdit(project,s());
    const clip=edit.timeline.tracks.flatMap(t=>t.clips).find(c=>c.asset.text===project.captionCues[0]!.text)!;
    expect(edit.timeline.fonts).toContainEqual({src:captionFontUrl(layout.fontFace)});
    expect(clip.asset.font).not.toHaveProperty("style");
    expect(clip.asset.font).toMatchObject({
      family:layout.fontFace,
      size:layout.fontSize,weight:String(layout.weight),color:layout.color,
    });
    const textStyle=clip.asset.style as {letterSpacing?:number;textTransform?:string};
    expect(textStyle.letterSpacing??0).toBe(layout.letterSpacing);
    expect(textStyle.textTransform??"none").toBe(layout.textTransform);
  });
  it("selects the actual authored object-cover crop and interpolates the editor's exact zoom",()=>{
    const project=p(),edit=buildShotstackEdit(project,s());
    const clip=edit.timeline.tracks.flatMap(t=>t.clips).find(c=>c.asset.src===s().memoryUrls.one)!;
    expect(clip.asset.crop).toBeUndefined();
    expect(clip.width).toBe(Math.ceil(1920*1600/900));
    expect(clip.height).toBe(1920);
    const cam=cameraMotion(project.memories[0]!,0);
    const scale=clip.scale as Array<{from:number;to:number}>;
    expect(scale[0]!.from).toBeCloseTo(cam.from,3);
    expect(scale.at(-1)!.to).toBeCloseTo(cam.to,3);
    const geometry=cameraGeometry(project.memories[0]!,0,1600,900);
    expect((clip.offset?.x as Array<{from:number}>)[0]!.from).toBeCloseTo(geometry.from.x,3);
    expect(clip.filters).toContainEqual({type:"saturation",value:1.22});
    expect(clip.filters).toContainEqual({type:"contrast",value:1.06});
    expect(edit.timeline.tracks.some(t=>t.clips.some(c=>String(c.asset.src).endsWith("keep-film-shade.png")))).toBe(true);
  });
  it.each([4,8,16])("spans the full authored %is photo in saved film renders", duration => {
    const project=p();
    project.memories = [
      {...project.memories[0]!,displayDurationSec:4},
      {...project.memories[1]!,displayDurationSec:duration},
      {...project.memories[2]!,displayDurationSec:4},
    ];
    project.voiceDuration=duration+8;
    const clip=buildShotstackEdit(project,s()).timeline.tracks.flatMap(t=>t.clips).find(c=>c.asset.src===s().memoryUrls.two)!;
    const tweens=clip.scale as Array<{from:number;to:number;length:number}>;
    expect(tweens[0]!.length).toBeCloseTo(duration,3);
    expect(tweens[0]!.from).not.toBe(tweens[0]!.to);
  });
  it("holds the outgoing scene over the actual dissolve then cuts on the next boundary",()=>{
    const project=p(),edit=buildShotstackEdit(project,s()),clips=edit.timeline.tracks.flatMap(t=>t.clips);
    const first=clips.find(c=>c.asset.src===s().memoryUrls.one)!;
    const second=clips.find(c=>c.asset.src===s().memoryUrls.two)!;
    const third=clips.filter(c=>c.asset.src===s().memoryUrls.three);
    const intro=keepOpeningLeadSeconds(project.openingMessage,true);
    const boundary=intro+sceneBoundary(project.memories,0,30);
    expect(second.start).toBeCloseTo(boundary,3);
    expect(first.start+first.length).toBeCloseTo(boundary+transitionSeconds("dissolve"),3);
    expect((second.opacity as Array<{from:number;to:number;length:number}>)[0]).toMatchObject({from:0,to:1,length:0.83});
    expect(third[0]!.start).toBeCloseTo(second.start+second.length,3);
    expect(third.every(c=>c.asset.volume===0)).toBe(true);
    expect(third.some(c=>c.asset.trim===0)).toBe(true);
  });
  it("uses the existing personalized opening and closing layout, logo, fonts and 1080p duration",()=>{
    const project=p(),edit=buildShotstackEdit(project,s()),clips=edit.timeline.tracks.flatMap(t=>t.clips);
    for(const mode of ["opening","closing"]as const){
      const layout=filmCardLayout(mode,project.recipientName,mode==="opening"?project.openingMessage!:project.closingLine!,"ALEX");
      for(const e of layout.filter(e=>e.type==="text")){
        const c=clips.find(c=>c.asset.text===e.text)!;
        expect(c.width).toBeCloseTo(e.width,3);expect(c.height).toBeCloseTo(e.height,3);
        expect(c.offset?.y).toBeCloseTo(0.5-(e.top+e.height/2)/1920,3);
      }
    }
    expect(edit.timeline.fonts).toHaveLength(4);
    const logo=clips.find(c=>String(c.asset.src).endsWith("keep-film-wordmark.png"))!;
    expect(logo).toMatchObject({start:0,width:216,height:92,position:"top",offset:{x:0,y:-0.05}});
    expect(logo.length).toBeCloseTo(filmDuration(project),3);
    const closing=filmCardLayout("closing","Dad",project.closingLine!,"ALEX");
    expect(closing.map(e=>e.text)).toEqual([project.closingLine,"With love, Alex"]);
    expect(closing[1]!.font).toBe("italic");
    expect(edit.output).toMatchObject({format:"mp4",size:{width:1080,height:1920},fps:30,quality:"veryhigh"});
    expect(Math.max(...clips.map(c=>c.start+c.length))).toBeCloseTo(filmDuration(project),3);
  });
  it("escapes legacy render reuse without changing the published Keep or deleting the old MP4",async()=>{
    const project=p();
    const old=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(project)))),n=>n.toString(16).padStart(2,"0")).join("");
    const current=await renderRevisionHash(project);
    expect(current).not.toBe(old);expect(current).toBe(await recipientHash(project));
    expect(current).toBe(await collaborationHash(project));
    for (const version of LEGACY_RENDER_COMPOSITION_VERSIONS) {
      expect(current).not.toBe(await renderRevisionHash(project,version));
      expect(await recipientHash(project,version)).toBe(await collaborationHash(project,version));
    }
    expect(current).not.toBe(await renderRevisionHash({...project,captionPosition:"top"}));
    expect(current).not.toBe(await renderRevisionHash({...project,captionSize:125}));
  });
  it("extracts dimensions from saved photo headers and respects rotated video metadata",()=>{
    const bytes=new Uint8Array(24);bytes.set([137,80,78,71,13,10,26,10]);const view=new DataView(bytes.buffer);
    view.setUint32(16,1600);view.setUint32(20,900);
    expect(imageDimensions(bytes)).toEqual({width:1600,height:900});
    expect(probeDimensions({response:{streams:[{codec_type:"video",width:1920,height:1080,side_data_list:[{rotation:-90}]}],format:{duration:"12.4"}}})).toEqual({width:1080,height:1920,duration:12.4});
  });
  it("reads real Shotstack probe metadata for videos, including iPhone rotation and duration fallback",()=>{
    expect(probeDimensions({success:true,response:{metadata:{
      streams:[{codec_type:"audio"},{codec_type:"video",width:1920,height:1080,duration:"N/A",side_data_list:[{rotation:-90}]}],
      format:{duration:"12.4"}
    }}})).toEqual({width:1080,height:1920,duration:12.4});
    expect(probeDimensions({response:{metadata:{streams:[{codec_type:"video",width:1080,height:1920,duration:"4.5"}]}}}))
      .toEqual({width:1080,height:1920,duration:4.5});
    expect(probeDimensions({success:false,response:{metadata:{streams:[{codec_type:"video",width:1920,height:1080}]}}})).toBeUndefined();
    expect(probeDimensions({response:{metadata:{streams:[{codec_type:"audio"}]}}})).toBeUndefined();
  });

});

it("renders the same smooth audio handoff without cutting or restarting the music", async () => {
  const project = p(), sources = s();
  const clips = buildShotstackEdit(project, sources).timeline.tracks.flatMap(t => t.clips);
  const music = clips.filter(c => c.asset.src === sources.musicUrl);
  expect(music).toHaveLength(1);
  const volume = music[0]!.asset.volume as Array<{from:number;to:number;start:number;length:number}>;
  expect(volume.length).toBeGreaterThan(20);
  expect(volume[0]!.from).toBe(0);
  for (let i = 1; i < volume.length; i++) {
    expect(volume[i]!.from).toBe(volume[i - 1]!.to);
    expect(volume[i]!.start).toBeCloseTo(volume[i - 1]!.start + volume[i - 1]!.length, 2);
  }
  const voice = clips.find(c => c.asset.src === sources.voiceUrl)!;
  expect(voice.start).toBeCloseTo(keepOpeningLeadSeconds(project.openingMessage, true), 3);
  expect(voice.asset.volume).toMatchObject([{from:0,to:0.65,start:0,length:0.04},{from:0.65,to:0.65,start:0.04,length:29.96}]);
  expect(await renderRevisionHash(project)).not.toBe(await renderRevisionHash(project, "full-screen-guided-framing-v4"));
  expect(await renderRevisionHash(project)).toBe(await recipientHash(project));
});

it("locks the same original soundtrack arrangement through caption and visual revisions, including long films", () => {
  const project = {...p(),voiceDuration:400};
  const musicSource = s();
  const musicClips = (input:RenderProject) => buildShotstackEdit(input,musicSource).timeline.tracks.flatMap(t=>t.clips).filter(c=>c.asset.src===musicSource.musicUrl);
  const base = musicClips(project);
  const edited = musicClips({...project,captionCues:[],captionStyle:"None",visualStyle:"Film"});
  expect(edited).toEqual(base);
  expect(base.map(c=>[c.start,c.length,c.asset.trim])).toEqual([[0,180,0],[180,180,0],[360,54,0]]);
  expect(base.every(c => !("speed" in c.asset) && !("playbackRate" in c.asset))).toBe(true);
});

it.each(["in","out","left","right"] as const)("renders one continuous opening %s camera move through the voice entrance",motion=>{
  const project=p();
  project.memories[0]!.motion=motion;
  const intro=keepOpeningLeadSeconds(project.openingMessage,true);
  const first=buildShotstackEdit(project,s()).timeline.tracks.flatMap(t=>t.clips).find(c=>c.asset.src===s().memoryUrls.one)!;
  const geometry=cameraGeometry(project.memories[0]!,0,1600,900);
  const revealLength=intro-first.start;
  const sceneLength=sceneBoundary(project.memories,0,project.voiceDuration);
  expect(revealLength).toBeCloseTo(1.5,3);
  for(const [axis,from,to] of [
    [first.scale,geometry.from.scale,geometry.to.scale],
    [first.offset?.x,geometry.from.x,geometry.to.x],
    [first.offset?.y,geometry.from.y,geometry.to.y],
  ] as const){
    const frames=axis as Array<{from:number;to:number;start:number;length:number}>;
    expect(frames[0]).toMatchObject({start:0,length:revealLength+sceneLength});
    expect(frames[0]!.from).toBeCloseTo(from,3);
    expect(frames[0]!.to).toBeCloseTo(to,3);
    expect(frames.every(frame=>Math.abs(frame.start-revealLength)>0.001)).toBe(true);
    expect(frames.at(-1)!.from).toBeCloseTo(to,3);
    expect(frames.at(-1)!.to).toBeCloseTo(to,3);
  }
});

it("renders and loops only the selected video window, never excluded footage", () => {
  const project = p(), sources = s();
  project.memories[2] = {...project.memories[2]!,videoStartSec:5,videoEndSec:9,videoDurationSec:15};
  sources.mediaDimensions.three = {width:1080,height:1920,duration:15};
  const clips=buildShotstackEdit(project,sources).timeline.tracks.flatMap(t=>t.clips).filter(c=>c.asset.src===sources.memoryUrls.three);
  const active=clips.filter(c=>c.asset.speed!==0);
  expect(active.length).toBeGreaterThan(1);
  for(const clip of clips){
    expect(Number(clip.asset.trim)).toBeGreaterThanOrEqual(5);
    expect(Number(clip.asset.trim)+(clip.asset.speed===0?0:clip.length)).toBeLessThanOrEqual(9.001);
  }
});
