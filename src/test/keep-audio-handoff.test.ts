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
  expect(gate.setValueAtTime).toHaveBeenCalledTimes(3);
  await mix.stop();
  narration.dispatchEvent(new Event("playing"));
  expect(gate.linearRampToValueAtTime).toHaveBeenCalledTimes(2);
});
