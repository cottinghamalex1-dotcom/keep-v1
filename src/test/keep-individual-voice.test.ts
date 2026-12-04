import { Blob as NodeBlob } from "node:buffer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
beforeEach(() => vi.stubGlobal("Blob", NodeBlob));
afterEach(() => vi.unstubAllGlobals());
import { DEFAULT_INDIVIDUAL_VOICE, CLEARER_VOICE, enhanceIndividualVoice, individualVoiceDuration, normalizeIndividualVoice, previewIndividualVoice, processIndividualVoice, replaceVoiceParts, voiceSpansFromParts } from "@/lib/keep-individual-voice";

const rate = 24000;
function wav(samples: Float32Array) {
  const bytes = new ArrayBuffer(44+samples.length*2);
  const v = new DataView(bytes);
  const str = (n:number,s:string) => [...s].forEach((c,i)=>v.setUint8(n+i,c.charCodeAt(0)));
  str(0,"RIFF"); v.setUint32(4,bytes.byteLength-8,true); str(8,"WAVEfmt "); v.setUint32(16,16,true);
  v.setUint16(20,1,true); v.setUint16(22,1,true); v.setUint32(24,rate,true); v.setUint32(28,rate*2,true);
  v.setUint16(32,2,true); v.setUint16(34,16,true); str(36,"data"); v.setUint32(40,samples.length*2,true);
  for(let i=0;i<samples.length;i++) v.setInt16(44+2*i,Math.round(samples[i]!*32767),true);
  return new Blob([bytes],{type:"audio/wav"});
}
const sine = (freq:number, level:number, n=rate) => Float32Array.from({length:n},(_,i)=>Math.sin(i*2*Math.PI*freq/rate)*level);
const rms = (s:Float32Array) => Math.sqrt(s.reduce((a,v)=>a+v*v,0)/s.length);
const raw = async (blob:Blob) => new Uint8Array(await blob.arrayBuffer());
const range = (bytes:Uint8Array,start:number,end:number) => bytes.slice(44+Math.round(start*rate)*2,44+Math.round(end*rate)*2);
const spans = voiceSpansFromParts([0,1.3,2.6,3.9],["alex","chad","kristen","chad"],4.9);
function master() {
  const s = new Float32Array(Math.round(4.9*rate));
  for (const span of spans) s.set(sine(span.contributorId==="chad"?800:450, span.contributorId==="chad"?.035:.12),Math.round(span.start*rate));
  return wav(s);
}
describe("non-destructive individual voice adjustments",()=>{
  it("changes only the selected speaker's noncontiguous takes; preserves gaps and exact duration",async()=>{
    const original=master(), before=await raw(original);
    const updated=await enhanceIndividualVoice(original,original,spans,"chad",CLEARER_VOICE);
    const after=await raw(updated);
    expect(await individualVoiceDuration(updated)).toBe(4.9);
    expect(after.length).toBe(before.length);
    expect(after.slice(0,44)).toEqual(before.slice(0,44));
    expect(range(after,0,1.3)).toEqual(range(before,0,1.3));
    expect(range(after,2.3,3.9)).toEqual(range(before,2.3,3.9));
    expect(range(after,1.3,2.3)).not.toEqual(range(before,1.3,2.3));
    expect(range(after,3.9,4.9)).not.toEqual(range(before,3.9,4.9));
  });
  it("applies independent edits from the original, never compounds processing, and resets exactly",async()=>{
    const original=master();
    const a=await enhanceIndividualVoice(original,original,spans,"chad",CLEARER_VOICE);
    const b=await enhanceIndividualVoice(a,original,spans,"alex",{...DEFAULT_INDIVIDUAL_VOICE,gainDb:-3});
    const same=await enhanceIndividualVoice(b,original,spans,"chad",CLEARER_VOICE);
    expect(await raw(same)).toEqual(await raw(b));
    const reset=await enhanceIndividualVoice(b,original,spans,"chad",DEFAULT_INDIVIDUAL_VOICE);
    const expected=await enhanceIndividualVoice(original,original,spans,"alex",{...DEFAULT_INDIVIDUAL_VOICE,gainDb:-3});
    expect(await raw(reset)).toEqual(await raw(expected));
  });
  it("boosts a quiet voice, suppresses a 60 Hz buzz and avoids clipping",()=>{
    const quiet=sine(800,.024);
    const boosted=processIndividualVoice(quiet,rate,CLEARER_VOICE);
    expect(rms(boosted)).toBeGreaterThan(rms(quiet)*1.7);
    const buzz=sine(60,.1,rate*2);
    const cleaned=processIndividualVoice(buzz,rate,{...DEFAULT_INDIVIDUAL_VOICE,hum:"60"});
    expect(rms(cleaned.slice(rate/2))).toBeLessThan(rms(buzz)*.2);
    const loud=processIndividualVoice(sine(1000,.8),rate,{...DEFAULT_INDIVIDUAL_VOICE,gainDb:18,compression:100});
    expect(loud.every(v=>Number.isFinite(v)&&Math.abs(v)<=1)).toBe(true);
  });
  it("returns an isolated preview from the original, with the same sample clock",async()=>{
    const original=master();
    const preview=await previewIndividualVoice(original,spans,"chad",DEFAULT_INDIVIDUAL_VOICE);
    expect(await individualVoiceDuration(preview)).toBe(2.3);
    expect(range(await raw(preview),0,1)).toEqual(range(await raw(original),1.3,2.3));
    expect(range(await raw(preview),1.3,2.3)).toEqual(range(await raw(original),3.9,4.9));
  });
  it("replaces a longer recording while preserving every other speaker and edit byte-for-byte",async()=>{
    const original=master();
    const edited=await enhanceIndividualVoice(original,original,spans,"kristen",CLEARER_VOICE);
    const chad=wav(sine(1000,.11,rate*2));
    const result=await replaceVoiceParts(edited,original,spans,new Map([[1,chad]]));
    const before=await raw(edited), after=await raw(result.edited);
    expect(result.durationSec).toBe(5.9);
    expect(result.spans[1]).toEqual({contributorId:"chad",start:1.3,end:3.3});
    expect(result.spans[2]).toEqual({contributorId:"kristen",start:3.6,end:4.6});
    expect(range(after,0,1.3)).toEqual(range(before,0,1.3));
    expect(range(after,1.3,3.3)).toEqual(range(await raw(chad),0,2));
    expect(range(after,3.3,5.9)).toEqual(range(before,2.3,4.9));
    expect(range(await raw(result.original),3.6,4.6)).toEqual(range(await raw(original),2.6,3.6));
  });
  it("audition and apply use identical PCM even on later sections",async()=>{
    const original=master();
    const edited=await enhanceIndividualVoice(original,original,spans,"chad",CLEARER_VOICE);
    const preview=await previewIndividualVoice(original,spans,"chad",CLEARER_VOICE);
    const bytes=await raw(preview);
    expect(range(bytes,0,1)).toEqual(range(await raw(edited),1.3,2.3));
    expect(range(bytes,1.3,2.3)).toEqual(range(await raw(edited),3.9,4.9));
  });
  it("rejects malformed and mismatched spans before any save",async()=>{
    const original=master();
    await expect(enhanceIndividualVoice(original,original,[{contributorId:"chad",start:0,end:99}],"chad",CLEARER_VOICE)).rejects.toThrow();
    await expect(enhanceIndividualVoice(original,wav(sine(800,.05)),spans,"chad",CLEARER_VOICE)).rejects.toThrow();
    expect(()=>voiceSpansFromParts([0,1],["chad"],2)).toThrow();
    expect(normalizeIndividualVoice({...DEFAULT_INDIVIDUAL_VOICE,gainDb:900,noiseReduction:-5})).toMatchObject({gainDb:18,noiseReduction:0});
  });
});
