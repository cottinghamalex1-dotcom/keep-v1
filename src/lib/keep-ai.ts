import { captionCoverageGaps } from "./keep-caption-coverage";

// Client for KEEP's guided interview service. Configured via VITE_KEEP_AI_URL / VITE_KEEP_AI_KEY.
const URL_ = (import.meta.env['VITE_KEEP_AI_URL'] as string | undefined) || "https://lwkzhpwugtosbidxvdcr.supabase.co/functions/v1/keep-ai";
const KEY = (import.meta.env['VITE_KEEP_AI_KEY'] as string | undefined) || "sb_publishable_K8_SWJByLhV78h7gY4NySw_4sgjEVTi";

export const keepAiAvailable = () => !!URL_ && !!KEY;

export type InterviewContext = {
  packageTier?: "basic" | "signature" | "deluxe" | undefined;
  contributorCount?: number;
  recipientName: string;
  relationship: string;
  occasion: string;
  occasionDetail?: string;
  recipientFeelings?: string[];
  intent: string;
  contributors?: string[];
  answers: { question: string; transcript: string }[];
  approvedSummary?: string | undefined;
  originalSummary?: string | undefined;
};

class KeepAiHttpError extends Error {
  constructor(readonly status: number) { super(`status ${status}`); }
}

async function post<T>(body: BodyInit, json: boolean, url = URL_, signal?: AbortSignal): Promise<T> {
  if (!url || !KEY) throw new Error("unavailable");
  const headers: Record<string, string> = { apikey: KEY };
  if (json) headers["Content-Type"] = "application/json";
  const res = await fetch(url, { method: "POST", headers, body, signal });
  if (!res.ok) throw new KeepAiHttpError(res.status);
  return (await res.json()) as T;
}

export async function fetchNextQuestion(ctx: InterviewContext) {
  // A suspended mobile tab or stalled network must never leave the interview
  // waiting indefinitely. Abort the fetch (including reading the body).
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const r = await post<{ done?: boolean; question?: string; summary?: string }>(JSON.stringify({ action: "next_question", ...ctx }), true, URL_, controller.signal);
    const done = !!r.done;
    if (!done && !r.question?.trim()) throw new Error("empty question");
    return { done, question: (r.question ?? "").trim(), summary: (r.summary ?? "").trim() };
  } finally {
    clearTimeout(timeout);
  }
}

export async function transcribeAudio(blob: Blob, mimeType?: string) {
  const ext = (mimeType ?? blob.type).includes("mp4") ? "m4a" : (mimeType ?? blob.type).includes("ogg") ? "ogg" : "webm";
  const fd = new FormData();
  fd.append("action", "transcribe");
  fd.append("file", new File([blob], `answer.${ext}`, { type: blob.type || mimeType || "audio/webm" }));
  const r = await post<{ transcript?: string }>(fd, false);
  return (r.transcript ?? "").trim();
}

export type TimedWord = { word: string; start: number; end: number; phrase?: true };
type TimedSegment = { text: string; start: number; end: number };
type TimedResponse = { transcript?: string; words?: TimedWord[]; segments?: TimedSegment[]; noSpeech?: boolean };
type AlignedChunk = { transcript: string; words: TimedWord[]; clipAligned?: true };
/** Keep only verified audio-clock sections of the same saved recording.
 * A failed request never replaces the user's existing caption track. */
export type CaptionSyncCheckpoint = Map<string, AlignedChunk>;
export type CaptionSyncOptions = { signal?: AbortSignal; troubleshooting?: boolean; checkpoint?: CaptionSyncCheckpoint; expectedScript?: string; wordsPerCue?: number; speakerHandoffs?: number[] };

type TimedChunk = { file: Blob; offset: number; duration: number; silent?: boolean; paddingLead?: number; recognitionScale?: number; speechRange?: { start: number; end: number } };
type DecodedVoice = {
  chunks: TimedChunk[];
  duration: number;
  split: (part: TimedChunk) => [TimedChunk, TimedChunk] | null;
  recoveryPieces: (part: TimedChunk, alternate: boolean) => TimedChunk[];
  pad: (part: TimedChunk, alternate: boolean) => TimedChunk;
  slow: (part: TimedChunk) => TimedChunk;
  slice: (start: number, end: number) => TimedChunk;
};
const CAPTION_RATE = 16000;
const seconds = (frames: number) => frames / CAPTION_RATE;

/** Create short, mono PCM clips on the exact original recording clock.
 * Silence detection uses a real audio window, not a few isolated samples. */
function splitVoiceBuffer(buffer: AudioBuffer, speakerHandoffs: number[] = []): DecodedVoice {
  const duration = buffer.duration;
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index));
  const ratio = buffer.sampleRate / CAPTION_RATE;
  const pcm = new Float32Array(Math.round(duration * CAPTION_RATE));
  for (let i = 0; i < pcm.length; i++) {
    const from = Math.min(buffer.length - 1, Math.floor(i * ratio));
    const to = Math.min(buffer.length, Math.max(from + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let frame = from; frame < to; frame++) {
      for (const channel of channels) sum += channel[frame]!;
    }
    pcm[i] = sum / ((to - from) * channels.length);
  }

  // Find a quiet 160 ms window around the desired boundary. Use the full
  // window energy so a zero-crossing within a spoken word isn't mistaken for silence.
  const quietCut = (from: number, to: number, target: number, radius: number) => {
    const lo = Math.max(from + CAPTION_RATE * 2, target - radius);
    const hi = Math.min(to - CAPTION_RATE * 2, target + radius);
    let best = target, quietest = Infinity;
    for (let at = Math.ceil(lo); at <= hi; at += CAPTION_RATE / 20) {
      let energy = 0;
      for (let j = at - 1280; j < at + 1280; j += 4) energy += pcm[j]! ** 2;
      if (energy < quietest || (energy === quietest && Math.abs(at - target) < Math.abs(best - target))) {
        best = at; quietest = energy;
      }
    }
    return Math.round(best);
  };

  // For a short recognition clip, find its active audio edges from sustained
  // 20 ms RMS windows. This supplies a measured phrase window as a last
  // resort, not guessed word times distributed over the entire Keep.
  const speechRange = (from: number, to: number) => {
    const window = CAPTION_RATE / 50;
    const levels: number[] = [];
    for (let start = from; start < to; start += window) {
      const end = Math.min(to, start + window);
      let sum = 0;
      for (let j = start; j < end; j++) sum += pcm[j]! ** 2;
      levels.push(Math.sqrt(sum / (end - start)));
    }
    const threshold = Math.max(0.001, Math.max(0, ...levels) * 0.055);
    const active = levels.map((v, i) => v >= threshold &&
      (levels[i-1] ?? 0) >= threshold && (levels[i+1] ?? 0) >= threshold);
    const first = active.indexOf(true), last = active.lastIndexOf(true);
    if (first < 0 || last - first < 2) return undefined;
    return {
      start: Math.max(0, seconds((first - 1) * window) - 0.06),
      end: Math.min(seconds(to - from), seconds((last + 2) * window) + 0.06),
    };
  };

  const makeChunk = (from: number, to: number, paddingSeconds = 0, rate = 1): TimedChunk => {
    const frames = to - from;
    const analysisFrames = Math.round(frames / rate);
    // The exact frame ratio, rather than the requested playback rate, keeps
    // recognition timestamps on the original clock even for a partial frame.
    const scale = analysisFrames ? frames / analysisFrames : 1;
    // Whisper may collapse the last spoken words against a short/truncated
    // clip boundary. Give recognition a clean lead/tail without changing the
    // original recording. Every returned timestamp is mapped back below.
    const lead = Math.round(paddingSeconds * CAPTION_RATE);
    const tail = lead ? Math.max(CAPTION_RATE, CAPTION_RATE * 7 - analysisFrames - lead) : 0;
    const requestFrames = analysisFrames + lead + tail;
    const bytes = new ArrayBuffer(44 + requestFrames * 2);
    const view = new DataView(bytes);
    const label = (index: number, value: string) => { for (let j = 0; j < value.length; j++) view.setUint8(index + j, value.charCodeAt(j)); };
    label(0, "RIFF"); view.setUint32(4, bytes.byteLength - 8, true); label(8, "WAVE");
    label(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
    view.setUint16(22, 1, true); view.setUint32(24, CAPTION_RATE, true);
    view.setUint32(28, CAPTION_RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    label(36, "data"); view.setUint32(40, requestFrames * 2, true);
    let peak = 0;
    for (let i = from; i < to; i++) peak = Math.max(peak, Math.abs(pcm[i]!));
    // On recovery only, gently normalize quiet clips for recognition. Never
    // modify the actual voice used for playback or amplify digital silence.
    const gain = lead && peak >= 0.0001 ? Math.min(4, Math.max(1, 0.35 / peak)) : 1;
    for (let i = 0; i < analysisFrames; i++) {
      const pos = Math.min(frames - 1, i * scale);
      const a = Math.floor(pos), fraction = pos - a;
      const sample = pcm[from + a]! * (1 - fraction) + pcm[from + Math.min(frames - 1, a + 1)]! * fraction;
      const value = Math.max(-1, Math.min(1, sample * gain));
      view.setInt16(44 + (lead + i) * 2, Math.round(value < 0 ? value * 32768 : value * 32767), true);
    }
    // Only skip effectively digital silence; quiet narration is still transcribed.
    const range = frames <= CAPTION_RATE * 5.5 ? speechRange(from, to) : undefined;
    return { file: new Blob([bytes], { type: "audio/wav" }), offset: seconds(from), duration: seconds(frames), silent: peak < 0.0001, ...(lead ? { paddingLead: seconds(lead) } : {}), ...(scale !== 1 ? { recognitionScale: scale } : {}), ...(range ? { speechRange: range } : {}) };
  };

  const chunks: TimedChunk[] = [];
  let from = 0;
  // Use measured contributor boundaries before dividing long takes. Never
  // ask one recognition request to bridge two different speakers.
  const boundaries = [...new Set(speakerHandoffs.filter(t => Number.isFinite(t) && t > 0 && t < duration)
    .map(t => Math.round(t * CAPTION_RATE)).filter(frame => frame > 0 && frame < pcm.length))].sort((a,b) => a-b);
  for (const boundary of [...boundaries, pcm.length]) {
    while (boundary - from > CAPTION_RATE * 22) {
      const end = quietCut(from, boundary, from + CAPTION_RATE * 18, CAPTION_RATE * 2);
      chunks.push(makeChunk(from, end));
      from = end;
    }
    if (from < boundary) chunks.push(makeChunk(from, boundary));
    from = boundary;
  }
  return {
    chunks, duration,
    slice(start, end) {
      return makeChunk(Math.max(0, Math.round(start * CAPTION_RATE)), Math.min(pcm.length, Math.round(end * CAPTION_RATE)));
    },
    split(part) {
      // Retry only an affected section with shorter clips, retaining all
      // previously aligned sections and their exact absolute timestamps.
      if (part.duration < 8) return null;
      const start = Math.round(part.offset * CAPTION_RATE);
      const end = start + Math.round(part.duration * CAPTION_RATE);
      const cut = quietCut(start, end, Math.round((start + end) / 2), CAPTION_RATE);
      if (cut - start < CAPTION_RATE * 2 || end - cut < CAPTION_RATE * 2) return null;
      return [makeChunk(start, cut), makeChunk(cut, end)];
    },
    recoveryPieces(part, alternate) {
      const pieces: TimedChunk[] = [];
      let start = Math.round(part.offset * CAPTION_RATE);
      const end = start + Math.round(part.duration * CAPTION_RATE);
      // Independent short-clip strategy, including the final tail which the
      // ordinary binary split deliberately avoids when under eight seconds.
      while (end - start > CAPTION_RATE * (alternate ? 4.5 : 5.5)) {
        const target = start + Math.round(CAPTION_RATE * (alternate ? 2.5 : 3.5));
        const cut = quietCut(start, end, target, CAPTION_RATE * 0.5);
        pieces.push(makeChunk(start, cut));
        start = cut;
      }
      if (start < end) pieces.push(makeChunk(start, end));
      return pieces;
    },
    slow(part) {
      const start = Math.round(part.offset * CAPTION_RATE);
      // Recognition-only PCM; the stored recording and its playback rate
      // are never changed. No additional silence is inserted.
      return makeChunk(start, start + Math.round(part.duration * CAPTION_RATE), 0, 0.75);
    },
    pad(part, alternate) {
      const start = Math.round(part.offset * CAPTION_RATE);
      return makeChunk(start, start + Math.round(part.duration * CAPTION_RATE), alternate ? 1.5 : 1);
    },
  };
}

async function voiceChunks(blob: Blob, speakerHandoffs?: number[]): Promise<DecodedVoice | null> {
  const OfflineContext = typeof OfflineAudioContext !== "undefined" ? OfflineAudioContext
    : (globalThis as typeof globalThis & { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!OfflineContext) return null;
  try {
    // Caption analysis never opens or resumes an output audio device. Creating
    // and closing a live AudioContext during repeated repairs can renegotiate
    // hardware sample rates on iOS, interfering with the active music mix.
    const context = new OfflineContext(1, 1, CAPTION_RATE);
    const buffer = await context.decodeAudioData(await blob.arrayBuffer());
    if (!Number.isFinite(buffer.duration) || buffer.duration <= 0 || !buffer.numberOfChannels) return null;
    return splitVoiceBuffer(buffer, speakerHandoffs);
  } catch {
    // A codec the offline decoder cannot read still uses the original file
    // with provider timings; never open a second live music/voice context.
    return null;
  }
}

/** Preserve provider anchors. A few 0-ms timestamps are common on contractions
 * and very short words; extend only isolated words into their adjacent free
 * interval. A cluster of collapsed/reversed timestamps must be re-transcribed. */
function reliableWordTimes(words: TimedWord[], duration: number): TimedWord[] | null {
  if (!words.length || !Number.isFinite(duration) || duration <= 0) return null;
  const invalid = words.some(w => !Number.isFinite(w.start) || !Number.isFinite(w.end) ||
    w.start < -0.1 || w.end < w.start || w.end > duration + 0.35 || w.end - w.start > 5);
  const repeated = words.slice(1).filter((w, i) => Math.abs(w.start - words[i]!.start) < 0.03).length;
  const reversed = words.slice(1).some((w, i) => w.start + 0.005 < words[i]!.start);
  const tiny = words.filter(w => w.end - w.start <= 0.045).length;
  if (invalid || reversed || repeated / Math.max(1, words.length - 1) > 0.12 ||
      tiny > Math.max(1, Math.floor(words.length * 0.2))) return null;
  const normalized: TimedWord[] = [];
  let nextStart: number | undefined;
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const start = Math.max(0, nextStart ?? w.start);
    nextStart = undefined;
    let end = Math.min(duration, w.end);
    if (end - start <= 0.045) {
      const next = words[i + 1];
      const anchor = Math.min(duration, next?.start ?? duration);
      // Keep the original spoken start. Never spread a group of words or
      // shift later speech to fill a pause.
      end = Math.min(anchor, start + 0.12);
      if (end - start <= 0.045 && next && Math.abs(next.start - start) < 0.03) {
        // Whisper sometimes gives a brief preceding word (e.g. "we") the
        // exact start of the next word ("will"). Their measured combined
        // span is still useful if it is an isolated pair, not a collapsed run.
        const measuredEnd = Math.min(duration, next.end, words[i + 2]?.start ?? duration);
        const span = measuredEnd - start;
        if (span >= 0.15 && span <= 1 && next.end - next.start > 0.12) {
          end = start + Math.min(0.1, span / 3);
          nextStart = end;
        }
      }
      if (end - start <= 0.045 && i === words.length - 1 && start >= duration - 0.05) {
        const previousEnd = normalized.at(-1)?.end ?? 0;
        const repairedStart = Math.max(previousEnd, duration - 0.12);
        if (duration - repairedStart > 0.045) {
          normalized.push({ ...w, start: repairedStart, end: duration });
          continue;
        }
      }
      if (end - start <= 0.045) return null;
    }
    normalized.push({ ...w, start, end });
  }
  return normalized;
}

// Ignore whitespace and punctuation (but never silently discard spoken text).
const timingText = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, "");
function transcriptMatches(transcript: string, entries: string[]): boolean {
  return !transcript || timingText(transcript) === timingText(entries.join(" "));
}

/** A segment is an actual recognition timestamp for the entire phrase.
 * Keep it indivisible: neither interpolate its words nor shift the next cue.
 * Reject broad, empty, overlapping, reversed, or incomplete segments. */
function reliablePhraseTimes(segments: TimedSegment[], transcript: string, duration: number): TimedWord[] | null {
  if (!segments.length || !transcript || !Number.isFinite(duration) || duration <= 0) return null;
  const phrases: TimedWord[] = [];
  for (const segment of segments) {
    if (!segment || typeof segment.text !== "string" ||
        !Number.isFinite(segment.start) || !Number.isFinite(segment.end)) return null;
    const word = segment.text.trim();
    const start = Math.max(0, segment.start);
    const end = Math.min(duration, segment.end);
    const span = end - start;
    const count = word.split(/\s+/u).length;
    if (!word || !timingText(word) || segment.start < -0.1 || segment.end > duration + 0.35 ||
        span < (count === 1 ? 0.06 : 0.18) || span > Math.min(8, Math.max(7, count * 1.25 + 1.5)) ||
        // Fast, continuous narration can easily exceed 18 words within a
        // measured 4–8 second provider segment. Keep measured phrase bounds,
        // then refine the words or split only the display cue downstream.
        count > 36 || count > Math.ceil(span * 8 + 2) ||
        (phrases.length && start < phrases[phrases.length - 1]!.end - 0.12)) return null;
    const previous = phrases.at(-1);
    if (previous && previous.end > start) {
      if (start - previous.start < 0.06) return null;
      previous.end = start;
    }
    phrases.push({ word, start, end, phrase: true });
  }
  return transcriptMatches(transcript, phrases.map(p => p.word)) ? phrases : null;
}

class CaptionPreparationStopped extends Error {}
const CAPTION_SERVICE_BLOCKS = new Set([401, 403, 429, 503]);
const CAPTION_REQUEST_TIMEOUT_MS = 25_000;

/** Try an alternate clip only for an individual, recoverable recognition error. */
function rethrowCaptionServiceFailure(error: unknown) {
  if (error instanceof CaptionPreparationStopped) throw error;
}

export async function transcribeTimedAudio(blob: Blob, mimeType?: string, prompt?: string, onProgress?: (completed: number, total: number) => void, options: CaptionSyncOptions = {}) {
  const deadline = Date.now() + (options.troubleshooting ? 300_000 : 180_000);
  const timedRequest = async <T>(form: FormData): Promise<T> => {
    options.signal?.throwIfAborted();
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new CaptionPreparationStopped("Caption matching took too long. Your recording is safe. Try again to pick up where it stopped.");
    const controller = new AbortController();
    const abort = () => controller.abort();
    options.signal?.addEventListener("abort", abort, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        post<T>(form, false, URL_, controller.signal),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new CaptionPreparationStopped("Caption matching took too long. Your recording is safe. Try again to pick up where it stopped."));
            controller.abort();
          }, Math.min(remaining, CAPTION_REQUEST_TIMEOUT_MS));
        }),
      ]);
    } catch (error) {
      if (error instanceof KeepAiHttpError && CAPTION_SERVICE_BLOCKS.has(error.status)) {
        throw new CaptionPreparationStopped("Automatic captions are unavailable right now. Your recording is safe. Try again later.");
      }
      throw error;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      options.signal?.removeEventListener("abort", abort);
    }
  };
  const decoded = await voiceChunks(blob, options.speakerHandoffs);
  const duration = decoded?.duration ?? 0;
  const parts = decoded?.chunks ?? [{ file: blob, offset: 0, duration: 0 }];
  const transcripts: string[] = [];
  const words: TimedWord[] = [];
  let usedClipAlignment = false;
  const checkpoint = options.checkpoint ?? new Map<string, AlignedChunk>();
  const resumeFailedOnly = !!options.troubleshooting && checkpoint.size > 0;
  const keyFor = (part: TimedChunk) => `${Math.round(part.offset * CAPTION_RATE)}:${Math.round(part.duration * CAPTION_RATE)}`;
  onProgress?.(0, parts.length);

  const transcribe = async (part: TimedChunk, usePrompt: boolean, label: string, segmentOnly = false) => {
    const type = part.file.type || mimeType || blob.type || "audio/webm";
    const ext = type.includes("wav") ? "wav" : type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : type.includes("mpeg") ? "mp3" : "webm";
    const fd = new FormData();
    fd.append("action", "transcribe_timed");
    fd.append("file", new File([part.file], `keep-voice-${label}.${ext}`, { type }));
    if (segmentOnly) fd.append("timing", "segment");
    // Never repeat the full script opening in each later clip.
    if (usePrompt && prompt?.trim()) fd.append("prompt", prompt.trim().slice(0, 1200));
    const result = await timedRequest<TimedResponse>(fd);
    const transcript = typeof result.transcript === "string" ? result.transcript.trim() : "";
    const lead = part.paddingLead ?? 0;
    const scale = part.recognitionScale ?? 1;
    const analysisDuration = part.duration / scale;
    // Subtract the temporary lead-in. Only allow tiny encoder/provider
    // boundary rounding; no caption may be wholly inside synthetic silence.
    const sourceTime = (value: unknown) => {
      if (typeof value !== "number" || !Number.isFinite(value)) return NaN;
      const t = (value - lead) * scale;
      if (!lead && scale === 1) return t;
      if (t < -0.35 || t > part.duration + 0.35) return NaN;
      return Math.max(0, Math.min(part.duration, t));
    };
    const localWords = (Array.isArray(result.words) ? result.words : []).map(w => ({
      word: String(w?.word ?? "").trim(),
      start: sourceTime(w?.start),
      end: sourceTime(w?.end),
    })).filter(w => w.word);
    const supportsSegments = Array.isArray(result.segments);
    const segments = supportsSegments ? result.segments!.map(seg => ({
      text: seg?.text, start: sourceTime(seg?.start), end: sourceTime(seg?.end),
    })) : [];
    const clipDuration = part.duration || Math.max(0, ...localWords.map(w => w.end).filter(Number.isFinite), ...segments.map(s => s?.end).filter(Number.isFinite));
    const absolute = (entries: TimedWord[]): AlignedChunk => ({
      transcript: transcript || entries.map(w => w.word).join(" "),
      words: entries.map(w => ({ ...w,
        start: Number((w.start + part.offset).toFixed(3)),
        end: Number((w.end + part.offset).toFixed(3)),
      })),
    });
    // An explicit empty recognition response is not a timestamp error.
    // Do not mistake missing or malformed provider data for silence.
    const noSpeech = !usePrompt && result.noSpeech === true && !transcript &&
      Array.isArray(result.words) && result.words.length === 0 && supportsSegments && segments.length === 0;
    if (noSpeech) return { primary: { transcript: "", words: [] } as AlignedChunk, fallback: null, supportsSegments, transcript };
    const measuredPadding = (start: number, end: number) => !!lead &&
      end - start > 0.045 && (end <= lead || start >= lead + analysisDuration);
    const whollyPadded = (start: number, end: number) => !!lead &&
      (measuredPadding(start,end) || end < lead - 0.05 || start > lead + analysisDuration + 0.05);
    const paddingWords = Array.isArray(result.words) && result.words.some(w => !w || whollyPadded(w.start, w.end));
    const paddingSegments = supportsSegments && result.segments!.some(seg => !seg || whollyPadded(seg.start, seg.end));
    // Collapsed, zero-length timestamps can't confirm or disprove spoken text.
    // Do not use text with *measured* speech wholly in the added silence.
    const measuredPaddingText = (Array.isArray(result.words) && result.words.some(w => w && measuredPadding(w.start,w.end))) ||
      (supportsSegments && result.segments!.some(seg => seg && measuredPadding(seg.start,seg.end)));
    const normalized = paddingWords ? null : reliableWordTimes(localWords, clipDuration);
    const primary = normalized && transcriptMatches(transcript, normalized.map(w => w.word)) ? absolute(normalized) : null;
    const phrases = paddingSegments ? null : reliablePhraseTimes(segments, transcript, clipDuration);
    return { primary, fallback: phrases ? absolute(phrases) : null, supportsSegments, transcript: measuredPaddingText ? "" : transcript };
  };

  const align = async (part: TimedChunk, label: string, depth = 0, usePrompt = false): Promise<AlignedChunk | null> => {
    const cached = checkpoint.get(keyFor(part));
    if (cached) return cached;
    const aligned = await alignOrdinary(part, label, depth, usePrompt);
    if (aligned) checkpoint.set(keyFor(part), aligned);
    return aligned;
  };
  const alignOrdinary = async (part: TimedChunk, label: string, depth = 0, usePrompt = false): Promise<AlignedChunk | null> => {
    if (part.silent) return { transcript: "", words: [] };
    let result = await transcribe(part, usePrompt, label);
    if (result.primary) return result.primary;
    // Retry without a script hint before falling back on phrase timestamps.
    if (usePrompt) {
      const unprompted = await transcribe(part, false, label + "-retry");
      if (unprompted.primary) return unprompted.primary;
      result = unprompted;
    }
    // Real phrase boundaries are better than synthetic per-word timing.
    if (result.fallback) return result.fallback;

    const halves = depth < 2 ? decoded?.split(part) : null;
    if (halves) {
      const left = await align(halves[0], label + "-a", depth + 1);
      if (left) {
        const right = await align(halves[1], label + "-b", depth + 1);
        if (right) return { transcript: [left.transcript, right.transcript].filter(Boolean).join(" "), words: [...left.words, ...right.words], ...(left.clipAligned || right.clipAligned ? {clipAligned:true as const} : {}) };
      }
    }
    // Ask for phrase timing alone if joint word/phrase recognition failed.
    // This is bounded to one additional request per failed clip.
    if (result.supportsSegments) {
      const segment = await transcribe(part, false, label + "-phrases", true);
      return segment.primary ?? segment.fallback;
    }
    return null;
  };

  // Different recovery path: independent, padded, shorter clips, never the
  // same failed request ten times. Only measured timestamps may be accepted.
  const rescue = async (part: TimedChunk, label: string): Promise<AlignedChunk | null> => {
    const cached = checkpoint.get(keyFor(part));
    if (cached) return cached;
    if (!decoded) return null;
    const alternate = !!options.troubleshooting;
    const recognizePadded = async (piece: TimedChunk, name: string): Promise<AlignedChunk | null> => {
      if (piece.silent) return { transcript: "", words: [] } as AlignedChunk;
      const padded = decoded.pad(piece, alternate);
      const recognizedTexts = new Set<string>();
      // Alternate mode switches request order and clip boundaries, so a
      // repeat of an identical deterministic provider failure is avoidable.
      for (const segmentOnly of alternate ? [true, false] : [false, true]) {
        try {
          const response = await transcribe(padded, false, name, segmentOnly);
          const result = response.primary ?? response.fallback;
          if (result) return result;
          if (response.transcript && timingText(response.transcript)) recognizedTexts.add(response.transcript);
        } catch (error) { rethrowCaptionServiceFailure(error); /* Try the independent timing mode instead. */ }
      }
      // If timestamps themselves remain unusable, use the already-supported
      // independent text recognizer for this exact short acoustic clip.
      // Only accept a phrase when both recognizers agree on the spoken text
      // and the recording has a sustained, measurable local audio window.
      // This is phrase-level timing, never interpolated per-word timestamps.
      const range = piece.speechRange;
      if (range && range.end - range.start >= 0.18) {
        try {
          const fd = new FormData();
          fd.append("action", "transcribe");
          fd.append("file", new File([padded.file], `keep-voice-${name}-verify.wav`, {type:"audio/wav"}));
          const verification = await timedRequest<TimedResponse>(fd);
          // The text-only endpoint has no timestamp arrays: never accidentally
          // accept another malformed timestamp response as independent proof.
          const text = typeof verification.transcript === "string" && verification.words === undefined && verification.segments === undefined
            ? verification.transcript.trim() : "";
          const count = text.split(/\s+/u).filter(Boolean).length;
          if (text && timingText(text) && count <= Math.min(18, Math.ceil((range.end-range.start)*6+2))) {
            if ([...recognizedTexts].some(candidate => transcriptMatches(candidate, [text]))) {
              return { transcript:text, words:[{word:text, start:Number((piece.offset+range.start).toFixed(3)),
                end:Number((piece.offset+range.end).toFixed(3)), phrase:true}], clipAligned:true };
            }
            // A cut inside a spoken phrase can make two independent recognizers
            // disagree. Artificial silence can't restore the missing context.
            // Retry with the original neighboring audio, without crossing a
            // speaker handoff, and accept only exact, independently verified
            // words whose real timing lies wholly inside the failed clip.
            const start = piece.offset;
            const end = start + piece.duration;
            const boundaries = (options.speakerHandoffs ?? []).filter(t => Number.isFinite(t));
            const contextStart = Math.max(0, start - 0.75, ...boundaries.filter(t => t <= start));
            const contextEnd = Math.min(duration, end + 0.75, ...boundaries.filter(t => t >= end));
            if (contextStart < start - 0.05 || contextEnd > end + 0.05) {
              try {
                const context = decoded.slice(contextStart, contextEnd);
                const retry = await transcribe(context, false, name + "-context");
                for (const aligned of [retry.primary, retry.fallback]) {
                  if (!aligned) continue;
                  const inClip = aligned.words.filter(w => (w.start+w.end)/2 >= start && (w.start+w.end)/2 < end);
                  if (inClip.length && inClip.every(w => w.start >= start - 0.001 && w.end <= end + 0.001) &&
                      transcriptMatches(text, inClip.map(w => w.word))) {
                    return { transcript:text, words:inClip };
                  }
                }
              } catch (error) { rethrowCaptionServiceFailure(error); /* Keep the failed clip unverified. */ }
            }
          }
        } catch (error) { rethrowCaptionServiceFailure(error); /* Keep the original voice/captions and allow another repair. */ }
      }
      return null;
    };
    const recognizeSlow = async (piece: TimedChunk, name: string): Promise<AlignedChunk | null> => {
      if (!alternate) return null;
      if (piece.silent) return { transcript: "", words: [] };
      const slow = decoded.slow(piece);
      for (const segmentOnly of [false, true]) {
        try {
          const result = await transcribe(slow, false, name + "-slow", segmentOnly);
          if (result.primary || result.fallback) return result.primary ?? result.fallback;
        } catch (error) { rethrowCaptionServiceFailure(error); /* Preserve source audio and other verified sections. */ }
      }
      return null;
    };
    // First keep the entire section intact, in case a word was clipped at
    // its edge. Only split further if the padded section still fails.
    const whole = await recognizePadded(part, label + "-repair") ?? await recognizeSlow(part, label + "-repair");
    if (whole) {
      checkpoint.set(keyFor(part), whole);
      return whole;
    }
    const pieces = decoded.recoveryPieces(part, alternate);
    if (pieces.length < 2) return null;
    const aligned: AlignedChunk[] = [];
    let incomplete = false;
    for (const [i, piece] of pieces.entries()) {
      const key = keyFor(piece);
      const result = checkpoint.get(key) ?? await recognizePadded(piece, `${label}-repair-${i + 1}`) ?? await recognizeSlow(piece, `${label}-repair-${i + 1}`);
      if (!result) {
        // Keep automatic recovery bounded; a requested troubleshooting pass
        // can finish other pieces now to avoid wasting work on the next retry.
        if (!alternate) return null;
        incomplete = true;
        continue;
      }
      checkpoint.set(key, result);
      aligned.push(result);
    }
    if (incomplete) return null;
    const result: AlignedChunk = { transcript: aligned.map(r => r.transcript).filter(Boolean).join(" "), words: aligned.flatMap(r => r.words), ...(aligned.some(r=>r.clipAligned) ? {clipAligned:true} : {}) };
    checkpoint.set(keyFor(part), result);
    return result;
  };

  const failures: number[] = [];
  let completed = 0;
  for (const [index, part] of parts.entries()) {
    const label = String(index + 1);
    let result: AlignedChunk | null | undefined = checkpoint.get(keyFor(part));
    if (!result && options.troubleshooting) result = await rescue(part, label);
    if (!result && !resumeFailedOnly) {
      try { result = await align(part, label, 0, parts.length === 1 && !!prompt?.trim()); }
      catch (error) { rethrowCaptionServiceFailure(error); /* A failed request can still recover through separately encoded audio. */ }
      if (!result && !options.troubleshooting) result = await rescue(part, label);
    }
    if (!result && resumeFailedOnly) {
      // Alternate recovery can also fail transiently. Retry only this section
      // using unpadded audio and any previously verified ordinary subclips,
      // rather than trapping every subsequent Troubleshoot in the same path.
      try { result = await align(part, label, 0, false); } catch (error) { rethrowCaptionServiceFailure(error); /* Keep earlier sections. */ }
    }
    if (!result) {
      failures.push(index + 1);
      continue;
    }
    transcripts.push(result.transcript);
    words.push(...result.words);
    usedClipAlignment ||= !!result.clipAligned;
    completed++;
    onProgress?.(completed, parts.length);
  }
  if (failures.length) {
    const sections = failures.length === 1 ? `section ${failures[0]} of ${parts.length}` : `sections ${failures.join(", ")} of ${parts.length}`;
    throw new Error(`Caption timing could not be verified for ${sections}. ${completed} of ${parts.length} sections are safely aligned for this session. Use Troubleshoot captions to reprocess only the remaining audio. Your original voice and captions are unchanged.`);
  }
  if (!words.length) throw new Error("No spoken words were detected. Your original voice is saved; check that you can hear it before retrying caption sync.");
  // Valid timestamps do not prove completeness. Recover suspected omissions
  // from the original audio only, leaving every other timestamp untouched.
  const expectedScript = options.expectedScript ?? "";
  const gaps = captionCoverageGaps(expectedScript, words, duration);
  if (gaps.length) {
    for (const [index, gap] of gaps.entries()) {
      if (!decoded) break;
      const part = decoded.slice(gap.start, gap.end);
      if (part.silent) continue;
      // Independent short clips, not a repeated request on the same full mix.
      const pieces = decoded.recoveryPieces(part, !!options.troubleshooting);
      const recovered: TimedWord[] = [];
      let complete = true;
      for (const [pieceIndex, piece] of pieces.entries()) {
        try {
          const result = await rescue(piece, `coverage-${index+1}-${pieceIndex+1}`);
          if (!result) { complete = false; break; }
          recovered.push(...result.words);
          usedClipAlignment ||= !!result.clipAligned;
        } catch (error) { rethrowCaptionServiceFailure(error); complete = false; break; }
      }
      if (complete) {
        words.push(...recovered.filter(w => w.start >= gap.start - 0.001 && w.end <= gap.end + 0.001));
        words.sort((a,b) => a.start-b.start || a.end-b.end);
      }
    }
    if (captionCoverageGaps(expectedScript, words, duration).length) {
      // Do not cache an incomplete track as a successful transcription.
      checkpoint.clear();
      throw new Error("Some spoken captions may be missing. Use Troubleshoot captions to retry the affected audio. Your original voice and captions are unchanged.");
    }
  }
  // Refine every broad phrase, not just the first eight. A later speaker
  // deserves exactly the same verification as the opening. Each phrase
  // gets one focused attempt plus one alternate context attempt; any
  // unresolved phrase retains its original measurement and is flagged.
  const phraseLimit = Math.max(5, options.wordsPerCue ?? 5);
  let refinements = 0;
  if (decoded) {
    const pending = words.filter(w => w.phrase && w.word.trim().split(/\s+/u).length > phraseLimit).length;
    let refined = 0;
    for (let i = 0; i < words.length; i++) {
      const phrase = words[i]!;
      if (!phrase.phrase || phrase.word.trim().split(/\s+/u).length <= phraseLimit) continue;
      refinements++;
      onProgress?.(parts.length + refined, parts.length + pending);
      try {
        const part = decoded.slice(phrase.start, phrase.end);
        if (part.silent || part.duration < 0.18) continue;
        const terms = phrase.word.trim().split(/\s+/u);
        const verified = (measured: TimedWord[] | undefined) => {
          if (!measured?.length) return null;
          // When context contains neighboring words, find an unambiguous
          // exact matching subsequence wholly within the source phrase.
          const matches: TimedWord[][] = [];
          for (let at = 0; at + terms.length <= measured.length; at++) {
            const candidate = measured.slice(at, at + terms.length);
            if (candidate.every((w,j) => timingText(w.word) === timingText(terms[j]!)) &&
                candidate.every(w => w.start >= phrase.start - .001 && w.end <= phrase.end + .001)) matches.push(candidate);
          }
          return matches.length === 1 ? matches[0]!.map((w,j) => ({...w, word:terms[j]!})) : null;
        };
        const result = await transcribe(decoded.pad(part, false), false, `caption-phrase-${refinements}`);
        let measured = verified(result.primary?.words);
        if (!measured) {
          // True neighboring audio helps recognizers recover a clipped
          // first or last word. Do not cross a measured speaker handoff.
          const boundaries = (options.speakerHandoffs ?? []).filter(t => Number.isFinite(t));
          const start = Math.max(0, phrase.start - .45, ...boundaries.filter(t => t <= phrase.start));
          const end = Math.min(duration, phrase.end + .45, ...boundaries.filter(t => t >= phrase.end));
          const context = decoded.slice(start, end);
          const retry = await transcribe(decoded.pad(context, true), false, `caption-phrase-${refinements}-context`);
          measured = verified(retry.primary?.words);
        }
        if (!measured) continue;
        words.splice(i, 1, ...measured);
        i += measured.length - 1;
      } catch (error) { rethrowCaptionServiceFailure(error); /* Keep the already verified phrase and its source clock. */ }
      finally {
        refined++;
        onProgress?.(parts.length + refined, parts.length + pending);
      }
    }
  }
  return { transcript: gaps.length ? words.map(w => w.word).join(" ") : transcripts.filter(Boolean).join(" "), words, audioDurationSec: duration, usedClipAlignment };
}

/** Three personal, engraving-length lines based on the complete final script. */
export async function fetchOpeningSuggestions(
  recipientName: string,
  occasion: string,
  messageParagraphs: string[],
): Promise<string[]> {
  const r = await post<{ suggestions?: string[] }>(
    JSON.stringify({ action: "opening_suggestions", recipientName, occasion, messageParagraphs }),
    true,
  );
  const unique = [...new Set((r.suggestions ?? []).map(s => String(s).trim()).filter(s => s.length > 8 && s.length <= 110))];
  if (unique.length !== 3) throw new Error("The three personal openings could not be generated.");
  return unique;
}

/** Three personal closing dedications, separate from the engraving-only opening suggestions. */
export async function fetchClosingSuggestions(
  recipientName: string,
  occasion: string,
  messageParagraphs: string[],
): Promise<string[]> {
  const url = (import.meta.env["VITE_KEEP_FINAL_LINES_URL"] as string | undefined) ||
    new URL("keep-final-lines", URL_.replace(/\/$/, "")).toString();
  const r = await post<{ suggestions?: string[] }>(
    JSON.stringify({ action: "closing_suggestions", recipientName, occasion, messageParagraphs }),
    true,
    url,
  );
  const unique = [...new Set((r.suggestions ?? []).filter((s): s is string => typeof s === "string").map(s => s.trim()).filter(s => s.length >= 10 && s.length <= 90))];
  if (unique.length !== 3) throw new Error("The three personal closing lines could not be generated.");
  return unique;
}

/** A proposed revision is not applied until the creator accepts it. */
export async function fetchSummaryRefinement(ctx: InterviewContext, summary: string, instruction: string) {
  const r = await post<{ summary?: string }>(JSON.stringify({
    action: "refine_summary", ...ctx, summary, instruction,
  }), true);
  const edited = (r.summary ?? "").trim();
  if (!edited || edited.length > 5000) throw new Error("empty or oversized summary revision");
  return edited;
}

export async function fetchDraft(ctx: InterviewContext) {
  const r = await post<{ paragraphs?: string[] }>(JSON.stringify({ action: "draft", ...ctx }), true);
  const paras = (r.paragraphs ?? []).map((p) => String(p).trim()).filter(Boolean);
  if (!paras.length) throw new Error("empty draft");
  return paras;
}


export type RevisionSpeaker = {
  id: string;
  name: string;
  relationship?: string;
  answers?: { question: string; transcript: string }[];
  written?: string;
};
export type RevisionVoices = {
  paragraphSpeakers: string[];
  speakers: RevisionSpeaker[];
  independentStories: boolean;
};

export async function fetchRevision(
  ctx: InterviewContext,
  messageParagraphs: string[],
  paragraphIndex: number,
  instruction: string,
  scope: "section" | "message" = "section",
  voices?: RevisionVoices,
) {
  const r = await post<{ paragraphs?: string[]; changedIndexes?: number[]; note?: string }>(
    JSON.stringify({
      action: "revise",
      ...ctx,
      messageParagraphs,
      paragraphIndex,
      instruction,
      scope,
      ...(voices ? { revisionVoices: voices } : {}),
    }),
    true,
  );
  // Preserve the transcript's paragraph slots, including contributor assignments
  // and blank drafts. Never shift a voice or silently remove a paragraph.
  if (!Array.isArray(r.paragraphs) || r.paragraphs.length !== messageParagraphs.length ||
      r.paragraphs.some((p, i) => typeof p !== "string" || (messageParagraphs[i]?.trim() && !p.trim()))) {
    throw new Error("Invalid revision");
  }
  const paragraphs = r.paragraphs.map((p, i) =>
    (scope === "section" && i !== paragraphIndex) || !messageParagraphs[i]?.trim() || p.trim() === messageParagraphs[i]?.trim() ? messageParagraphs[i]! : p.trim());
  return {
    paragraphs,
    changedIndexes: paragraphs.flatMap((p, i) => p !== messageParagraphs[i] ? [i] : []),
    note: String(r.note ?? "").trim(),
  };
}


export type CreativeContributor = { id: string; name: string; story: import("./keep-project").CreativeStory };
export async function fetchCreativeQuestion(ctx: InterviewContext, speakerName: string) {
  const result = await post<{question:string}>(JSON.stringify({action:"creative_question", ...ctx, speakerName}), true);
  if (!result.question?.trim()) throw new Error("Unable to prepare a question.");
  return result.question.trim();
}
export async function fetchCollaborativeDraft(ctx: InterviewContext, people: CreativeContributor[]) {
  type Result = {parts:{contributorId:string;text:string}[];sourceFallback?:boolean};
  const body = JSON.stringify({action:"collaborative_draft", ...ctx, people});
  // The server already performs one bounded recovery. Never restart the
  // entire pipeline automatically after the browser times out.
  let result: Result;
  try {
    result = await post<Result>(body, true, URL_, AbortSignal.timeout(42_000));
  } catch {
    throw new Error("We couldn’t finish your shared message this time. Everyone’s submitted words are safe. Please try again.");
  }
  const ids = new Set(people.map(person=>person.id));
  if (result?.sourceFallback === true) throw new Error("We couldn’t write your shared message yet. Everyone’s submitted words are safe. Please try again.");
  const parts = result?.parts;
  if (!Array.isArray(parts) || parts.length>16 || parts.some(part=>!part||!ids.has(part.contributorId)||typeof part.text!=="string"||!part.text.trim()) || people.some(person=>!parts.some(part=>part.contributorId===person.id))) throw new Error("We couldn’t preserve every voice in the shared message. Everyone’s submitted words are still safe. Please try again.");
  return {parts:parts.map(part=>({contributorId:part.contributorId,text:part.text.trim()})),sourceFallback:false};
}

export async function fetchPersonalContribution(ctx: InterviewContext, person: CreativeContributor, contributorCount: number) {
  const result=await post<{parts:{contributorId:string;text:string}[];sourceFallback?:boolean}>(JSON.stringify({action:"personal_contribution_draft",...ctx,people:[person],contributorCount}),true,URL_,AbortSignal.timeout(42_000));
  if(result.sourceFallback||!Array.isArray(result.parts)||!result.parts.length||result.parts.some(p=>p.contributorId!==person.id||typeof p.text!=="string"||!p.text.trim()))throw new Error("We couldn’t prepare your words. Your answers are safe. Please try again.");
  const parts=result.parts.map(p=>p.text.trim());
  return parts.length<=6?parts:Array.from({length:6},(_,i)=>parts.slice(Math.floor(i*parts.length/6),Math.floor((i+1)*parts.length/6)).join("\n\n"));
}
export async function suggestContributionOrder(sections:{id:string;name:string;text:string}[]) {
  const result=await post<{order:string[]}>(JSON.stringify({action:"order_recorded_contributions",sections}),true,URL_,AbortSignal.timeout(25000));
  if(!Array.isArray(result.order)||result.order.length!==sections.length||new Set(result.order).size!==sections.length||result.order.some(id=>!sections.some(s=>s.id===id)))throw new Error("Keep couldn’t safely order your recordings. Please try again.");
  return result.order;
}
