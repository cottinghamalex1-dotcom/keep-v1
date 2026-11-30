import { describe, expect, it } from "vitest";
import Ajv from "ajv";
import schema from "./fixtures/shotstack-edit-schema.json";
import { buildCaptionOutlines, captionOutlineSvg, captionArtworkFrames, captionArtworkPath, type CaptionOutlineFont } from "../../supabase/functions/keep-render/caption-outlines";
import { captionLayout, captionDisplayIntervals, filmCardLayout, LEGACY_KEEP_MUSIC_TAIL_SECONDS, KEEP_MUSIC_TAIL_SECONDS, keepOpeningLeadSeconds } from "../../supabase/functions/keep-render/composition";
import { buildShotstackEdit, filmDuration, type RenderProject, type ShotstackSources } from "../../supabase/functions/keep-render/shotstack";
import { verifyComposition } from "../../supabase/functions/keep-render/quality";
import { renderedOpeningLead } from "@/lib/keep-cinematic-opening";

const font:CaptionOutlineFont={
  unitsPerEm:1000, ascender:800, descender:-200,
  charToGlyphIndex:c=>c==="🐕"?0:1,
  getAdvanceWidth:(text,size)=>text.length*size*.52,
  getPath:(text,x,y,size)=>({toPathData:()=>`M${x.toFixed(2)} ${y.toFixed(2)}h${text.length*size*.52}v-5Z`}),
};
const project:RenderProject={
  recipientName:"Hannah",openingMessage:"My love for you.",closingLine:"You are a gift.",cardEngraving:["Hannah","FROM ALEX"],
  voicePath:"voice",voiceDuration:12,captionStyle:"Story",captionPosition:"bottom",captionLines:2,
  captionCues:[{text:"You are a gift.",start:0,end:4},{text:"I love you.",start:4,end:8}],
  memories:[
    {storagePath:"wide",kind:"image",focusX:100,focusY:0,zoom:1.09,motion:"right"},
    {storagePath:"tall",kind:"image",focusX:0,focusY:100,zoom:1.3,motion:"left"},
  ],
};
const sources=():ShotstackSources=>({
  voiceUrl:"https://example.com/voice",musicUrl:"https://example.com/music", musicDurationSec:90,
  memoryUrls:{wide:"https://example.com/wide.jpg",tall:"https://example.com/tall.jpg"},
  mediaDimensions:{wide:{width:6000,height:1000},tall:{width:1000,height:6000}},
  captionAssets:Object.fromEntries(Object.entries(buildCaptionOutlines(project.captionCues,project.voiceDuration,project.captionStyle,"bottom",2,100,font)).map(([text,frame],i)=>[text,{height:frame.height,y:frame.y,url:`https://example.com/caption-${i}.png`}])) ,
});
const check=new Ajv({allErrors:true,strict:false}).compile(schema);
describe("quality-locked film",()=>{
  it("uses signed raster artwork instead of font-dependent text for every timed caption",()=>{
    const s=sources(),edit=buildShotstackEdit(project,s);
    const clips=edit.timeline.tracks.flatMap(t=>t.clips);
    const outlines=clips.filter(c=>c.asset.type==="image"&&String(c.asset.src).includes("/caption-"));
    const intro=keepOpeningLeadSeconds(project.openingMessage,true);
    expect(outlines).toHaveLength(2);
    for(const [i,c] of captionDisplayIntervals(project.captionCues,project.voiceDuration).entries()){
      expect(outlines[i]!.asset.src).toBe(s.captionAssets![c.text]!.url);
      expect(outlines[i]!.start).toBeCloseTo(intro+c.start,3);
      const glyphs=captionOutlineSvg(c.text,captionLayout("Story"),font);
      expect(glyphs).toContain("<path");
      expect(glyphs).not.toContain("<text");
      expect(outlines[i]!.height).toBe(s.captionAssets![c.text]!.height);
      expect(clips.some(clip=>clip.asset.type==="rich-text"&&clip.asset.text===c.text&&clip.start>=intro&&clip.start<intro+project.voiceDuration)).toBe(false);
    }
    expect(()=>verifyComposition(project,s,edit)).not.toThrow();
    expect(check(edit),JSON.stringify(check.errors)).toBe(true);
  });
  it("recovers the exact saved caption artwork geometry from private storage after interruption",()=>{
    const frames=[{height:122,y:1340},{height:215,y:1247}];
    const names=frames.map((frame,index)=>captionArtworkPath("owner/publications/keep/","revision",index,frame).split("/").pop()!);
    expect(captionArtworkFrames([...names].reverse(),2)).toEqual(frames);
    expect(captionArtworkFrames(names.slice(1),2)).toBeUndefined();
    expect(captionArtworkFrames([...names,"0-123-1340.png"],2)).toBeUndefined();
    expect(captionArtworkFrames(["0-50-1900.png",names[1]!],2)).toBeUndefined();
  });
  it("rejects missing rather than silently substituted caption glyphs",()=>{
    expect(()=>captionOutlineSvg("Love 🐕",captionLayout("Story"),font)).toThrow(/selected caption font/);
  });
  it("keeps full coverage, even with extreme aspect ratios and off center framing",()=>{
    const s=sources(),edit=buildShotstackEdit(project,s);
    const clips=edit.timeline.tracks.flatMap(t=>t.clips);
    const visual=clips.filter(c=>Object.values(s.memoryUrls).includes(String(c.asset.src)));
    expect(visual).toHaveLength(2);
    expect(visual.every(c=>!c.asset.crop&&c.width!<=3840&&c.height!<=2160)).toBe(true);
    expect(()=>verifyComposition(project,s,edit)).not.toThrow();
    visual[0]!.offset={x:9,y:0};
    expect(()=>verifyComposition(project,s,edit)).toThrow(/full-frame/);
  });
  it("holds the closing card for two extra seconds and retains the original timing of previously saved films",()=>{
    const expected=keepOpeningLeadSeconds(project.openingMessage,true);
    expect(KEEP_MUSIC_TAIL_SECONDS-LEGACY_KEEP_MUSIC_TAIL_SECONDS).toBe(2);
    expect(renderedOpeningLead(project.openingMessage,project.voiceDuration,filmDuration(project))).toBeCloseTo(expected,3);
    expect(renderedOpeningLead(project.openingMessage,project.voiceDuration,filmDuration(project)-2)).toBeCloseTo(expected,3);
    expect(filmCardLayout("closing","Hannah","You are a gift.","ALEX").map(e=>[e.type,e.text,e.font]))
      .toEqual([["text","You are a gift.","italic"],["text","With love, Alex","italic"]]);
  });
});
