import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { createKeepVoiceMix, playMusicSample, stopMusicSample } from "@/lib/keep-audio";
import { createSoundtrackTransport, createStandaloneSoundtrack } from "@/lib/keep-soundtrack-transport";
import { KEEP_VOICE_ATTACK_SECONDS } from "../../supabase/functions/keep-render/composition";
import { soundtrackIntegrity } from "../../supabase/functions/keep-render/soundtrack";
const param = () => ({
  value: 0,
  cancelScheduledValues: vi.fn(),
  setValueAtTime: vi.fn(),
  linearRampToValueAtTime: vi.fn(),
  setTargetAtTime: vi.fn(),
});
const node = () => ({
  gain: param(),
  frequency: param(),
  Q: param(),
  threshold: param(),
  knee: param(),
  ratio: param(),
  attack: param(),
  release: param(),
  connect: vi.fn(),
  disconnect: vi.fn(),
});
const pcm = (duration = 180.035917, sampleRate = 44100, numberOfChannels = 2) => ({
  duration,
  sampleRate,
  numberOfChannels,
  length: Math.round(duration * sampleRate),
});
const source = () => ({
  ...node(),
  playbackRate: param(),
  detune: param(),
  buffer: null as unknown,
  loop: false,
  start: vi.fn(),
  stop: vi.fn(),
  onended: null as (() => void) | null,
});
function harness() {
  const media: HTMLMediaElement[] = [],
    gains: ReturnType<typeof node>[] = [],
    sources: ReturnType<typeof source>[] = [],
    contexts: FakeAudioContext[] = [];
  let lastPath = "";
  const fetcher = vi.fn(async (path: string, _options: RequestInit) => {
    lastPath = path;
    return {
      ok: true,
      arrayBuffer: async () => Uint8Array.from(readFileSync("public" + path)).buffer,
    };
  });
  const decode = vi.fn(async () => pcm(lastPath.includes("intentional") ? 300.042417 : 180.035917));
  class FakeAudioContext extends EventTarget {
    currentTime = 0;
    state = "suspended";
    sampleRate = 44100;
    destination = node();
    constructor(readonly options?: AudioContextOptions) {
      super();
      contexts.push(this);
    }
    createMediaElementSource = (element: HTMLMediaElement) => {
      media.push(element);
      return node();
    };
    createBufferSource = () => {
      const n = source();
      sources.push(n);
      return n;
    };
    createBiquadFilter = () => node();
    createDynamicsCompressor = () => node();
    createGain = () => {
      const gain = node();
      gains.push(gain);
      return gain;
    };
    decodeAudioData = decode;
    resume = vi.fn(async () => {
      this.state = "running";
      this.dispatchEvent(new Event("statechange"));
    });
    suspend = vi.fn(async () => {
      this.state = "suspended";
      this.dispatchEvent(new Event("statechange"));
    });
    close = vi.fn(async () => {
      this.state = "closed";
    });
  }
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("fetch", fetcher);
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  return { media, gains, sources, contexts, fetcher, decode, pause, FakeAudioContext };
}
afterEach(() => {
  stopMusicSample();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it("gates narration startup and stalls independently from the original PCM score", async () => {
  const { gains, sources, contexts } = harness();
  const narration = new Audio(),
    mix = createKeepVoiceMix(narration, "Piano", "Balanced", 100)!;
  const gate = gains[2]!.gain;
  await mix.play();
  await mix.play();
  expect(sources).toHaveLength(1);
  expect(gate.value).toBe(0);
  narration.dispatchEvent(new Event("playing"));
  expect(gate.setValueAtTime).toHaveBeenLastCalledWith(0, 0);
  expect(gate.linearRampToValueAtTime).toHaveBeenLastCalledWith(1, KEEP_VOICE_ATTACK_SECONDS);
  // Duplicate playing/waiting events must not introduce abrupt gate jumps.
  narration.dispatchEvent(new Event("playing"));
  expect(gate.linearRampToValueAtTime).toHaveBeenCalledTimes(1);
  contexts[0]!.currentTime = 1;
  narration.dispatchEvent(new Event("waiting"));
  expect(gate.setValueAtTime).toHaveBeenLastCalledWith(1, 1);
  expect(gate.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, 1.025);
  narration.dispatchEvent(new Event("waiting"));
  expect(gate.linearRampToValueAtTime).toHaveBeenCalledTimes(2);
  contexts[0]!.currentTime = 1.0125;
  narration.dispatchEvent(new Event("playing"));
  expect(gate.setValueAtTime.mock.calls.at(-1)![0]).toBeCloseTo(0.5);
  expect(gate.linearRampToValueAtTime).toHaveBeenCalledTimes(3);
  await mix.stop();
  narration.dispatchEvent(new Event("playing"));
  expect(gate.linearRampToValueAtTime).toHaveBeenCalledTimes(3);
});
it("uses the verified buffered transport for films, and a native original-file audition on the tap", async () => {
  const { contexts } = harness();
  const mix = createKeepVoiceMix(new Audio(), "Piano", "Balanced", 100, 3, {}, false, undefined, true)!;
  await mix.play();
  expect(contexts[0]!.options).toEqual({ latencyHint: "playback" });
  await mix.stop();
  const session = { type: "ambient" };
  vi.stubGlobal("navigator", { audioSession: session });
  let tapped = false;
  let audition: HTMLMediaElement | undefined;
  vi.mocked(HTMLMediaElement.prototype.play).mockImplementation(function(this: HTMLMediaElement) {
    expect(session.type).toBe("playback");
    expect(tapped).toBe(false);
    audition = this;
    return Promise.resolve();
  });
  const promise = playMusicSample("Piano");
  tapped = true;
  await promise;
  expect(audition?.getAttribute("src")).toBe("/audio/piano.mp3");
  expect(audition?.playbackRate).toBe(1);
  expect(audition?.muted).toBe(false);
  expect(contexts).toHaveLength(1);
  stopMusicSample();
  expect(session.type).toBe("ambient");
});
it("keeps completed Keep voice processing fixed and avoids unused live worklet and creative effects", async () => {
  const { FakeAudioContext } = harness();
  const addModule = vi.fn(async () => {});
  const createWaveShaper = vi.fn(() => ({ ...node(), curve: null }));
  const createConvolver = vi.fn(() => ({ ...node(), buffer: null }));
  class ProfileContext extends FakeAudioContext {
    audioWorklet = { addModule };
    createWaveShaper = createWaveShaper;
    createConvolver = createConvolver;
    createBuffer = (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) });
  }
  vi.stubGlobal("AudioContext", ProfileContext);
  vi.stubGlobal("AudioWorkletNode", class {});
  const natural = createKeepVoiceMix(new Audio(), "Piano", "Balanced", 100, 3, {voiceTone:"natural"}, false, undefined, true)!;
  expect(addModule).not.toHaveBeenCalled();
  expect(createWaveShaper).not.toHaveBeenCalled();
  expect(createConvolver).not.toHaveBeenCalled();
  await natural.stop();
  const vintage = createKeepVoiceMix(new Audio(), "Piano", "Balanced", 100, 3, {voiceTone:"vintage",voiceTreatmentVersion:2}, false, undefined, true)!;
  expect(createWaveShaper).toHaveBeenCalledTimes(1);
  expect(createConvolver).not.toHaveBeenCalled();
  await vintage.stop();
  const dreamscape = createKeepVoiceMix(new Audio(), "Piano", "Balanced", 100, 3, {voiceTone:"dreamscape"}, false, undefined, true)!;
  expect(createConvolver).toHaveBeenCalledTimes(1);
  expect(addModule).not.toHaveBeenCalled();
  await dreamscape.stop();
});
it("holds the true soundtrack attack level when pausing during its first few samples on WebKit", async () => {
  const { FakeAudioContext, gains, sources } = harness();
  const ctx = new FakeAudioContext();
  const transport = createSoundtrackTransport(ctx as unknown as AudioContext, ctx.destination as unknown as AudioNode, "Piano", 100);
  await transport.play();
  ctx.currentTime = 0.01;
  transport.pause();
  expect(gains[0]!.gain.setValueAtTime.mock.calls.at(-1)![0]).toBeCloseTo(0.4);
  expect(gains[0]!.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, 0.035);
  expect(sources[0]!.stop).toHaveBeenLastCalledWith(0.035);
  await transport.play();
  expect(sources[1]!.start).toHaveBeenCalledWith(0.035, 0.01);
  transport.stop();
});
it("does not cancel the song's volume envelope while its source is fading out on a stall", async () => {
  const { gains, contexts } = harness();
  const mix = createKeepVoiceMix(new Audio(), "Piano", "Balanced", 100)!;
  await mix.play();
  // Music envelope is the gain directly preceding the source gate.
  const envelope = gains.at(-2)!.gain;
  const cancels = envelope.cancelScheduledValues.mock.calls.length;
  contexts[0]!.currentTime = 1.25;
  await mix.pause();
  expect(envelope.cancelScheduledValues).toHaveBeenCalledTimes(cancels);
  await mix.stop();
});
it("forty caption corrections, voice treatments, fades, mutes and balance changes never recreate, retime or re-decode music", async () => {
  const { media, sources, contexts, fetcher, decode } = harness();
  const voice = new Audio(),
    mix = createKeepVoiceMix(voice, "Piano", "Balanced", 125, 2.8)!;
  await mix.play();
  const music = sources[0]!,
    original = music.buffer;
  expect(media).toEqual([voice]);
  expect(fetcher).toHaveBeenCalledWith(
    "/audio/piano.mp3",
    expect.objectContaining({ integrity: soundtrackIntegrity("Piano") }),
  );
  expect(music.playbackRate.value).toBe(1);
  expect(music.detune.value).toBe(0);
  expect(music.loop).toBe(false);
  for (let i = 0; i < 40; i++) {
    contexts[0]!.currentTime = i + 5;
    mix.setNarrationDuration(125 + i / 100);
    mix.restartMusic("Piano", i % 2 ? "Soft" : "Full", {
      ducking: i % 2 === 0,
      fadeOut: 2 + i / 100,
    });
    mix.setTrackMutes(false, i % 2 === 0);
    mix.setLevels(50 + i, 70 - i);
    mix.setVoiceTone(i % 2 ? "dreamscape" : "radio");
  }
  expect(sources).toHaveLength(1);
  expect(music.start).toHaveBeenCalledTimes(1);
  expect(music.stop).not.toHaveBeenCalled();
  expect(music.buffer).toBe(original);
  expect(decode).toHaveBeenCalledTimes(1);
  expect(music.playbackRate.value).toBe(1);
  expect(music.detune.value).toBe(0);
  await mix.stop();
});
it("shortens the signature's musical tail without restarting the original soundtrack", async () => {
  const { gains, sources, contexts, decode } = harness();
  const mix = createKeepVoiceMix(new Audio(), "Piano", "Balanced", 30, 3.2, {}, false, undefined, true, 8)!;
  await mix.play();
  const envelope = gains.at(-2)!.gain;
  expect(envelope.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, 41.2);
  contexts[0]!.currentTime = 10;
  mix.setNarrationDuration(30, 3.2, 6.1);
  expect(envelope.linearRampToValueAtTime.mock.calls.at(-1)![0]).toBe(0);
  expect(envelope.linearRampToValueAtTime.mock.calls.at(-1)![1]).toBeCloseTo(39.3);
  expect(sources).toHaveLength(1);
  expect(sources[0]!.start).toHaveBeenCalledOnce();
  expect(sources[0]!.stop).not.toHaveBeenCalled();
  expect(decode).toHaveBeenCalledOnce();
  await mix.stop();
});
it("forty pauses/resumes preserve exact offsets and reuse one decoded buffer and hardware session", async () => {
  const { contexts, sources, decode } = harness();
  const mix = createKeepVoiceMix(new Audio(), "Piano", "Balanced", 125)!;
  await mix.play();
  let offset = 0;
  for (let i = 0; i < 40; i++) {
    const old = sources.at(-1)!;
    const [start] = old.start.mock.calls[0]!;
    contexts[0]!.currentTime = Number(start) + 1.25;
    offset += 1.25;
    await mix.pause();
    await mix.pause();
    await mix.play();
    await mix.play();
    const next = sources.at(-1)!;
    expect(next.start.mock.calls[0]![1]).toBeCloseTo(offset, 5);
    expect(next.start.mock.calls[0]![0]).toBeGreaterThanOrEqual(old.stop.mock.calls[0]![0]);
    expect(next.buffer).toBe(sources[0]!.buffer);
    expect(next.playbackRate.value).toBe(1);
    expect(next.detune.value).toBe(0);
    old.onended?.();
  }
  expect(sources).toHaveLength(41);
  expect(decode).toHaveBeenCalledTimes(1);
  expect(contexts[0]!.resume).toHaveBeenCalledTimes(1);
  expect(contexts[0]!.suspend).not.toHaveBeenCalled();
  await mix.stop();
  expect(contexts[0]!.close).toHaveBeenCalledTimes(1);
});
it("scrubs the exact same PCM and only replaces it when the creator explicitly changes songs", async () => {
  const { sources, fetcher, decode } = harness();
  const mix = createKeepVoiceMix(new Audio(), "Piano", "Balanced", 105, 2.8)!;
  await mix.play();
  await mix.pause();
  mix.seekNarration(61);
  await mix.play();
  expect(sources.at(-1)!.start.mock.calls[0]![1]).toBeCloseTo(63.8);
  expect(decode).toHaveBeenCalledTimes(1);
  await mix.pause();
  mix.restartMusic("Cinematic", "Balanced");
  await mix.play();
  expect(sources.at(-1)!.start.mock.calls[0]![1]).toBeCloseTo(63.8);
  expect(fetcher.mock.calls.map(([path]) => path)).toEqual([
    "/audio/piano.mp3",
    "/audio/cinematic.mp3",
  ]);
  expect(decode).toHaveBeenCalledTimes(2);
  await mix.stop();
});
it("only repeats the original at its actual final sample for longer Keeps", async () => {
  const { FakeAudioContext, sources } = harness();
  const ctx = new FakeAudioContext();
  const transport = createSoundtrackTransport(
    ctx as unknown as AudioContext,
    ctx.destination as unknown as AudioNode,
    "Piano",
    440,
  );
  transport.seek(205);
  await transport.play();
  expect(sources[0]!.loop).toBe(true);
  expect(sources[0]!.start.mock.calls[0]![1]).toBeCloseTo(205 - 180.035917);
  transport.stop();
});
it("never revives pending decoding after a pause, even if the user immediately replays", async () => {
  const { sources, decode } = harness();
  let finish!: (value: ReturnType<typeof pcm>) => void;
  decode.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const mix = createKeepVoiceMix(new Audio(), "Hopeful", "Balanced", 105)!;
  const first = mix.play();
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  await mix.pause();
  const second = mix.play();
  finish(pcm());
  await Promise.all([first, second]);
  expect(sources).toHaveLength(1);
  expect(decode).toHaveBeenCalledTimes(1);
  await mix.stop();
});
it("cancels a pending native audition before a film; old audio cannot emerge later", async () => {
  const { sources, contexts } = harness();
  let finish!: () => void;
  let audition!: HTMLMediaElement;
  vi.mocked(HTMLMediaElement.prototype.play).mockImplementationOnce(function(this: HTMLMediaElement) {
    audition = this;
    return new Promise<void>(resolve => { finish = resolve; });
  });
  const stopped = vi.fn();
  const preview = playMusicSample("Piano", 12, stopped);
  expect(finish).toBeTypeOf("function");
  const film = createKeepVoiceMix(new Audio(), "Intentional", "Balanced", 111)!;
  await film.play();
  expect(audition.getAttribute("src")).toBeNull();
  expect(audition.pause).toHaveBeenCalled();
  finish();
  await preview;
  expect(stopped.mock.calls).toEqual([["loading"], ["idle"]]);
  expect(sources).toHaveLength(1);
  expect(sources[0]!.buffer).toMatchObject({ duration: 300.042417 });
  expect(contexts).toHaveLength(1);
  await film.stop();
});

it("switches samples without leaving a stale timer, and surfaces a retryable media error", async () => {
  harness();
  const auditions: HTMLMediaElement[] = [];
  vi.mocked(HTMLMediaElement.prototype.play).mockImplementation(function(this: HTMLMediaElement) {
    auditions.push(this); return Promise.resolve();
  });
  const first = vi.fn(), second = vi.fn();
  await playMusicSample("Piano", 12, first);
  await playMusicSample("Warm + Nostalgic", 12, second);
  expect(first.mock.calls).toEqual([["loading"], ["playing"], ["idle"]]);
  expect(auditions[0]!.getAttribute("src")).toBeNull();
  expect(auditions[1]!.getAttribute("src")).toBe("/audio/warm-nostalgic.mp3");
  auditions[0]!.dispatchEvent(new Event("error"));
  expect(second.mock.calls).toEqual([["loading"], ["playing"]]);
  auditions[1]!.dispatchEvent(new Event("error"));
  expect(second).toHaveBeenCalledWith("idle", expect.stringContaining("try again"));
  expect(auditions[1]!.getAttribute("src")).toBeNull();
});

it.each([pcm(100), pcm(180, 48000), pcm(180, 44100, 1)])(
  "rejects incorrect decoded audio metadata and allows retry",
  async (invalid) => {
    const { sources, decode, fetcher } = harness();
    decode.mockResolvedValueOnce(invalid);
    const mix = createKeepVoiceMix(new Audio(), "Piano", "Balanced", 105)!;
    await expect(mix.play()).rejects.toThrow("quality check");
    expect(sources).toHaveLength(0);
    await mix.play();
    expect(sources).toHaveLength(1);
    expect(fetcher.mock.calls.map(([path]) => path)).toEqual([
      "/audio/piano.mp3",
      "/audio/piano.mp3",
    ]);
    await mix.stop();
  },
);
it("does not substitute another song or decoder when integrity or decoding fails", async () => {
  const { sources, fetcher, decode } = harness();
  fetcher.mockRejectedValueOnce(new Error("integrity mismatch"));
  decode.mockRejectedValueOnce(new Error("decoder unavailable"));
  const mix = createKeepVoiceMix(new Audio(), "Piano", "Soft", 105)!;
  await expect(mix.play()).rejects.toThrow("integrity mismatch");
  await expect(mix.play()).rejects.toThrow("decoder unavailable");
  expect(sources).toHaveLength(0);
  expect(fetcher.mock.calls.every(([path]) => path === "/audio/piano.mp3")).toBe(true);
  await mix.stop();
});
it("an interrupted device audio session pauses both tracks and cannot restart itself", async () => {
  const { sources, contexts, pause } = harness();
  const narration = new Audio(),
    interrupted = vi.fn();
  const mix = createKeepVoiceMix(narration, "Piano", "Balanced", 105, 3, {}, false, interrupted)!;
  await mix.play();
  contexts[0]!.currentTime = 10;
  await contexts[0]!.suspend();
  expect(interrupted).toHaveBeenCalledTimes(1);
  expect(pause.mock.instances).toContain(narration);
  expect(sources[0]!.stop).toHaveBeenCalled();
  await contexts[0]!.resume();
  expect(sources).toHaveLength(1);
  await mix.play();
  expect(sources.at(-1)!.start.mock.calls[0]![1]).toBeCloseTo(10);
  await mix.stop();
});
it("rejects wrong original bytes even if the browser fetch implementation ignored SRI", async () => {
  const { sources, decode } = harness();
  vi.stubGlobal("crypto", { subtle: { digest: vi.fn(async () => new Uint8Array(32).buffer) } });
  const mix = createKeepVoiceMix(new Audio(), "Piano", "Balanced", 105)!;
  await expect(mix.play()).rejects.toThrow("integrity check");
  expect(decode).not.toHaveBeenCalled();
  expect(sources).toHaveLength(0);
  await mix.stop();
});

it("prepares the original soundtrack silently before the recipient gesture and starts its clock only on playback", async () => {
  const { contexts, sources, decode, fetcher } = harness();
  const mix = createKeepVoiceMix(new Audio(), "Piano", "Balanced", 105, 6)!;
  await mix.prepare();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(decode).toHaveBeenCalledTimes(1);
  expect(contexts[0]!.resume).not.toHaveBeenCalled();
  expect(sources).toHaveLength(0);
  expect(mix.musicPosition()).toBe(0);
  // The original button gesture unlocks the audio context.
  await mix.context.resume();
  contexts[0]!.currentTime = 10;
  expect(mix.musicPosition()).toBe(0);
  await mix.play();
  expect(sources).toHaveLength(1);
  expect(sources[0]!.start).toHaveBeenCalledWith(10, 0);
  expect(decode).toHaveBeenCalledTimes(1);
  contexts[0]!.currentTime = 11.5;
  expect(mix.musicPosition()).toBeCloseTo(1.5);
  await mix.pause();
  contexts[0]!.currentTime = 20;
  expect(mix.musicPosition()).toBeCloseTo(1.5);
  await mix.stop();
});

it("activates iOS media playback on the opening tap before resuming Web Audio or starting the original soundtrack", async () => {
  const { contexts, sources } = harness();
  // iOS may advance the Web Audio clock while its ambient audio is silenced.
  // Model the category selection separately from AudioContext.state.
  const session = { type: "auto" };
  vi.stubGlobal("navigator", { audioSession: session });
  const voice = new Audio();
  const mix = createKeepVoiceMix(voice, "Piano", "Balanced", 105, 9, {}, false, undefined, true)!;
  await mix.prepare();
  expect(session.type).toBe("auto");
  expect(sources).toHaveLength(0);
  expect(contexts[0]!.resume).not.toHaveBeenCalled();

  const resume = contexts[0]!.resume.getMockImplementation()!;
  contexts[0]!.resume.mockImplementationOnce(async () => {
    expect(session.type).toBe("playback");
    await resume();
  });
  await mix.unlock(); // Experience your Keep tap.
  expect(session.type).toBe("playback");
  await mix.play();
  expect(sources).toHaveLength(1);
  expect(sources[0]!.start).toHaveBeenCalledWith(0, 0);
  expect(voice.play).not.toHaveBeenCalled(); // narration is still waiting for the dedication
  contexts[0]!.currentTime = 1.3;
  expect(mix.musicPosition()).toBeCloseTo(1.3);
  expect(session.type).toBe("playback");
  await mix.stop();
  expect(session.type).toBe("auto");
});

it("selects the media category even for an already-running context and preserves a newer player's session", async () => {
  const { contexts } = harness();
  const session = { type: "ambient" };
  vi.stubGlobal("navigator", { audioSession: session });
  const a = createKeepVoiceMix(new Audio(), "Piano", "Balanced", 100, 9, {}, false, undefined, true)!;
  const b = createKeepVoiceMix(new Audio(), "Piano", "Balanced", 100, 9, {}, false, undefined, true)!;
  contexts[0]!.state = "running";
  await a.unlock();
  expect(session.type).toBe("playback");
  expect(contexts[0]!.resume).not.toHaveBeenCalled();
  await b.unlock();
  await a.stop();
  expect(session.type).toBe("playback");
  await b.stop();
  expect(session.type).toBe("ambient");
});

it("never changes the native session category while an editor mix is being used", async () => {
  harness();
  const session = { type: "play-and-record" };
  vi.stubGlobal("navigator", { audioSession: session });
  const mix = createKeepVoiceMix(new Audio(), "Piano", "Balanced", 100)!;
  await mix.unlock();
  await mix.play();
  expect(session.type).toBe("play-and-record");
  await mix.stop();
  expect(session.type).toBe("play-and-record");
});

it("silently primes the exact narration element on the first gesture and rewinds it without opening the voice gate", async () => {
  const { gains, sources, pause, contexts } = harness();
  const narration = new Audio();
  const intro = 9;
  const mix = createKeepVoiceMix(narration, "Piano", "Balanced", 100, intro, {}, false, undefined, true)!;
  const gate = gains[2]!.gain;
  let authorized = false;
  let inGesture = true;
  vi.mocked(narration.play).mockImplementation(function(this: HTMLMediaElement) {
    if (!authorized && !inGesture) return Promise.reject(new DOMException("Gesture required", "NotAllowedError"));
    authorized = true;
    this.currentTime = 0.075;
    this.dispatchEvent(new Event("playing"));
    return Promise.resolve();
  });
  // Prime in the same synchronous tap, not inside a delayed callback.
  void mix.unlock();
  const priming = mix.primeNarration();
  inGesture = false;
  expect(authorized).toBe(true);
  expect(await priming).toBe(true);
  expect(pause).toHaveBeenCalled();
  expect(narration.currentTime).toBe(0);
  expect(gate.linearRampToValueAtTime).not.toHaveBeenCalled();
  await mix.play();
  expect(sources).toHaveLength(1);
  contexts[0]!.currentTime = intro;
  mix.releaseNarration();
  await narration.play(); // Same element, no second gesture.
  expect(gate.linearRampToValueAtTime).toHaveBeenLastCalledWith(1, intro + KEEP_VOICE_ATTACK_SECONDS);
  expect(sources).toHaveLength(1);
  await mix.stop();
});

it("never lets a cancelled silent prime pause or rewind a subsequent direct seek", async () => {
  const { pause } = harness();
  const narration = new Audio();
  const mix = createKeepVoiceMix(narration, "Piano", "Balanced", 100)!;
  let finish!: () => void;
  vi.mocked(narration.play).mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  const previous = mix.primeNarration(0);
  mix.cancelNarrationPrime();
  narration.currentTime = 62;
  mix.releaseNarration();
  await narration.play();
  pause.mockClear();
  finish();
  expect(await previous).toBe(false);
  expect(pause).not.toHaveBeenCalled();
  expect(narration.currentTime).toBe(62);
  await mix.stop();
});

it("keeps the narration gate closed on a failed priming attempt and allows a new gesture to retry", async () => {
  const { gains } = harness();
  const narration = new Audio();
  const mix = createKeepVoiceMix(narration, "Piano", "Balanced", 100)!;
  vi.mocked(narration.play).mockRejectedValueOnce(new DOMException("Not allowed", "NotAllowedError"));
  expect(await mix.primeNarration()).toBe(false);
  narration.dispatchEvent(new Event("playing"));
  expect(gains[2]!.gain.linearRampToValueAtTime).not.toHaveBeenCalled();
  expect(await mix.primeNarration()).toBe(true);
  expect(vi.mocked(narration.play)).toHaveBeenCalledTimes(2);
  await mix.stop();
});

it("auditions music as audible iOS media, not ambient sound, and restores the previous category", async () => {
  const { contexts } = harness();
  const session = { type: "ambient" };
  vi.stubGlobal("navigator", { audioSession: session });
  vi.mocked(HTMLMediaElement.prototype.play).mockImplementation(function(this: HTMLMediaElement) {
    expect(session.type).toBe("playback");
    expect(this.getAttribute("src")).toBe("/audio/joyful.mp3");
    return Promise.resolve();
  });
  const onState = vi.fn();
  const preview = playMusicSample("Joyful", 12, onState);
  expect(session.type).toBe("playback");
  expect(onState.mock.calls).toEqual([["loading"]]);
  await preview;
  expect(contexts).toHaveLength(0);
  expect(onState.mock.calls).toEqual([["loading"], ["playing"]]);
  stopMusicSample();
  expect(session.type).toBe("ambient");
  expect(onState.mock.calls).toEqual([["loading"], ["playing"], ["idle"]]);
});

it("releases the playback category after a preview expires and resets the UI", async () => {
  harness();
  vi.useFakeTimers();
  try {
    const session = { type: "auto" }, onState = vi.fn();
    vi.stubGlobal("navigator", { audioSession: session });
    await playMusicSample("Piano", 12, onState);
    await vi.advanceTimersByTimeAsync(12000);
    expect(session.type).toBe("auto");
    expect(onState.mock.calls).toEqual([["loading"], ["playing"], ["idle"]]);
  } finally { vi.useRealTimers(); }
});

it("times out a native music preview that never starts and enables retry", async () => {
  harness();
  vi.useFakeTimers();
  try {
    const session = { type: "auto" }, onState = vi.fn();
    vi.stubGlobal("navigator", { audioSession: session });
    vi.mocked(HTMLMediaElement.prototype.play).mockImplementationOnce(() => new Promise<void>(() => {}));
    const preview = playMusicSample("Piano", 12, onState);
    await vi.advanceTimersByTimeAsync(15000);
    await preview;
    expect(session.type).toBe("auto");
    expect(onState.mock.calls).toEqual([["loading"], ["idle", expect.stringContaining("too long")]]);
    await playMusicSample("Piano", 12, onState);
    expect(onState).toHaveBeenLastCalledWith("playing");
  } finally { stopMusicSample(); vi.useRealTimers(); }
});

it("a cancelled loading preview never overwrites the newer track's UI or audio session", async () => {
  harness();
  const session = { type: "auto" }, first = vi.fn(), second = vi.fn();
  vi.stubGlobal("navigator", { audioSession: session });
  let finish!: () => void;
  vi.mocked(HTMLMediaElement.prototype.play).mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  const preview = playMusicSample("Piano", 12, first);
  expect(finish).toBeTypeOf("function");
  await playMusicSample("Joyful", 12, second);
  finish();
  await preview;
  expect(first.mock.calls).toEqual([["loading"], ["idle"]]);
  expect(second.mock.calls).toEqual([["loading"], ["playing"]]);
  expect(session.type).toBe("playback");
  stopMusicSample();
  expect(session.type).toBe("auto");
});

it("resets the audition state and releases iOS media routing when the selected file fails", async () => {
  harness();
  const session = { type: "auto" }, onState = vi.fn();
  vi.stubGlobal("navigator", { audioSession: session });
  vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new Error("Offline"));
  await playMusicSample("Cinematic", 12, onState);
  expect(onState.mock.calls).toEqual([["loading"], ["idle", expect.stringContaining("try again")]]);
  expect(session.type).toBe("auto");
});

it("waits for the asynchronous decoder rewind before allowing music or opening the narration gate", async () => {
  const { gains } = harness();
  const narration = new Audio();
  let position = 0.26;
  let seeking = false;
  Object.defineProperties(narration, {
    currentTime: { configurable:true, get:()=>position, set:(value:number)=>{position=value;seeking=true;} },
    seeking: { configurable:true, get:()=>seeking },
  });
  const mix = createKeepVoiceMix(narration, "Piano", "Balanced", 100, 9, {}, false, undefined, true)!;
  const complete = vi.fn();
  const prime = mix.primeNarration().then(complete);
  await Promise.resolve();
  await Promise.resolve();
  expect(position).toBe(0);
  expect(seeking).toBe(true);
  expect(complete).not.toHaveBeenCalled();
  narration.dispatchEvent(new Event("playing"));
  expect(gains[2]!.gain.linearRampToValueAtTime).not.toHaveBeenCalled();
  seeking = false;
  narration.dispatchEvent(new Event("seeked"));
  await prime;
  expect(complete).toHaveBeenCalledWith(true);
  mix.releaseNarration();
  // Release must open before the real native playing event, not after
  // audio frames are already being consumed.
  expect(gains[2]!.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(1, KEEP_VOICE_ATTACK_SECONDS);
  await mix.stop();
});

it("retries optional background music from the network without changing the original track", async () => {
  const { fetcher, sources } = harness();
  fetcher.mockRejectedValueOnce(new Error("stale cache"));
  const stopped = vi.fn();
  const session = createStandaloneSoundtrack("Piano", .4, stopped);
  try {
    await session.play();
    expect(fetcher.mock.calls.map(([path, options]) => [path, options.cache, options.integrity])).toEqual([
      ["/audio/piano.mp3", "force-cache", soundtrackIntegrity("Piano")],
      ["/audio/piano.mp3", "reload", soundtrackIntegrity("Piano")],
    ]);
    expect(sources).toHaveLength(1);
    expect(sources[0]!.start).toHaveBeenCalledTimes(1);
    expect(sources[0]!.loop).toBe(true);
    expect(stopped).not.toHaveBeenCalled();
  } finally { session.stop(); }
});

it("rejects an unlock that resolves without a running context", async () => {
  const { FakeAudioContext, fetcher } = harness();
  const original = FakeAudioContext;
  vi.stubGlobal("AudioContext", class extends original {
    override resume = vi.fn(async () => {});
  });
  const session = createStandaloneSoundtrack("Piano", .4, vi.fn());
  try {
    await expect(session.play()).rejects.toThrow("Music could not unlock");
    expect(fetcher).not.toHaveBeenCalled();
  } finally { session.stop(); }
});

it("reports a stalled optional soundtrack rather than leaving playback active", async () => {
  const { sources } = harness();
  const interrupted = vi.fn();
  const session = createStandaloneSoundtrack("Piano", .4, interrupted);
  try {
    await session.play();
    vi.useFakeTimers();
    // Start monitoring using fake timers on the subsequent user play.
    session.pause();
    await session.play();
    await vi.advanceTimersByTimeAsync(3000);
    expect(interrupted).toHaveBeenCalledWith(true);
    expect(sources.at(-1)!.stop).toHaveBeenCalled();
  } finally {
    session.stop();
    vi.useRealTimers();
  }
});
