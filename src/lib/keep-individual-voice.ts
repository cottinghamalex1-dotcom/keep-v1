/** Non-destructive, sample-accurate processing for the mono PCM narration
 * assembled by joinKeepVoiceParts. No retiming, pitch changes or shared mix edits. */
export type IndividualVoiceSettings = {
  gainDb: number;
  clarityDb: number;
  warmthDb: number;
  compression: number;
  noiseReduction: number;
  hum: "off" | "50" | "60";
};
export type VoiceSpan = { contributorId: string; start: number; end: number };
export const DEFAULT_INDIVIDUAL_VOICE: IndividualVoiceSettings = {
  gainDb: 0, clarityDb: 0, warmthDb: 0, compression: 0, noiseReduction: 0, hum: "off",
};
export const CLEARER_VOICE: IndividualVoiceSettings = {
  gainDb: 6, clarityDb: 4, warmthDb: -2, compression: 45, noiseReduction: 25, hum: "off",
};
const clamp = (v: number, min: number, max: number) => Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : 0;
export function normalizeIndividualVoice(v?: Partial<IndividualVoiceSettings>): IndividualVoiceSettings {
  return { gainDb: clamp(v?.gainDb ?? 0, -12, 18), clarityDb: clamp(v?.clarityDb ?? 0, 0, 9),
    warmthDb: clamp(v?.warmthDb ?? 0, -8, 6), compression: clamp(v?.compression ?? 0, 0, 100),
    noiseReduction: clamp(v?.noiseReduction ?? 0, 0, 100), hum: v?.hum === "50" || v?.hum === "60" ? v.hum : "off" };
}
export function hasIndividualVoiceSettings(v?: Partial<IndividualVoiceSettings>) {
  const s = normalizeIndividualVoice(v);
  return s.gainDb !== 0 || s.clarityDb !== 0 || s.warmthDb !== 0 || s.compression !== 0 || s.noiseReduction !== 0 || s.hum !== "off";
}
export function voiceSpansFromParts(partStarts: number[], contributorIds: string[], duration: number, gap = .3): VoiceSpan[] {
  if (partStarts.length !== contributorIds.length || !partStarts.length || partStarts[0] !== 0 || !Number.isFinite(duration)) throw new Error("The original voice boundaries could not be verified.");
  return partStarts.map((start, i) => {
    const end = i === partStarts.length - 1 ? duration : partStarts[i + 1]! - gap;
    if (!contributorIds[i] || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > duration + 1e-6) throw new Error("The original voice boundaries could not be verified.");
    return { contributorId: contributorIds[i]!, start, end };
  });
}
type Pcm = { bytes: ArrayBuffer; view: DataView; sampleRate: number; frames: number };
/** Accept only the exact reversible format emitted by the group assembler. */
function readPcm(bytes: ArrayBuffer): Pcm {
  const v = new DataView(bytes);
  const text = (i: number, s: string) => [...s].every((c, j) => v.getUint8(i + j) === c.charCodeAt(0));
  if (bytes.byteLength <= 44 || !text(0, "RIFF") || !text(8, "WAVEfmt ") || !text(36, "data") ||
      v.getUint32(16, true) !== 16 || v.getUint16(20, true) !== 1 || v.getUint16(22, true) !== 1 ||
      v.getUint16(34, true) !== 16 || v.getUint32(24, true) !== 24000 ||
      v.getUint32(40, true) !== bytes.byteLength - 44 || (bytes.byteLength - 44) % 2 !== 0)
    throw new Error("This recording cannot be safely separated. Your voice is unchanged.");
  return { bytes, view: v, sampleRate: 24000, frames: (bytes.byteLength - 44) / 2 };
}
export async function individualVoiceDuration(blob: Blob) {
  const p = readPcm(await blob.arrayBuffer());
  return p.frames / p.sampleRate;
}
const amp = (db: number) => Math.pow(10, db / 20);
/** In-place, zero-latency biquad (RBJ cookbook). */
function filter(samples: Float32Array, rate: number, hz: number, type: "notch" | "peaking" | "highpass", db = 0, q = .707) {
  const w = 2 * Math.PI * hz / rate, cos = Math.cos(w), alpha = Math.sin(w) / (2 * q), a = Math.pow(10, db / 40);
  let b0: number, b1: number, b2: number, a0: number, a1 = -2 * cos, a2: number;
  if (type === "peaking") { b0 = 1 + alpha * a; b1 = -2 * cos; b2 = 1 - alpha * a; a0 = 1 + alpha / a; a2 = 1 - alpha / a; }
  else if (type === "notch") { b0 = 1; b1 = -2 * cos; b2 = 1; a0 = 1 + alpha; a2 = 1 - alpha; }
  else { b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = b0; a0 = 1 + alpha; a2 = 1 - alpha; }
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  let z1 = 0, z2 = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i]!, y = x * b0 + z1;
    z1 = x * b1 + z2 - a1 * y; z2 = x * b2 - a2 * y;
    samples[i] = y;
  }
}
/** Gentle downward expansion of quiet noise, rather than hard muting words.
 * Estimate the quiet floor from 20ms frames; cap attenuation to 12dB. */
function reduceNoise(samples: Float32Array, rate: number, amount: number) {
  const step = Math.round(rate * .02), rms: number[] = [];
  for (let start = 0; start < samples.length; start += step) {
    let energy = 0;
    const end = Math.min(start + step, samples.length);
    for (let i = start; i < end; i++) energy += samples[i]! ** 2;
    rms.push(Math.sqrt(energy / (end - start)));
  }
  const sorted = [...rms].sort((a,b) => a-b);
  const threshold = Math.max(.002, Math.min(.025, (sorted[Math.floor(sorted.length * .15)] ?? 0) * 2.2));
  const minGain = amp(-12 * amount / 100);
  let gain = 1;
  for (let i = 0; i < samples.length; i++) {
    // Look ahead one short frame to preserve quiet consonant onsets.
    const level = Math.max(rms[Math.floor(i / step)] ?? 0, rms[Math.floor(i / step) + 1] ?? 0);
    const target = minGain + (1 - minGain) * Math.min(1, level / threshold);
    gain += (target - gain) * (target > gain ? .025 : .0015);
    samples[i] = samples[i]! * gain;
  }
}
export function processIndividualVoice(samples: Float32Array, rate: number, input: IndividualVoiceSettings) {
  const s = normalizeIndividualVoice(input), out = samples.slice();
  if (!hasIndividualVoiceSettings(s)) return out;
  if (s.hum !== "off") {
    const base = Number(s.hum);
    for (let n = 1; n <= 4; n++) filter(out, rate, base * n, "notch", 0, 22);
    filter(out, rate, 65, "highpass");
  }
  if (s.warmthDb) filter(out, rate, 320, "peaking", s.warmthDb, .65);
  if (s.clarityDb) filter(out, rate, 2800, "peaking", s.clarityDb, .85);
  if (s.noiseReduction) reduceNoise(out, rate, s.noiseReduction);
  const ratio = 1 + s.compression / 20, threshold = -24 - s.compression * .12;
  const gain = amp(s.gainDb), attack = 1 - Math.exp(-1/(rate*.008)), release = 1 - Math.exp(-1/(rate*.12));
  let level = 0;
  const edge = Math.min(Math.round(rate * .012), Math.floor(out.length / 4));
  for (let i = 0; i < out.length; i++) {
    const x = out[i]!, abs = Math.abs(x);
    level += (abs - level) * (abs > level ? attack : release);
    const over = Math.max(0, 20 * Math.log10(Math.max(level, 1e-8)) - threshold);
    const value = x * gain * amp(-over * (1 - 1 / ratio) + s.compression * .045);
    // Smoothly contain peaks without hard clipping. Preserve the exact sample count.
    const limit = Math.abs(value) > .88 ? Math.sign(value) * (.88 + .1 * Math.tanh((Math.abs(value) - .88) / .1)) : value;
    const mix = edge ? Math.min(1, i / edge, (out.length - i - 1) / edge) : 1;
    out[i] = samples[i]! * (1 - mix) + limit * mix;
  }
  return out;
}
function bounds(span: VoiceSpan, p: Pcm) {
  const start = Math.round(span.start * p.sampleRate), end = Math.round(span.end * p.sampleRate);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > p.frames) throw new Error("A voice boundary is outside the recording.");
  return { start, end };
}
function extract(p: Pcm, start: number, end: number) {
  const data = new Float32Array(end - start);
  for (let i = 0; i < data.length; i++) data[i] = p.view.getInt16(44 + (start + i) * 2, true) / 32768;
  return data;
}
/** Only replace the selected contributor's ranges from the immutable original
 * master. Every other byte (including gaps and other previously edited speakers)
 * stays identical. Reset copies the exact original PCM bytes. */
export async function enhanceIndividualVoice(current: Blob, original: Blob, spans: VoiceSpan[], contributorId: string, settings: IndividualVoiceSettings): Promise<Blob> {
  const p = readPcm(await current.arrayBuffer()), source = readPcm(await original.arrayBuffer());
  if (p.frames !== source.frames) throw new Error("The source voice length changed. No edits were saved.");
  let endBefore = 0, found = false;
  for (const span of spans) {
    const {start,end} = bounds(span, p);
    if (start < endBefore) throw new Error("The contributor recordings overlap. No edits were saved.");
    endBefore = end;
    if (span.contributorId !== contributorId) continue;
    found = true;
    if (!hasIndividualVoiceSettings(settings)) {
      new Uint8Array(p.bytes, 44 + start * 2, (end - start) * 2).set(new Uint8Array(source.bytes, 44 + start * 2, (end - start) * 2));
      continue;
    }
    const enhanced = processIndividualVoice(extract(source, start, end), p.sampleRate, settings);
    for (let i = 0; i < enhanced.length; i++) p.view.setInt16(44 + (start + i) * 2, Math.round(clamp(enhanced[i]!, -1, 32767 / 32768) * 32768), true);
  }
  if (!found) throw new Error("No saved recording was found for this contributor.");
  return new Blob([p.bytes], { type: "audio/wav" });
}
/** Small original/enhanced comparison using the same processing as Apply. */
export async function previewIndividualVoice(original: Blob, spans: VoiceSpan[], id: string, settings: IndividualVoiceSettings) {
  const p = readPcm(await original.arrayBuffer()), span = spans.find(s => s.contributorId === id);
  if (!span) throw new Error("No saved recording was found for this contributor.");
  const { start, end } = bounds(span, p);
  const samples = processIndividualVoice(extract(p, start, end), p.sampleRate, settings);
  const n = Math.min(samples.length, 15 * p.sampleRate);
  const bytes = new ArrayBuffer(44 + n * 2);
  new Uint8Array(bytes, 0, 44).set(new Uint8Array(p.bytes, 0, 44));
  const v = new DataView(bytes);
  v.setUint32(4, bytes.byteLength - 8, true); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(clamp(samples[i]!, -1, 32767 / 32768) * 32768), true);
  return new Blob([bytes], {type:"audio/wav"});
}
