import type { VoiceTone } from "./keep-project";

/** One catalog for both finishing choices and the studio. The recording remains
 * its owner's voice; none of these treatments change its pitch or timing. */
export const KEEP_VOICE_CHOICES: { key: VoiceTone; title: string; description: string }[] = [
  { key: "natural", title: "Natural", description: "Balanced & true" },
  { key: "clear", title: "Clear", description: "Bright & defined" },
  { key: "warm", title: "Warm", description: "Full & intimate" },
  { key: "studio", title: "Studio", description: "Polished & focused" },
  { key: "soft", title: "Soft", description: "Gentle & mellow" },
  { key: "vintage", title: "Vintage", description: "Nostalgic radio tone" },
];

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
    highpassHz: 50, lowShelfDb: 6.0, lowMidDb: 1.2, presenceHz: 2400, presenceDb: -0.5, highShelfDb: -4,
    deEssDb: -2.5, lowpassHz: 10500,
    compressorThreshold: -28, compressorRatio: 3.1, compressorAttack: 0.018, compressorRelease: 0.32,
    makeUp: 0.92,
  },
  studio: {
    highpassHz: 92, lowShelfDb: 1.8, lowMidDb: -3.5, presenceHz: 2100, presenceDb: 3.5, highShelfDb: 2,
    deEssDb: -5, lowpassHz: 13500,
    compressorThreshold: -34, compressorRatio: 5.5, compressorAttack: 0.004, compressorRelease: 0.12,
    makeUp: 1.28,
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
};

/** Shared speech processing graph for the live comparison and rendered film. */
export function createVoiceTreatment(ctx: BaseAudioContext, initialTone: VoiceTone = "natural") {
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

  const apply = (tone: VoiceTone, initial = false) => {
    const p = KEEP_VOICE_PROFILES[tone] ?? KEEP_VOICE_PROFILES.natural;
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
