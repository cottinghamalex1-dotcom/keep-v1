import { afterEach, describe, expect, it, vi } from "vitest";
import { transcribeTimedAudio, type CaptionSyncCheckpoint } from "@/lib/keep-ai";
import { captionTimingIsBroken, groupTimedWords } from "@/lib/keep-caption-timing";

function fakeVoice(duration: number, silent = false, speech?: {start:number;end:number}) {
  const sampleRate = 16000;
  const channel = new Float32Array(duration * sampleRate);
  if (!silent) channel.fill(0.1, speech ? Math.round(speech.start * sampleRate) : 0, speech ? Math.round(speech.end * sampleRate) : channel.length);
  const decode = vi.fn(async () => ({
    duration, sampleRate, numberOfChannels: 1, length: channel.length,
    getChannelData: () => channel,
  }));
  const liveContext = vi.fn(() => { throw new Error("Caption analysis must not touch live playback"); });
  class FakeOfflineAudioContext { decodeAudioData = decode; }
  vi.stubGlobal("AudioContext", liveContext);
  vi.stubGlobal("OfflineAudioContext", FakeOfflineAudioContext);
  const blob = new Blob(["synthetic voice"], {type: "audio/wav"});
  // jsdom's Blob has no arrayBuffer in some versions.
  Object.defineProperty(blob, "arrayBuffer", {value: async () => new ArrayBuffer(1)});
  return {blob, liveContext};
}
type Word = {word: string; start: number; end: number};
const response = (words: Word[]) => new Response(JSON.stringify({ transcript: words.map(w => w.word).join(" "), words }));
const valid = (word: string) => [{word, start: 0.4, end: 0.8}, {word:"spoken",start:1.2,end:1.6}];
const bad = () => Array.from({length: 12}, (_, i) => ({word:`wrong${i}`, start:1, end:1}));

describe("long Keep caption transcription", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("retries only the failed section as shorter clips at the original recording offsets", async () => {
    const {blob, liveContext} = fakeVoice(54);
    const filenames: string[] = [];
    const sizes: number[] = [];
    const prompts: unknown[] = [];
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const fd = init.body as FormData;
      const file = fd.get("file") as File;
      filenames.push(file.name);
      sizes.push(file.size);
      prompts.push(fd.get("prompt"));
      return response(file.name === "keep-voice-2.wav" ? bad() : valid(file.name));
    });
    vi.stubGlobal("fetch", fetch);
    const progress = vi.fn();
    const result = await transcribeTimedAudio(blob, "audio/wav", "full script opening", progress);
    expect(filenames).toEqual(["keep-voice-1.wav", "keep-voice-2.wav", "keep-voice-2-a.wav", "keep-voice-2-b.wav", "keep-voice-3.wav"]);
    expect(prompts.every(p => p === null)).toBe(true);
    expect(sizes[2]! + sizes[3]! - 44).toBe(sizes[1]);
    expect(result.audioDurationSec).toBe(54);
    expect(result.words.filter(w => w.word.startsWith("keep-voice")).map(w => w.start)).toEqual([0.4,18.4,27.4,36.4]);
    expect(result.transcript).not.toContain("wrong");
    expect(progress.mock.calls).toEqual([[0,3],[1,3],[2,3],[3,3]]);
    expect(liveContext).not.toHaveBeenCalled();
  });
  it("automatically repairs the last of seven sections using independently padded audio and the original clock", async () => {
    const {blob} = fakeVoice(120);
    const filenames: string[] = [];
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const fd = init.body as FormData;
      const file = fd.get("file") as File;
      filenames.push(file.name);
      if (file.name === "keep-voice-7-repair.wav") {
        // Recognition times include one second of temporary silence. The
        // original seventh section starts at 108s and is twelve seconds.
        expect(file.size).toBe(44 + 14 * 16000 * 2);
        const transcript = "Thank you for everything.";
        return new Response(JSON.stringify({transcript, words: bad(),
          segments: [{text: transcript, start: 2, end: 4.1}]}));
      }
      if (file.name.startsWith("keep-voice-7")) return response(bad());
      return response(valid(file.name));
    });
    vi.stubGlobal("fetch", fetch);
    const result = await transcribeTimedAudio(blob, "audio/wav");
    expect(result.audioDurationSec).toBe(120);
    expect(result.words.filter(w => w.word.startsWith("keep-voice")).map(w => w.start)).toEqual([0.4,18.4,36.4,54.4,72.4,90.4]);
    expect(result.words.at(-1)).toEqual({word:"Thank you for everything.", start:109, end:111.1, phrase:true});
    expect(result.transcript).not.toContain("wrong");
    expect(captionTimingIsBroken(result.words, groupTimedWords(result.words), 120)).toBe(false);
    expect(filenames.filter(n => n === "keep-voice-7-repair.wav")).toHaveLength(1);
  });

  it("preserves six verified sections and uses an alternate timing strategy on troublesome audio", async () => {
    const {blob} = fakeVoice(120);
    const checkpoint: CaptionSyncCheckpoint = new Map();
    const initial = vi.fn(async (_url: string, init: RequestInit) => {
      const name = ((init.body as FormData).get("file") as File).name;
      return name.startsWith("keep-voice-7") ? response(bad()) : response(valid(name));
    });
    vi.stubGlobal("fetch", initial);
    await expect(transcribeTimedAudio(blob,"audio/wav",undefined,undefined,{checkpoint})).rejects.toThrow("6 of 7 sections");
    expect(checkpoint.size).toBe(6);
    const calls: string[] = [];
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const fd = init.body as FormData;
      const name = (fd.get("file") as File).name;
      calls.push(name);
      expect(name).toBe("keep-voice-7-repair.wav");
      expect(fd.get("timing")).toBe("segment");
      const transcript = "We love you so much.";
      return new Response(JSON.stringify({transcript,words:[],segments:[{text:transcript,start:2,end:4}]}));
    });
    vi.stubGlobal("fetch", fetch);
    const progress = vi.fn();
    const result = await transcribeTimedAudio(blob,"audio/wav",undefined,progress,{checkpoint,troubleshooting:true});
    expect(calls).toEqual(["keep-voice-7-repair.wav"]);
    expect(result.words.at(-1)).toEqual({word:"We love you so much.",start:108.5,end:110.5,phrase:true});
    expect(result.words.slice(0,12).map(w=>w.start)).toEqual([0.4,1.2,18.4,19.2,36.4,37.2,54.4,55.2,72.4,73.2,90.4,91.2]);
    expect(progress).toHaveBeenLastCalledWith(7,7);
  });

  it("splits a difficult trailing section into independently measured short phrases", async () => {
    const {blob} = fakeVoice(120);
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const fd = init.body as FormData;
      const name = (fd.get("file") as File).name;
      if (!name.startsWith("keep-voice-7")) return response(valid(name));
      if (/7-repair-\d+\.wav$/.test(name)) {
        const text = "Our favorite memories.";
        return new Response(JSON.stringify({transcript:text,words:[],segments:[{text,start:1.2,end:2}]}));
      }
      return response(bad());
    });
    vi.stubGlobal("fetch", fetch);
    const result = await transcribeTimedAudio(blob,"audio/wav");
    const tail = result.words.filter(w=>w.phrase);
    expect(tail.length).toBeGreaterThan(1);
    expect(tail[0]!.start).toBeCloseTo(108.2,2);
    expect(tail.at(-1)!.end).toBeLessThanOrEqual(120);
    expect(tail.every((w,i)=>i===0||w.start>=tail[i-1]!.end)).toBe(true);
  });

  it("rejects hallucinated words that are entirely inside temporary added silence", async () => {
    const {blob} = fakeVoice(6);
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const name = ((init.body as FormData).get("file") as File).name;
      return name.includes("repair") ? response([{word:"hallucinated",start:0.1,end:0.3}]) : response(bad());
    });
    vi.stubGlobal("fetch", fetch);
    await expect(transcribeTimedAudio(blob,"audio/wav")).rejects.toThrow("section 1 of 1");
  });

  it("recovers a short final section from locally measured speech edges when both recognizers agree on the words", async () => {
    const {blob} = fakeVoice(113);
    const text = "Thank you for everything Mom.";
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const fd = init.body as FormData;
      const name = (fd.get("file") as File).name;
      if (!name.startsWith("keep-voice-7")) return response(valid(name));
      if (fd.get("action") === "transcribe") return new Response(JSON.stringify({transcript:text}));
      return new Response(JSON.stringify({transcript:text,words:text.split(" ").map(word=>({word,start:1,end:1})),segments:[]}));
    });
    vi.stubGlobal("fetch", fetch);
    const result = await transcribeTimedAudio(blob,"audio/wav");
    expect(result.usedClipAlignment).toBe(true);
    const tail = result.words.at(-1)!;
    expect(tail.word).toBe(text);
    expect(tail.phrase).toBe(true);
    expect(tail.start).toBeGreaterThanOrEqual(108);
    expect(tail.end).toBeLessThanOrEqual(113);
    expect(captionTimingIsBroken(result.words,groupTimedWords(result.words),113)).toBe(false);
  });

  it("anchors a recovered phrase to measured active audio, not uniformly spaced text", async () => {
    const {blob} = fakeVoice(3,false,{start:0.6,end:2.2});
    const transcript = "You are loved.";
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const fd = init.body as FormData;
      return fd.get("action") === "transcribe"
        ? new Response(JSON.stringify({transcript}))
        : new Response(JSON.stringify({transcript,words:transcript.split(" ").map(word=>({word,start:1,end:1})),segments:[]}));
    });
    vi.stubGlobal("fetch", fetch);
    const result = await transcribeTimedAudio(blob,"audio/wav");
    expect(result.words).toEqual([{word:transcript,start:0.54,end:2.26,phrase:true}]);
    expect(result.usedClipAlignment).toBe(true);
  });

  it("refuses a local phrase fallback when the independent recognizer disagrees", async () => {
    const {blob} = fakeVoice(3,false,{start:0.6,end:2.2});
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const fd = init.body as FormData;
      return fd.get("action") === "transcribe"
        ? new Response(JSON.stringify({transcript:"Different words"}))
        : new Response(JSON.stringify({transcript:"You are loved",words:bad(),segments:[]}));
    });
    vi.stubGlobal("fetch", fetch);
    await expect(transcribeTimedAudio(blob,"audio/wav")).rejects.toThrow("section 1 of 1");
  });

  it("recovers section four of a 90-second Keep from contextual audio without reprocessing the four verified sections", async () => {
    const {blob} = fakeVoice(90);
    const checkpoint: CaptionSyncCheckpoint = new Map();
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      const name = ((init.body as FormData).get("file") as File).name;
      return name.startsWith("keep-voice-4") ? response(bad()) : response(valid(name));
    }));
    await expect(transcribeTimedAudio(blob,"audio/wav",undefined,undefined,{checkpoint})).rejects.toThrow("4 of 5 sections");
    expect(checkpoint.size).toBe(4);
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      const fd = init.body as FormData;
      const name = (fd.get("file") as File).name;
      calls.push(name);
      if (name === "keep-voice-4-repair-1-verify.wav") {
        return new Response(JSON.stringify({transcript:"Always here."}));
      }
      if (name === "keep-voice-4-repair-1-context.wav") {
        // The failed clip begins at 54s, context begins at 53.25s.
        // The neighboring words must never be copied into this section.
        return response([
          {word:"before", start:0.1,end:0.4},
          {word:"Always", start:0.95,end:1.3},
          {word:"here.", start:1.4,end:1.8},
          {word:"after", start:3.4,end:3.7},
        ]);
      }
      if (/4-repair-[2-9]\.wav$/.test(name)) {
        return response([{word:"continued",start:1.8,end:2.1}]);
      }
      return response(bad());
    }));
    const result = await transcribeTimedAudio(blob,"audio/wav",undefined,undefined,{checkpoint,troubleshooting:true});
    expect(calls.every(name=>name.startsWith("keep-voice-4"))).toBe(true);
    expect(result.words).toContainEqual({word:"Always",start:54.2,end:54.55});
    expect(result.words).toContainEqual({word:"here.",start:54.65,end:55.05});
    expect(result.transcript).not.toMatch(/before|after|wrong/);
    expect(result.words.filter(w=>w.word.startsWith("keep-voice")).map(w=>w.start)).toEqual([0.4,18.4,36.4,72.4]);
  });

  it("accepts dense measured phrases with over eighteen words without inventing word times", async () => {
    const {blob} = fakeVoice(18);
    const phrases = Array.from({length:4}, (_, i) => ({
      text: Array.from({length:i === 3 ? 17 : 20}, (_, j) => `word${i}-${j}`).join(" "),
      start: i*4.4 + .2, end: i*4.4 + 4.2,
    }));
    const transcript = phrases.map(p=>p.text).join(" ");
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      const name = ((init.body as FormData).get("file") as File).name;
      if (name.startsWith("keep-voice-caption-phrase")) return response(bad());
      return new Response(JSON.stringify({transcript, words:bad(), segments:phrases}));
    }));
    const result = await transcribeTimedAudio(blob,"audio/wav");
    expect(result.words).toEqual(phrases.map(({text,...bounds})=>({word:text,...bounds,start:Number(bounds.start.toFixed(3)),end:Number(bounds.end.toFixed(3)),phrase:true})));
    const cues = groupTimedWords(result.words);
    expect(cues.map(c=>c.text).join(" ")).toBe(transcript);
    expect(cues.every(c=>c.text.split(" ").length <= 5)).toBe(true);
    expect(captionTimingIsBroken(result.words,cues,18)).toBe(false);
  });

  it("recovers section four with slower recognition after both ordinary timing streams fail", async () => {
    const {blob,liveContext} = fakeVoice(90.482);
    const checkpoint: CaptionSyncCheckpoint = new Map();
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      const name = ((init.body as FormData).get("file") as File).name;
      return name.startsWith("keep-voice-4") ? response(bad()) : response(valid(name));
    }));
    await expect(transcribeTimedAudio(blob,"audio/wav",undefined,undefined,{checkpoint})).rejects.toThrow("4 of 5 sections");
    expect(checkpoint.size).toBe(4);
    const calls:string[]=[];
    vi.stubGlobal("fetch", vi.fn(async (_url:string, init:RequestInit) => {
      const file=(init.body as FormData).get("file") as File;
      calls.push(file.name);
      if (file.name === "keep-voice-4-repair-slow.wav") {
        expect(file.size).toBe(44+24*16000*2);
        return response([{word:"Keep",start:1.2,end:1.6},{word:"going",start:2,end:2.4}]);
      }
      return response(bad());
    }));
    const result=await transcribeTimedAudio(blob,"audio/wav",undefined,undefined,{checkpoint,troubleshooting:true});
    expect(calls.every(n=>n.startsWith("keep-voice-4"))).toBe(true);
    expect(result.words).toContainEqual({word:"Keep",start:54.9,end:55.2});
    expect(result.words).toContainEqual({word:"going",start:55.5,end:55.8});
    expect(result.words.filter(w=>w.word.startsWith("keep-voice")).map(w=>w.start)).toEqual([.4,18.4,36.4,72.4]);
    expect(result.audioDurationSec).toBe(90.482);
    expect(liveContext).not.toHaveBeenCalled();
  });

  it("rejects slowed recognition timestamps outside the original recording", async () => {
    const {blob}=fakeVoice(6);
    vi.stubGlobal("fetch",vi.fn(async (_url:string,init:RequestInit)=>{
      const name=((init.body as FormData).get("file") as File).name;
      return response(name.includes("-slow") ? [{word:"outside",start:9,end:10}] : bad());
    }));
    await expect(transcribeTimedAudio(blob,"audio/wav",undefined,undefined,{troubleshooting:true})).rejects.toThrow("section 1 of 1");
  });

  it("rejects contextual audio if the independent clip text or boundary is not verified", async () => {
    const {blob} = fakeVoice(10);
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const fd = init.body as FormData;
      const name = (fd.get("file") as File).name;
      if (fd.get("action") === "transcribe") return new Response(JSON.stringify({transcript:"You are loved."}));
      if (name.endsWith("-context.wav")) return response([{word:"Different",start:1,end:1.4}]);
      return response(bad());
    });
    vi.stubGlobal("fetch", fetch);
    await expect(transcribeTimedAudio(blob,"audio/wav")).rejects.toThrow("section 1 of 1");
  });

  it("does not repeat a previous failure when the user requests troubleshooting on an apparently valid track", async () => {
    const {blob} = fakeVoice(6);
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const fd = init.body as FormData;
      expect((fd.get("file") as File).name).toBe("keep-voice-1-repair.wav");
      expect(fd.get("timing")).toBe("segment");
      return new Response(JSON.stringify({transcript:"Thanks Mom",words:[],segments:[{text:"Thanks Mom",start:2,end:3}]}));
    });
    vi.stubGlobal("fetch",fetch);
    const result = await transcribeTimedAudio(blob,"audio/wav",undefined,undefined,{troubleshooting:true});
    expect(result.words).toEqual([{word:"Thanks Mom",start:0.5,end:1.5,phrase:true}]);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("uses the nearby timestamp anchor to repair an isolated zero-duration word", async () => {
    const {blob} = fakeVoice(10);
    const first = [{word:"The",start:0.3,end:0.3},{word:"words",start:0.65,end:0.9},{word:"are",start:1.3,end:1.4},{word:"here",start:1.8,end:2.2}];
    const fetch = vi.fn(async () => response(first));
    vi.stubGlobal("fetch",fetch);
    const result = await transcribeTimedAudio(blob,"audio/wav");
    expect(fetch).toHaveBeenCalledOnce();
    expect(result.words[0]).toEqual({word:"The",start:0.3,end:0.42});
    expect(result.words.slice(1)).toEqual(first.slice(1));
  });
  it("handles an isolated zero-length word sharing its neighbor's actual start", async () => {
    const {blob} = fakeVoice(10);
    const first = [
      ...Array.from({length:10}, (_,i) => ({word:`word${i}`,start:i*0.4,end:i*0.4+0.3})),
      {word:"we",start:5.76,end:5.76},
      {word:"will",start:5.76,end:5.98},
      {word:"pause",start:5.98,end:6.26},
    ];
    const fetch = vi.fn(async () => response(first));
    vi.stubGlobal("fetch",fetch);
    const result = await transcribeTimedAudio(blob,"audio/wav");
    expect(fetch).toHaveBeenCalledOnce();
    expect(result.words[10]!.start).toBe(5.76);
    expect(result.words[10]!.end).toBeCloseTo(5.833,3);
    expect(result.words[11]!.start).toBe(result.words[10]!.end);
    expect(result.words[11]!.end).toBe(5.98);
    expect(result.words[12]).toEqual(first[12]);
  });
  it("rejects unresolved collapsed timestamps instead of inventing uniformly spaced captions", async () => {
    const {blob} = fakeVoice(10);
    const fetch = vi.fn(async () => response(bad()));
    vi.stubGlobal("fetch",fetch);
    await expect(transcribeTimedAudio(blob,"audio/wav")).rejects.toThrow("section 1 of 1");
    expect(fetch.mock.calls.length).toBeLessThanOrEqual(7);
  });
  it("does not invent words for a silent recording", async () => {
    const {blob} = fakeVoice(10,true);
    const fetch = vi.fn();
    vi.stubGlobal("fetch",fetch);
    await expect(transcribeTimedAudio(blob,"audio/wav")).rejects.toThrow("No spoken words");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("retries a bad short recording without the script prompt", async () => {
    const {blob} = fakeVoice(7);
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const fd = init.body as FormData;
      return response(fd.has("prompt") ? bad() : valid("correct"));
    });
    vi.stubGlobal("fetch",fetch);
    const result = await transcribeTimedAudio(blob,"audio/wav","script");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(result.transcript).toBe("correct spoken");
  });

  it("recovers section 3 of a seven-section voice using measured phrase boundaries, not estimated words", async () => {
    const {blob} = fakeVoice(120);
    const files: string[] = [];
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const fd = init.body as FormData;
      const name = (fd.get("file") as File).name;
      files.push(name);
      if (name !== "keep-voice-3.wav") return response(valid(name));
      const segments = [{text:"I remember that day.",start:0.7,end:2.85},{text:"You were always there.",start:7.1,end:9.4}];
      const transcript = segments.map(s => s.text).join(" ");
      return new Response(JSON.stringify({transcript,words:transcript.split(" ").map(word=>({word,start:1,end:1})),segments}));
    });
    vi.stubGlobal("fetch",fetch);
    const result = await transcribeTimedAudio(blob,"audio/wav");
    expect(files).toEqual(Array.from({length:7},(_,i)=>`keep-voice-${i+1}.wav`));
    const phrases = result.words.filter(w=>w.phrase);
    expect(phrases).toEqual([
      {word:"I remember that day.",start:36.7,end:38.85,phrase:true},
      {word:"You were always there.",start:43.1,end:45.4,phrase:true},
    ]);
    for (const limit of [2,5,8]) {
      const cues = groupTimedWords(result.words, limit);
      expect(cues).toContainEqual({text:"I remember that day.",start:36.7,end:38.85});
      expect(cues).toContainEqual({text:"You were always there.",start:43.1,end:45.4});
      expect(captionTimingIsBroken(result.words,cues,120)).toBe(false);
    }
  });
  it("refines an oversized opening phrase with measured words from only its own audio window", async () => {
    const {blob} = fakeVoice(12);
    const text = "I hope you know how much we love you.";
    const tail = {word:"Always.",start:9,end:10};
    const terms = text.split(" ");
    const measured = terms.map((word,i)=>({word,start:1.1+i*.4,end:1.35+i*.4}));
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const fd = init.body as FormData;
      const name = (fd.get("file") as File).name;
      if (name === "keep-voice-caption-phrase-1.wav") return response(measured);
      return new Response(JSON.stringify({transcript:text+" "+tail.word,words:bad(),
        segments:[{text,start:0.5,end:5},{text:tail.word,start:tail.start,end:tail.end}]}));
    });
    vi.stubGlobal("fetch",fetch);
    const result = await transcribeTimedAudio(blob,"audio/wav");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(result.words.slice(0,-1)).toEqual(measured.map(w=>({word:w.word,start:Number((w.start-.5).toFixed(3)),end:Number((w.end-.5).toFixed(3))})));
    expect(result.words.at(-1)).toEqual({...tail,phrase:true});
    expect(groupTimedWords(result.words).every(c=>c.text.split(/\s+/).length<=5)).toBe(true);
  });
  it("retains measured phrase bounds if a refinement changes any words", async () => {
    const {blob} = fakeVoice(8);
    const text = "I hope you know how much we love you.";
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const name = ((init.body as FormData).get("file") as File).name;
      if (name.includes("caption-phrase")) return response(valid("different"));
      return new Response(JSON.stringify({transcript:text,words:bad(),segments:[{text,start:0.5,end:5}]}));
    });
    vi.stubGlobal("fetch",fetch);
    const result = await transcribeTimedAudio(blob,"audio/wav");
    expect(result.words).toEqual([{word:text,start:.5,end:5,phrase:true}]);
    const cues = groupTimedWords(result.words);
    expect(cues.map(c=>c.text).join(" ")).toBe(text);
    expect(cues[0]!.start).toBe(.5);
    expect(cues.at(-1)!.end).toBe(5);
  });
  it("refines phrases beyond the first eight, including the final contributor", async () => {
    const {blob} = fakeVoice(58);
    const text = "This is a very special memory.";
    const sections = [{offset:0,length:18}, {offset:18,length:18}, {offset:36,length:22}];
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const name = ((init.body as FormData).get("file") as File).name;
      if (name.includes("caption-phrase")) {
        return response(text.split(" ").map((word,i)=>({word,start:1.1+i*.35,end:1.3+i*.35})));
      }
      const {length} = sections[Number(name.match(/(\d+)\.wav$/)![1])-1]!;
      const segments = Array.from({length:Math.floor(length/4)},(_,i)=>({text,start:i*4+.2,end:i*4+3}));
      return new Response(JSON.stringify({transcript:segments.map(s=>s.text).join(" "),words:bad(),segments}));
    });
    vi.stubGlobal("fetch",fetch);
    const result = await transcribeTimedAudio(blob,"audio/wav");
    expect(fetch.mock.calls.some(([,init])=>((init.body as FormData).get("file") as File).name==="keep-voice-caption-phrase-10.wav")).toBe(true);
    expect(result.words.every(w=>!w.phrase)).toBe(true);
    expect(result.words.at(-1)!.start).toBeGreaterThan(50);
  });

  it("splits collaborative recordings at measured speaker handoffs", async () => {
    const {blob} = fakeVoice(40);
    const fetch = vi.fn(async (_url:string,init:RequestInit)=>response(valid(((init.body as FormData).get("file") as File).name)));
    vi.stubGlobal("fetch",fetch);
    const result=await transcribeTimedAudio(blob,"audio/wav",undefined,undefined,{speakerHandoffs:[11.25,24.5]});
    expect(result.words.filter(w=>w.word.startsWith("keep-voice")).map(w=>w.start)).toEqual([0.4,11.65,24.9]);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("prefers usable individual word timestamps over a phrase", async () => {
    const {blob} = fakeVoice(6);
    const fetch = vi.fn(async () => new Response(JSON.stringify({
      transcript:"correct spoken",words:valid("correct"),segments:[{text:"correct spoken",start:0.2,end:1.8}]
    })));
    vi.stubGlobal("fetch",fetch);
    const result = await transcribeTimedAudio(blob,"audio/wav");
    expect(result.words).toEqual(valid("correct"));
    expect(fetch).toHaveBeenCalledOnce();
  });
  it("requests segment-only timing if both timestamp streams initially fail", async () => {
    const {blob} = fakeVoice(6);
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const fd = init.body as FormData;
      const transcript = "You were always there.";
      return new Response(JSON.stringify({transcript,words:bad(),
        segments:[{text:transcript,start:0.6,end:fd.get("timing")==="segment"?3:0.6}]}));
    });
    vi.stubGlobal("fetch",fetch);
    const result = await transcribeTimedAudio(blob,"audio/wav");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(result.words).toEqual([{word:"You were always there.",start:0.6,end:3,phrase:true}]);
  });
  it("rejects invalid or incomplete measured phrases", async () => {
    const {blob} = fakeVoice(6);
    for (const segments of [
      [{text:"You were there.",start:0.5,end:0.5}],
      [{text:"You were there.",start:3,end:1}],
      [{text:"You were there.",start:1,end:20}],
      [{text:"You were",start:0.5,end:1}],
      [{text:"You were",start:0.5,end:3},{text:"there.",start:1,end:4}],
    ]) {
      const fetch = vi.fn(async () => new Response(JSON.stringify({transcript:"You were there.",words:bad(),segments})));
      vi.stubGlobal("fetch",fetch);
      await expect(transcribeTimedAudio(blob,"audio/wav")).rejects.toThrow("section 1 of 1");
    }
  });
  it("preserves an actual pause when the recognizer explicitly confirms no speech in a section", async () => {
    const {blob} = fakeVoice(54);
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const name = ((init.body as FormData).get("file") as File).name;
      return name==="keep-voice-2.wav" ? new Response(JSON.stringify({transcript:"",words:[],segments:[],noSpeech:true})) : response(valid(name));
    });
    vi.stubGlobal("fetch",fetch);
    const result = await transcribeTimedAudio(blob,"audio/wav");
    expect(result.words.map(w=>w.start)).toEqual([0.4,1.2,36.4,37.2]);
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it("does not skip a section when its no-speech metadata is missing or inconsistent", async () => {
    const {blob} = fakeVoice(6);
    const fetch = vi.fn(async () => new Response(JSON.stringify({transcript:"words",words:[],segments:[],noSpeech:true})));
    vi.stubGlobal("fetch",fetch);
    await expect(transcribeTimedAudio(blob,"audio/wav")).rejects.toThrow("section 1 of 1");
  });
});

describe("caption provider availability", () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it.each([401, 403, 429, 503])("stops after one HTTP %s instead of retrying every slice", async (status) => {
    const {blob}=fakeVoice(63);
    const fetch=vi.fn(async () => new Response("unavailable",{status}));
    vi.stubGlobal("fetch",fetch);
    await expect(transcribeTimedAudio(blob,"audio/wav")).rejects.toThrow("Automatic captions are unavailable right now. Your recording is safe.");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("keeps completed timestamp batches if service fails mid-recording", async () => {
    const {blob}=fakeVoice(63);
    const checkpoint: CaptionSyncCheckpoint = new Map();
    const fetch=vi.fn()
      .mockResolvedValueOnce(response(valid("Hello")))
      .mockResolvedValueOnce(new Response("unavailable",{status:503}));
    vi.stubGlobal("fetch",fetch);
    await expect(transcribeTimedAudio(blob,"audio/wav",undefined,undefined,{checkpoint})).rejects.toThrow("Your recording is safe");
    expect(checkpoint.size).toBe(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("aborts a stalled upload and exits instead of silently repeating it",async () => {
    vi.useFakeTimers();
    const {blob}=fakeVoice(5);
    const fetch=vi.fn((_url: string,_init: RequestInit) => new Promise<Response>(()=>{}));
    vi.stubGlobal("fetch",fetch);
    const error=expect(transcribeTimedAudio(blob,"audio/wav")).rejects.toThrow("Caption matching took too long");
    await vi.advanceTimersByTimeAsync(25_000);
    await error;
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]?.[1].signal?.aborted).toBe(true);
  });
});
