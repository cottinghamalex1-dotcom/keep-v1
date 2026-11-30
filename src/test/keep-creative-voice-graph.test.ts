import { describe, expect, it, vi } from "vitest";
import { createDreamscapeImpulse, createSaturationResidual, createVoiceTreatment, KEEP_VOICE_PROFILES } from "@/lib/keep-voice-profiles";

const param = () => ({value: 0, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), setTargetAtTime: vi.fn()});
const node = () => ({
  frequency: param(), gain: param(), Q: param(), attack: param(), release: param(), knee: param(), ratio: param(), threshold: param(),
  connect: vi.fn(), normalize: true, buffer: null as AudioBuffer | null,
});
function fakeAudioContext(sampleRate = 24000) {
  const filters: ReturnType<typeof node>[] = [], gains: ReturnType<typeof node>[] = [], rooms: ReturnType<typeof node>[] = [];
  const compressor = node();
  const shapers: ReturnType<typeof node>[] = [];
  const ctx = {
    currentTime: 0, sampleRate,
    createBiquadFilter: () => { const n = node(); filters.push(n); return n; },
    createGain: () => { const n = node(); gains.push(n); return n; },
    createDynamicsCompressor: () => compressor,
    createWaveShaper: () => { const n = node(); shapers.push(n); return n; },
    createConvolver: () => { const n = node(); rooms.push(n); return n; },
    createBuffer: (_channels: number, length: number, rate: number) => {
      const data = new Float32Array(length);
      return {sampleRate:rate,length,getChannelData: () => data};
    },
  };
  return {ctx: ctx as unknown as BaseAudioContext, filters, gains, compressor, rooms, shapers};
}

describe("creative voice processing", () => {
  it("uses a short, repeatable, normalized impulse with no pitch or speed changes", () => {
    const {ctx} = fakeAudioContext();
    const a = createDreamscapeImpulse(ctx), b = createDreamscapeImpulse(ctx);
    const data = a.getChannelData(0);
    expect(a.length).toBe(8160);
    expect(data).toEqual(b.getChannelData(0));
    expect(data.slice(0,672).every(x => x === 0)).toBe(true);
    expect(data.every(Number.isFinite)).toBe(true);
    expect(Math.sqrt(data.reduce((sum,x) => sum+x*x,0))).toBeCloseTo(0.85,5);
    expect(Math.abs(data.at(-1)!)).toBeLessThan(0.0001);
  });

  it("retains the dry chain and fades the room in and out only for Dreamscape", () => {
    const {ctx, gains, compressor, rooms, filters} = fakeAudioContext();
    const treatment = createVoiceTreatment(ctx, "natural");
    expect(rooms).toHaveLength(0);
    expect(treatment.output).toBe(gains[0]);
    expect(compressor.connect).toHaveBeenCalledExactlyOnceWith(gains[0]);
    treatment.setTone("dreamscape");
    expect(rooms).toHaveLength(1);
    expect(rooms[0]!.normalize).toBe(false);
    expect(compressor.connect).toHaveBeenCalledWith(rooms[0]);
    expect(rooms[0]!.connect).toHaveBeenCalledWith(filters.at(-1));
    expect(filters.at(-1)!.connect).toHaveBeenCalledWith(gains[1]);
    expect(gains[1]!.connect).toHaveBeenCalledWith(treatment.output);
    expect(gains[1]!.gain.setTargetAtTime).toHaveBeenLastCalledWith(KEEP_VOICE_PROFILES.dreamscape.roomMix,0,0.07);
    treatment.setTone("radio");
    expect(gains[1]!.gain.setTargetAtTime).toHaveBeenLastCalledWith(0,0,0.07);
    expect(filters[0]!.frequency.setTargetAtTime).toHaveBeenLastCalledWith(KEEP_VOICE_PROFILES.radio.highpassHz,0,0.07);
    treatment.setTone("dreamscape");
    expect(rooms).toHaveLength(1);
    treatment.setTone("vintage");
    expect(gains[1]!.gain.setTargetAtTime).toHaveBeenLastCalledWith(0,0,0.07);
  });

  it("uses a symmetric, silent-at-zero soft-clipping curve that preserves quiet detail", () => {
    const curve = createSaturationResidual();
    const mid = (curve.length - 1) / 2;
    expect(curve[mid]).toBe(0);
    expect(curve[mid + 1]).toBeCloseTo(0, 8);
    expect(curve[0]).toBeCloseTo(-curve.at(-1)!, 6);
    expect(curve.at(-1)).toBeLessThan(-0.6);
    expect(curve.every(Number.isFinite)).toBe(true);
  });

  it("blends saturation for Vintage and Radio only, with a smooth switch back to Natural", () => {
    const {ctx, gains, shapers, filters} = fakeAudioContext();
    const treatment = createVoiceTreatment(ctx, "vintage");
    expect(shapers).toHaveLength(1);
    expect(filters[5]!.connect).toHaveBeenCalledWith(shapers[0]);
    expect(gains[1]!.connect).toHaveBeenCalledWith(filters[6]);
    expect(gains[1]!.gain.setValueAtTime).toHaveBeenLastCalledWith(KEEP_VOICE_PROFILES.vintage.saturationMix,0);
    treatment.setTone("radio");
    expect(shapers).toHaveLength(1);
    expect(gains[1]!.gain.setTargetAtTime).toHaveBeenLastCalledWith(KEEP_VOICE_PROFILES.radio.saturationMix,0,0.07);
    treatment.setTone("natural");
    expect(gains[1]!.gain.setTargetAtTime).toHaveBeenLastCalledWith(0,0,0.07);
    const legacy = fakeAudioContext();
    createVoiceTreatment(legacy.ctx, "radio", 1);
    expect(legacy.shapers).toHaveLength(0);
  });

  it("sets the same room amount immediately for offline export and initial voice samples", () => {
    const {ctx, gains} = fakeAudioContext();
    createVoiceTreatment(ctx, "dreamscape");
    expect(gains[1]!.gain.setValueAtTime).toHaveBeenLastCalledWith(KEEP_VOICE_PROFILES.dreamscape.roomMix,0);
  });
});

it("prepares the live voice graph before playback and never allocates or connects effects during tone edits", () => {
  const {ctx, gains, compressor, rooms, shapers, filters} = fakeAudioContext();
  const treatment = createVoiceTreatment(ctx, "natural", 2, true);
  expect(rooms).toHaveLength(1);
  expect(shapers).toHaveLength(1);
  const nodes = [...gains, ...rooms, ...shapers, ...filters, compressor];
  const connections = nodes.map(n => n.connect.mock.calls.length);
  const gainCount = gains.length;
  for (let i=0;i<50;i++) {
    treatment.setTone("dreamscape");
    treatment.setTone("radio");
    treatment.setTone("natural");
  }
  expect(rooms).toHaveLength(1);
  expect(shapers).toHaveLength(1);
  expect(gains).toHaveLength(gainCount);
  expect(nodes.map(n => n.connect.mock.calls.length)).toEqual(connections);
});
