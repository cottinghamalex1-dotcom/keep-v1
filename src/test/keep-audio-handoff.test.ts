import { afterEach, expect, it, vi } from "vitest";
import { createKeepVoiceMix } from "@/lib/keep-audio";
import { KEEP_VOICE_ATTACK_SECONDS } from "../../supabase/functions/keep-render/composition";

const param = () => ({
  value: 0,
  cancelScheduledValues: vi.fn(),
  setValueAtTime: vi.fn(),
  linearRampToValueAtTime: vi.fn(),
  setTargetAtTime: vi.fn(),
});
const node = () => ({
  gain: param(), frequency: param(), Q: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(),
  connect: vi.fn(), disconnect: vi.fn(),
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("keeps the narration decoder silent until playing, then de-clicks its onset and resume", async () => {
  const gains: ReturnType<typeof node>[] = [];
  class FakeAudioContext {
    currentTime = 2.8;
    state = "running";
    sampleRate = 48000;
    destination = node();
    createMediaElementSource = () => node();
    createBiquadFilter = () => node();
    createDynamicsCompressor = () => node();
    createGain = () => { const gain = node(); gains.push(gain); return gain; };
    resume = async () => {};
    suspend = async () => {};
    close = async () => {};
  }
  vi.stubGlobal("AudioContext", FakeAudioContext);
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  const narration = new Audio();
  const mix = createKeepVoiceMix(narration, "Piano", "Balanced", 100)!;
  // Voice treatment makeup, user voice volume, then the separate transient gate.
  const gate = gains[2]!.gain;
  await mix.play();
  expect(play).toHaveBeenCalledTimes(1);
  await mix.play();
  expect(play).toHaveBeenCalledTimes(1);
  expect(gate.value).toBe(0);
  narration.dispatchEvent(new Event("playing"));
  expect(gate.setValueAtTime).toHaveBeenLastCalledWith(0, 2.8);
  expect(gate.linearRampToValueAtTime).toHaveBeenLastCalledWith(1, 2.8 + KEEP_VOICE_ATTACK_SECONDS);
  narration.dispatchEvent(new Event("waiting"));
  expect(gate.setValueAtTime).toHaveBeenLastCalledWith(0, 2.8);
  narration.dispatchEvent(new Event("playing"));
  expect(gate.linearRampToValueAtTime).toHaveBeenCalledTimes(2);
  // A seek which is already buffered need not dispatch 'playing' again.
  narration.dispatchEvent(new Event("seeking"));
  expect(gate.setValueAtTime).toHaveBeenCalledTimes(4);
  expect(gate.setValueAtTime).toHaveBeenLastCalledWith(0, 2.8);
  await mix.stop();
  narration.dispatchEvent(new Event("playing"));
  expect(gate.linearRampToValueAtTime).toHaveBeenCalledTimes(2);
});

import { playMusicSample, stopMusicSample } from "@/lib/keep-audio";
import { soundtrackDuration } from "../../supabase/functions/keep-render/soundtrack";

function transportHarness() {
  const media: HTMLMediaElement[] = [];
  const gains: ReturnType<typeof node>[] = [];
  class FakeAudioContext {
    currentTime = 0;
    state = "suspended";
    sampleRate = 44100;
    destination = node();
    createMediaElementSource = (element: HTMLMediaElement) => { media.push(element); return node(); };
    createBiquadFilter = () => node();
    createDynamicsCompressor = () => node();
    createGain = () => { const gain = node(); gains.push(gain); return gain; };
    resume = vi.fn(async () => { this.state = "running"; });
    suspend = vi.fn(async () => { this.state = "suspended"; });
    close = vi.fn(async () => { this.state = "closed"; });
  }
  vi.stubGlobal("AudioContext", FakeAudioContext);
  const play = vi.spyOn(HTMLMediaElement.prototype,"play").mockResolvedValue(undefined);
  const pause = vi.spyOn(HTMLMediaElement.prototype,"pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype,"load").mockImplementation(() => {});
  return {media,play,pause,gains};
}

it("uses the same single original player through repeated caption repairs, duration corrections, volume edits and scrubs", async () => {
  const {media,play} = transportHarness();
  const voice = new Audio();
  const mix = createKeepVoiceMix(voice,"Piano","Balanced",105,2.8)!;
  const music = media[1]!;
  Object.defineProperty(music,"duration",{value:soundtrackDuration("Piano")});
  Object.defineProperty(music,"readyState",{value:4});
  expect(media).toHaveLength(2); // narration plus precisely one soundtrack decoder
  expect(music.src).toContain("/audio/piano.mp3");
  expect(music.loop).toBe(false);
  await mix.play();
  for (let index=0;index<20;index++) {
    mix.setNarrationDuration(105 + index/100);
    mix.restartMusic("Piano",index%2?"Full":"Soft",{fadeIn:2.5+index/10,ducking:index%2===0});
    mix.setLevels(60,50+index);
    mix.setVoiceTone(index%2?"studio":"natural");
  }
  expect(media).toHaveLength(2);
  expect(play).toHaveBeenCalledTimes(1);
  await mix.pause();
  mix.seekNarration(0);
  expect(music.currentTime).toBe(0);
  mix.seekNarration(61);
  expect(music.currentTime).toBeCloseTo(63.8);
  music.playbackRate=1.2;
  music.defaultPlaybackRate=0.8;
  music.dispatchEvent(new Event("ratechange"));
  expect(music.playbackRate).toBe(1);
  expect(music.defaultPlaybackRate).toBe(1);
  await mix.play();
  expect(media).toHaveLength(2);
  mix.restartMusic("Cinematic","Balanced");
  expect(media).toHaveLength(3); // only deliberate track selection opens a new decoder
  expect(media[2]!.src).toContain("/audio/cinematic.mp3");
  expect(media[2]!.currentTime).toBeCloseTo(63.8);
  expect(music.getAttribute("src")).toBeNull();
  await mix.stop();
});

it("does not revive a pending soundtrack after a caption repair pauses playback", async () => {
  const {media,play,pause} = transportHarness();
  let finish!: () => void;
  play.mockImplementationOnce(()=>new Promise<void>(resolve=>{finish=resolve;}));
  const mix=createKeepVoiceMix(new Audio(),"Hopeful","Balanced",105)!;
  const playing=mix.play();
  await Promise.resolve();
  await Promise.resolve();
  expect(finish).toBeTypeOf("function");
  await mix.pause();
  mix.seekNarration(0);
  finish();
  await playing;
  expect(pause.mock.instances).toContain(media[1]);
  expect(media[1]!.currentTime).toBe(0);
  await mix.play();
  expect(play).toHaveBeenCalledTimes(2);
  await mix.stop();
});

it("cancels an unfinished music audition before another starts or a Keep is replayed", async () => {
  const {play,pause,media}=transportHarness();
  let finishFirst!: () => void;
  play.mockImplementationOnce(()=>new Promise<void>(resolve=>{finishFirst=resolve;}));
  const first=playMusicSample("Piano");
  const firstPlayer=play.mock.instances[0] as HTMLAudioElement;
  await playMusicSample("Romantic");
  const secondPlayer=play.mock.instances[1] as HTMLAudioElement;
  finishFirst();
  await first;
  expect(firstPlayer.getAttribute("src")).toBeNull();
  expect(pause.mock.instances).toContain(firstPlayer);
  const mix=createKeepVoiceMix(new Audio(),"Intentional","Balanced",111)!;
  await mix.play();
  expect(secondPlayer.getAttribute("src")).toBeNull();
  expect(media[1]!.src).toContain("/audio/intentional.mp3");
  expect(media).toHaveLength(2);
  await mix.stop();
  stopMusicSample();
});

it("never generates or substitutes a differently harmonized backing track when decoding fails", async () => {
  const {media,play}=transportHarness();
  play.mockRejectedValue(new Error("decoder unavailable"));
  const mix=createKeepVoiceMix(new Audio(),"Piano","Soft",105)!;
  await expect(mix.play()).rejects.toThrow("decoder unavailable");
  await expect(mix.play()).rejects.toThrow("decoder unavailable");
  expect(media).toHaveLength(2);
  expect(media[1]!.src).toContain("/audio/piano.mp3");
  await mix.stop();
});

it("keeps the same hardware audio session, native pitch, and decoded music position after many editing pauses", async () => {
  const {media,play,pause,gains} = transportHarness();
  const mix = createKeepVoiceMix(new Audio(), "Piano", "Balanced", 125)!;
  const context = mix.context;
  const music = media[1]!;
  const musicGate = gains.at(-1)!.gain;
  const src = music.src;
  Object.defineProperty(music, "duration", {value:soundtrackDuration("Piano")});
  Object.defineProperty(music, "readyState", {value:4});
  Object.defineProperty(music, "paused", {value:false});
  await mix.play();
  // The gate opens gradually on first playback, and closes for decoder stalls.
  expect(musicGate.linearRampToValueAtTime).toHaveBeenLastCalledWith(1, 0.045);
  for (let i = 0; i < 40; i++) {
    music.currentTime = 5 + i;
    Object.defineProperty(context, "currentTime", {value: 20 + i * 10, configurable:true});
    const position = music.currentTime;
    mix.setNarrationDuration(125 + i * .001);
    mix.restartMusic("Piano", i % 2 ? "Soft" : "Full", {ducking:i % 2 === 0, fadeOut:2+i/100});
    mix.setTrackMutes(false, i % 2 === 0);
    mix.setLevels(50 + i, 70 - i);
    mix.setVoiceTone(i % 2 ? "dreamscape" : "radio");
    // Neither a caption duration correction nor any mix setting touches the decoder.
    expect(music.currentTime).toBe(position);
    expect(music.src).toBe(src);
    expect(music.playbackRate).toBe(1);
    expect(media).toHaveLength(2);
    await mix.pause();
    await mix.pause(); // repeated editor effects must be idempotent
    expect(musicGate.setValueAtTime).toHaveBeenLastCalledWith(0, context.currentTime);
    await mix.play();
    expect(music.currentTime).toBe(position);
    expect(context.state).toBe("running");
  }
  expect(context.resume).toHaveBeenCalledTimes(1);
  expect(context.suspend).not.toHaveBeenCalled();
  expect(play).toHaveBeenCalledTimes(41);
  expect(pause).toHaveBeenCalledTimes(40);
  // Browser buffering reopens the SAME decoder at its actual (not wall-clock)
  // position, and does not trigger a replay or hardware restart.
  music.dispatchEvent(new Event("waiting"));
  expect(musicGate.setValueAtTime).toHaveBeenLastCalledWith(0, context.currentTime);
  music.dispatchEvent(new Event("playing"));
  expect(musicGate.linearRampToValueAtTime).toHaveBeenLastCalledWith(1, context.currentTime + .045);
  expect(play).toHaveBeenCalledTimes(41);
  await mix.pause();
  const actualPosition = music.currentTime;
  mix.restartMusic("Cinematic", "Balanced");
  expect(media[2]!.currentTime).toBeCloseTo(actualPosition);
  expect(music.getAttribute("src")).toBeNull();
  await mix.stop();
  expect(context.close).toHaveBeenCalledTimes(1);
});
