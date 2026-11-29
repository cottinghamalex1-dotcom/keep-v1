import type { VoiceTone } from "./keep-project";
import { createVoiceTreatment } from "./keep-voice-profiles";

/** Encode the processed narration with no timing edits. A mono speech WAV is
 * widely supported by the film renderer and avoids a second lossy encoding. */
export function encodeVoiceWav(samples: Float32Array, sampleRate: number): Blob {
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(bytes);
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  text(0, "RIFF"); view.setUint32(4, bytes.byteLength - 8, true); text(8, "WAVE");
  text(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, "data"); view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(44 + i * 2, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
  }
  return new Blob([bytes], { type: "audio/wav" });
}

/** Bake just the voice treatment, not volume or music (the film compositor
 * controls those). Keep the original recording separately for editing and for
 * recipient Listen & Read, which applies the same graph in real time. */
export async function renderKeepVoice(blob: Blob, tone: VoiceTone): Promise<Blob> {
  const OfflineContext = window.OfflineAudioContext ||
    (window as Window & { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!OfflineContext) throw new Error("Your browser cannot prepare the selected voice effect. Try an updated Safari or Chrome.");
  try {
    const sampleRate = 24000;
    const decoder = new OfflineContext(1, 1, sampleRate);
    const original = await decoder.decodeAudioData(await blob.arrayBuffer());
    const context = new OfflineContext(1, original.length, original.sampleRate);
    const source = context.createBufferSource();
    source.buffer = original;
    const treatment = createVoiceTreatment(context, tone);
    // A fixed peak limiter prevents clipping in the saved narration.
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -2;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.09;
    source.connect(treatment.input);
    treatment.output.connect(limiter);
    limiter.connect(context.destination);
    source.start(0);
    const rendered = await context.startRendering();
    if (rendered.length !== original.length) throw new Error("Unexpected voice duration.");
    return encodeVoiceWav(rendered.getChannelData(0), rendered.sampleRate);
  } catch {
    throw new Error("Your selected voice effect could not be prepared for the film. Your original recording is safe. Please retry saving.");
  }
}
