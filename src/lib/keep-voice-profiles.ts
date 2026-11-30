import type { AudioMix, VoiceTone } from "./keep-project";

/** One catalog for both finishing choices and the studio. The recording remains
 * its owner's voice; none of these treatments change its pitch or timing. */
type VoiceChoice = { key: VoiceTone; title: string; description: string };
export const KEEP_VOICE_GROUPS: { title: string; choices: VoiceChoice[] }[] = [
  { title: "Natural voice", choices: [
    { key: "natural", title: "Natural", description: "Balanced & true" },
    { key: "warm", title: "Warm", description: "Rich & intimate" },
    { key: "soft", title: "Soft", description: "Gentle & soothing" },
  ] },
  { title: "Creative voice", choices: [
    { key: "vintage", title: "Vintage", description: "Nostalgic cassette warmth" },
    { key: "radio", title: "Radio", description: "Classic AM broadcast" },
    { key: "dreamscape", title: "Dreamscape", description: "Ethereal & cinematic" },
  ] },
];

export const KEEP_VOICE_CHOICES = KEEP_VOICE_GROUPS.flatMap(group => group.choices);
export function isRetiredVoiceTone(tone: VoiceTone) {
  return tone === "clear" || tone === "studio";
}

export type VoiceProfile = {
  highpassHz: number;
  lowShelfDb: number;
  lowMidDb: number;
  presenceHz: number;
  presenceDb: number;
  highShelfDb: number;
  deEssDb: number;
  lowpassHz: number;
  compressorThreshold: number;
  compressorRatio: number;
  compressorAttack: number;
  compressorRelease: number;
  makeUp: number;
  roomMix?: number;
  saturationMix?: number;
};
export const KEEP_VOICE_PROFILES: Record<VoiceTone, VoiceProfile> = {
  natural: {
    highpassHz: 70, lowShelfDb: 0, lowMidDb: -1, presenceHz: 2850, presenceDb: 1, highShelfDb: 0,
    deEssDb: -1.5, lowpassHz: 15000,
    compressorThreshold: -24, compressorRatio: 2.3, compressorAttack: 0.016, compressorRelease: 0.24,
    makeUp: 1.04,
  },
  clear: {
    highpassHz: 135, lowShelfDb: -3.5, lowMidDb: -5.5, presenceHz: 3200, presenceDb: 7, highShelfDb: 4.5,
    deEssDb: -3, lowpassHz: 14500,
    compressorThreshold: -28, compressorRatio: 3.6, compressorAttack: 0.006, compressorRelease: 0.16,
    makeUp: 1.0,
  },
  warm: {
    highpassHz: 50, lowShelfDb: 8.0, lowMidDb: 2.4, presenceHz: 2400, presenceDb: -1.5, highShelfDb: -5.5,
    deEssDb: -3.5, lowpassHz: 9500,
    compressorThreshold: -29, compressorRatio: 3.2, compressorAttack: 0.021, compressorRelease: 0.34,
    makeUp: 0.85,
  },
  studio: {
    highpassHz: 92, lowShelfDb: 1.8, lowMidDb: -3.5, presenceHz: 2100, presenceDb: 3.5, highShelfDb: 2,
    deEssDb: -5, lowpassHz: 13500,
    compressorThreshold: -34, compressorRatio: 5.5, compressorAttack: 0.004, compressorRelease: 0.12,
    makeUp: 1.28,
  },
  soft: {
    highpassHz: 95, lowShelfDb: -0.5, lowMidDb: -1.2, presenceHz: 2900, presenceDb: -5.5, highShelfDb: -9.5,
    deEssDb: -8, lowpassHz: 6900,
    compressorThreshold: -32, compressorRatio: 3.8, compressorAttack: 0.005, compressorRelease: 0.42,
    makeUp: 1.12,
  },
  // Aged magnetic tape: retain vocal body, round the high end, and soften
  // peaks with gentle analog-style saturation instead of a radio bandpass.
  vintage: {
    highpassHz: 85, lowShelfDb: 2.8, lowMidDb: 3.2, presenceHz: 1850, presenceDb: 1.3, highShelfDb: -5.5,
    deEssDb: -3.5, lowpassHz: 7600,
    compressorThreshold: -27, compressorRatio: 3.7, compressorAttack: 0.009, compressorRelease: 0.25,
    makeUp: 1.16, saturationMix: 0.65,
  },
  // Classic AM speaker: distinctly narrow, mid-forward, tightly compressed
  // and slightly overdriven, without adding static or altering pitch/timing.
  radio: {
    highpassHz: 560, lowShelfDb: -10, lowMidDb: -4, presenceHz: 1550, presenceDb: 9, highShelfDb: -8,
    deEssDb: -4, lowpassHz: 2650,
    compressorThreshold: -36, compressorRatio: 8.0, compressorAttack: 0.003, compressorRelease: 0.13,
    makeUp: 1.48, saturationMix: 0.85,
  },
  // The dry voice carries intelligibility over a short, dark, diffuse room.
  dreamscape: {
    highpassHz: 90, lowShelfDb: 1.5, lowMidDb: -1.5, presenceHz: 2600, presenceDb: -1, highShelfDb: -3,
    deEssDb: -4, lowpassHz: 11000,
    compressorThreshold: -27, compressorRatio: 2.8, compressorAttack: 0.015, compressorRelease: 0.3,
    makeUp: 0.92, roomMix: 0.32,
  },
};

// Preserve previously published films in both Watch and Listen & Read.
// New publications opt in explicitly to the enhanced treatment.
const ORIGINAL_VOICE_PROFILES: Partial<Record<VoiceTone, VoiceProfile>> = {
  warm: {
    highpassHz: 50, lowShelfDb: 6.0, lowMidDb: 1.2, presenceHz: 2400, presenceDb: -0.5, highShelfDb: -4,
    deEssDb: -2.5, lowpassHz: 10500,
    compressorThreshold: -28, compressorRatio: 3.1, compressorAttack: 0.018, compressorRelease: 0.32,
    makeUp: 0.92,
  },
  soft: {
    highpassHz: 95, lowShelfDb: -0.5, lowMidDb: -0.5, presenceHz: 2900, presenceDb: -3.5, highShelfDb: -6.5,
    deEssDb: -5.5, lowpassHz: 8500,
    compressorThreshold: -29, compressorRatio: 3.3, compressorAttack: 0.008, compressorRelease: 0.38,
    makeUp: 1.12,
  },
  vintage: {
    highpassHz: 280, lowShelfDb: -5, lowMidDb: 2.0, presenceHz: 1450, presenceDb: 4.5, highShelfDb: -5,
    deEssDb: -3, lowpassHz: 4400,
    compressorThreshold: -30, compressorRatio: 4.2, compressorAttack: 0.006, compressorRelease: 0.20,
    makeUp: 1.23,
  },
  radio: {
    highpassHz: 490, lowShelfDb: -9, lowMidDb: -3, presenceHz: 1770, presenceDb: 7, highShelfDb: -8,
    deEssDb: -4, lowpassHz: 2950,
    compressorThreshold: -34, compressorRatio: 5.4, compressorAttack: 0.004, compressorRelease: 0.17,
    makeUp: 1.32,
  },
};
export function getVoiceProfile(tone: VoiceTone, version: 1 | 2 = 2): VoiceProfile {
  return (version === 1 ? ORIGINAL_VOICE_PROFILES[tone] : undefined) ?? KEEP_VOICE_PROFILES[tone] ?? KEEP_VOICE_PROFILES.natural;
}
function hasEnhancedVoiceProfile(tone: VoiceTone | undefined) {
  return tone === "warm" || tone === "soft" || tone === "vintage" || tone === "radio";
}
export function publicationVoiceMix(mix: AudioMix | undefined): AudioMix | undefined {
  if (mix && hasEnhancedVoiceProfile(mix.voiceTone)) return { ...mix, voiceTreatmentVersion: 2 };
  return mix;
}
export function recipientVoiceMix(mix: AudioMix | undefined): AudioMix | undefined {
  if (mix && hasEnhancedVoiceProfile(mix.voiceTone)) return { ...mix, voiceTreatmentVersion: mix.voiceTreatmentVersion ?? 1 };
  return mix;
}

/** A deterministic, mono, decaying room response. Only the narration feeds it.
 * Keep the diffusion short and filtered so words stay intelligible. */
export function createDreamscapeImpulse(ctx: BaseAudioContext) {
  const length = Math.round(ctx.sampleRate * 0.34);
  const impulse = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = impulse.getChannelData(0);
  const start = Math.round(ctx.sampleRate * 0.028);
  let seed = 12345, smooth = 0, energy = 0;
  for (let i = start; i < length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    smooth = smooth * 0.65 + (seed / 2147483648 - 1) * 0.35;
    const t = (i - start) / (length - start);
    data[i] = smooth * Math.pow(1 - t, 3) * Math.min(1, t * 24);
    energy += data[i]! * data[i]!;
  }
  const scale = 0.85 / Math.sqrt(energy || 1);
  for (let i = start; i < length; i++) data[i] = data[i]! * scale;
  return impulse;
}

/** The difference between a soft-clipped signal and the dry signal. Adding
 * this at a controlled gain gives us a click-free saturation blend without
 * rerouting the existing narration chain or introducing a delay. */
export function createSaturationResidual() {
  const curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) {
    const x = 2 * i / (curve.length - 1) - 1;
    curve[i] = Math.tanh(3 * x) / 3 - x;
  }
  return curve;
}

/** Shared speech processing graph for the live comparison and rendered film. */
export function createVoiceTreatment(ctx: BaseAudioContext, initialTone: VoiceTone = "natural", version: 1 | 2 = 2, prepareAllEffects = false) {
  const highpass = ctx.createBiquadFilter();
  highpass.type = "highpass";
  const lowShelf = ctx.createBiquadFilter();
  lowShelf.type = "lowshelf";
  lowShelf.frequency.value = 220;
  const lowMids = ctx.createBiquadFilter();
  lowMids.type = "peaking";
  lowMids.frequency.value = 390;
  lowMids.Q.value = 0.85;
  const presence = ctx.createBiquadFilter();
  presence.type = "peaking";
  presence.Q.value = 0.85;
  const air = ctx.createBiquadFilter();
  air.type = "highshelf";
  air.frequency.value = 5400;
  const deEss = ctx.createBiquadFilter();
  deEss.type = "peaking";
  deEss.frequency.value = 7600;
  deEss.Q.value = 1.25;
  const hissCut = ctx.createBiquadFilter();
  hissCut.type = "lowpass";
  hissCut.Q.value = 0.55;
  const compressor = ctx.createDynamicsCompressor();
  compressor.knee.value = 12;
  const toneMakeUp = ctx.createGain();
  let roomGain: GainNode | undefined;
  let saturationGain: GainNode | undefined;

  const apply = (tone: VoiceTone, initial = false) => {
    const p = getVoiceProfile(tone, version);
    const at = ctx.currentTime;
    const set = (param: AudioParam, value: number) => {
      param.cancelScheduledValues(at);
      if (initial) param.setValueAtTime(value, at);
      else param.setTargetAtTime(value, at, 0.07);
    };
    set(highpass.frequency, p.highpassHz);
    set(lowShelf.gain, p.lowShelfDb);
    set(lowMids.gain, p.lowMidDb);
    set(presence.frequency, p.presenceHz);
    set(presence.gain, p.presenceDb);
    set(air.gain, p.highShelfDb);
    set(deEss.gain, p.deEssDb);
    set(hissCut.frequency, Math.min(p.lowpassHz, ctx.sampleRate * 0.475));
    set(compressor.threshold, p.compressorThreshold);
    set(compressor.ratio, p.compressorRatio);
    set(compressor.attack, p.compressorAttack);
    set(compressor.release, p.compressorRelease);
    set(toneMakeUp.gain, p.makeUp);
    // Blend in only the nonlinear difference, before the final lowpass and
    // compressor. No oversampling latency, background noise, or music effects.
    if ((p.saturationMix || (prepareAllEffects && version === 2)) && !saturationGain && typeof ctx.createWaveShaper === "function") {
      const saturator = ctx.createWaveShaper();
      saturator.curve = createSaturationResidual();
      saturationGain = ctx.createGain();
      saturationGain.gain.value = 0;
      deEss.connect(saturator);
      saturator.connect(saturationGain);
      saturationGain.connect(hissCut);
    }
    if (saturationGain) set(saturationGain.gain, p.saturationMix ?? 0);
    // For live playback pre-wire optional voice effects while the graph is
    // silent; later tone edits only ramp parameters. Offline callers can
    // still allocate just the effect used by their selected profile. Feedback-free
    // convolution never changes narration timing or the separate music graph.
    if ((p.roomMix || (prepareAllEffects && version === 2)) && !roomGain && typeof ctx.createConvolver === "function" && typeof ctx.createBuffer === "function") {
      const room = ctx.createConvolver();
      room.normalize = false;
      room.buffer = createDreamscapeImpulse(ctx);
      const roomLowpass = ctx.createBiquadFilter();
      roomLowpass.type = "lowpass";
      roomLowpass.frequency.value = 3400;
      roomLowpass.Q.value = 0.55;
      roomGain = ctx.createGain();
      roomGain.gain.value = 0;
      compressor.connect(room);
      room.connect(roomLowpass);
      roomLowpass.connect(roomGain);
      roomGain.connect(toneMakeUp);
    }
    if (roomGain) set(roomGain.gain, p.roomMix ?? 0);
  };
  highpass.connect(lowShelf);
  lowShelf.connect(lowMids);
  lowMids.connect(presence);
  presence.connect(air);
  air.connect(deEss);
  deEss.connect(hissCut);
  hissCut.connect(compressor);
  compressor.connect(toneMakeUp);
  apply(initialTone, true);
  return { input: highpass, output: toneMakeUp, setTone: (tone: VoiceTone) => apply(tone) };
}
