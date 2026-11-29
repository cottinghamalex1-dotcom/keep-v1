import { describe, expect, it, vi } from "vitest";
import { buildShotstackEdit, filmDuration, type RenderProject, type ShotstackSources } from "../../supabase/functions/keep-render/shotstack";
import {
  verifyProject, verifyComposition, verifyNarration, verifyVideoSource,
  verifyProviderDuration, verifyFinishedMedia, verifyStoredBytes, assertFilmSize, contentLength,
} from "../../supabase/functions/keep-render/quality";

const project = (): RenderProject => ({
  recipientName:"Grandma", voicePath:"voice", voiceDuration:150, captionStyle:"Story", visualStyle:"Natural",
  captionCues:[{text:"You are loved.", start:1,end:3},{text:"Thank you for everything.",start:146,end:149}],
  memories:[{kind:"image",storagePath:"photo",displayDurationSec:4},{kind:"video",storagePath:"movie",displayDurationSec:5,videoStartSec:2,videoDurationSec:8}],
});
const sources: ShotstackSources = {
  voiceUrl:"https://example.com/voice",musicUrl:"https://example.com/music",musicDurationSec:180,
  memoryUrls:{photo:"https://example.com/photo",movie:"https://example.com/movie"},
  mediaDimensions:{photo:{width:1920,height:1080},movie:{width:1080,height:1920,duration:8}},
};
const providerMetadata = (streams: Record<string,unknown>[], duration = 165) => ({
  success:true,response:{metadata:{streams,format:{duration:String(duration)}}},
});
const video = {codec_type:"video",codec_name:"h264",width:1080,height:1920,avg_frame_rate:"30/1",duration:"165"};
const audio = {codec_type:"audio",codec_name:"aac",duration:"165"};

describe("Keep final-film quality gates",()=>{
  it.each(["solo","together","remote"])("accepts a valid %s composition, including deliberate caption and music choices",mode=>{
    const p=project();
    if(mode!=="solo") p.contributors=[{name:"Alex"},{name:"Hannah"}];
    verifyProject(p);
    expect(()=>verifyComposition(p,sources,buildShotstackEdit(p,sources))).not.toThrow();
    const silent={...p,captionStyle:"None",captionCues:[],audioMix:{voiceMuted:true,musicMuted:true}};
    expect(()=>verifyProject(silent)).not.toThrow();
    expect(()=>verifyComposition(silent,sources,buildShotstackEdit(silent,sources))).not.toThrow();
  });
  it("rejects absent, blank, misplaced or backwards caption timing",()=>{
    const p=project();
    for(const captionCues of [[], [{text:" ",start:1,end:4}], [{text:"Hi",start:7,end:6}],
      [{text:"Hi",start:155,end:156}], [{text:"Hi",start:0,end:151}],
      [{text:"Hi",start:10,end:11},{text:"Hi",start:5,end:6}]]){
      expect(()=>verifyProject({...p,captionCues})).toThrow(/caption/i);
    }
  });
  it("allows natural caption overlap and small transcription rounding",()=>{
    const p=project();
    p.captionCues=[{text:"One",start:0,end:5},{text:"Two",start:4.9,end:150.2}];
    expect(()=>verifyProject(p)).not.toThrow();
  });
  it("rejects a timeline with missing media, sub-frame scenes or invalid duration",()=>{
    const p=project();
    expect(()=>verifyProject({...p,memories:[]})).toThrow();
    expect(()=>verifyProject({...p,voiceDuration:NaN})).toThrow();
    expect(()=>verifyProject({...p,voiceDuration:0.02})).toThrow(/photo timing/);
  });
  it("rejects missing narration and duration mismatches but tolerates WebM without a duration header",()=>{
    expect(()=>verifyNarration(providerMetadata([{codec_type:"audio",duration:"150"}],150),150)).not.toThrow();
    expect(()=>verifyNarration({response:{metadata:{streams:[{codec_type:"audio",duration:"N/A"}]}}},150)).not.toThrow();
    expect(()=>verifyNarration(providerMetadata([video]),150)).toThrow(/voice recording/);
    expect(()=>verifyNarration(providerMetadata([audio]),150)).toThrow(/length/);
  });
  it("rejects unreadable video duration or a trim after the clip ends",()=>{
    expect(()=>verifyVideoSource(8,2,1)).not.toThrow();
    expect(()=>verifyVideoSource(undefined,0,1)).toThrow(/video 1/);
    expect(()=>verifyVideoSource(8,10,2)).toThrow(/video 2/);
  });
  it("rejects provider payloads with gaps, missing narration, captions or nonfinite keyframes",()=>{
    const p=project();
    const fresh=()=>buildShotstackEdit(p,sources);
    let edit=fresh();
    edit.timeline.tracks=edit.timeline.tracks.map(t=>({clips:t.clips.filter(c=>c.asset["src"]!==sources.memoryUrls["movie"])}));
    expect(()=>verifyComposition(p,sources,edit)).toThrow(/photo and video/);
    edit=fresh();
    edit.timeline.tracks=edit.timeline.tracks.map(t=>({clips:t.clips.filter(c=>c.asset["src"]!==sources.voiceUrl)}));
    expect(()=>verifyComposition(p,sources,edit)).toThrow(/narration/);
    edit=fresh();
    edit.timeline.tracks=edit.timeline.tracks.map(t=>({clips:t.clips.filter(c=>!p.captionCues.some(cue=>cue.text===c.asset["text"]))}));
    expect(()=>verifyComposition(p,sources,edit)).toThrow(/captions/);
    edit=fresh();
    edit.timeline.tracks[0]!.clips[0]!.opacity=Infinity;
    expect(()=>verifyComposition(p,sources,edit)).toThrow(/camera or audio/);
  });
  it("rejects missing, nonfinite and incorrect provider runtimes",()=>{
    const duration=filmDuration(project());
    expect(()=>verifyProviderDuration(duration,duration)).not.toThrow();
    for(const value of [undefined,null,NaN,Infinity,"N/A",duration-4])expect(()=>verifyProviderDuration(value,duration)).toThrow();
  });
  it("requires the stored MP4 to contain matching resolution, playback duration and compatible video/audio codecs",()=>{
    expect(()=>verifyFinishedMedia(providerMetadata([video,audio]),165,true)).not.toThrow();
    expect(()=>verifyFinishedMedia(providerMetadata([video]),165,false)).not.toThrow();
    for(const streams of [[audio],[{...video,width:720},audio],[{...video,codec_name:"vp9"},audio],
      [{...video,duration:"100"},audio],[{...video,avg_frame_rate:"15/1"},audio],[video],
      [video,{...audio,codec_name:"opus"}],[video,{...audio,duration:"20"}]]){
      expect(()=>verifyFinishedMedia(providerMetadata(streams),165,true)).toThrow();
    }
  });
  it("rejects empty, suspicious or oversized files even if length is unknown until the stream ends",()=>{
    for(const bytes of [NaN,0,100,450000001])expect(()=>assertFilmSize(bytes)).toThrow();
    expect(()=>assertFilmSize(450000000)).not.toThrow();
    expect(contentLength(new Headers())).toBeUndefined();
    expect(contentLength(new Headers({"content-length":"12345"}))).toBe(12345);
  });
  it("checks first and final bytes from the actual signed storage object",async()=>{
    const expected=2000;
    const header=new Uint8Array(16);header.set([102,116,121,112],4);
    const mock=vi.fn().mockResolvedValueOnce(new Response(header,{status:206,headers:{"content-range":"bytes 0-15/2000"}}))
      .mockResolvedValueOnce(new Response(new Uint8Array([0]),{status:206,headers:{"content-range":"bytes 1999-1999/2000"}}));
    await expect(verifyStoredBytes("https://example.com/movie.mp4",expected,mock)).resolves.toBeUndefined();
    expect(mock.mock.calls.map(([,init])=>init.headers.Range)).toEqual(["bytes=0-15","bytes=1999-1999"]);
  });
  it("rejects a signed but incomplete, HTML or nonseekable stored file",async()=>{
    const expected=2000;
    const corrupt=vi.fn().mockResolvedValue(new Response(new Uint8Array(16),{status:206,headers:{"content-range":"bytes 0-15/2000"}}));
    await expect(verifyStoredBytes("https://example.com/movie.mp4",expected,corrupt)).rejects.toThrow(/header/);
    const truncated=vi.fn().mockResolvedValue(new Response("missing",{status:206,headers:{"content-range":"bytes 0-15/1200"}}));
    await expect(verifyStoredBytes("https://example.com/movie.mp4",expected,truncated)).rejects.toThrow(/storage file/);
    const wrongStatus=vi.fn().mockResolvedValue(new Response("not a movie",{status:200}));
    await expect(verifyStoredBytes("https://example.com/movie.mp4",expected,wrongStatus)).rejects.toThrow(/seekable/);
  });
});
