import type { KeepProject, MediaItem } from "./keep-project";
import { defaultAudioMix } from "./keep-project";
import { captionCoverageGaps } from "./keep-caption-coverage";
import { captionTimingIsBroken, groupTimedWords } from "./keep-caption-timing";
import { captionRecoveryStatus } from "./keep-caption-recovery";
import { missingReviewedMoments, personalStoryMoments } from "./keep-story-layout";
import {
  CAPTION_CHOICES,
  VISUAL_STYLE_CHOICES,
  isRetiredVisualStyle,
  normalizeCaptionSize,
  musicBalanceLevel,
  musicUnderLevel,
} from "../../supabase/functions/keep-render/composition";
import { getBlob } from "./keep-media-store";
import { KEEP_VIDEO_MAX_SECONDS, needsKeepVideoTrim } from "./keep-video-upload";
import {
  soundtrackPath,
  soundtrackIntegrity,
  soundtrackDurationMatches,
} from "../../supabase/functions/keep-render/soundtrack";

export const QUALITY_STEPS = [
  { category: "Memories", label: "Checking your photos & videos…" },
  { category: "Captions", label: "Checking that captions follow your voice…" },
  { category: "Voice", label: "Checking clarity and voice levels…" },
  { category: "Music", label: "Checking your music and sound balance…" },
  { category: "Style", label: "Checking framing and finishing details…" },
] as const;
export type QualityCategory = (typeof QUALITY_STEPS)[number]["category"];
export type QualityFix =
  | "restore"
  | "captions"
  | "framing"
  | "levels"
  | "balance"
  | "style"
  | "captionStyle"
  | "voiceLevel"
  | "captionRestore"
  | "voiceClock"
  | "videoMetadata";
export type QualityIssue = {
  id: string;
  category: QualityCategory;
  title: string;
  detail: string;
  blocking?: boolean;
  fix?: QualityFix | undefined;
  momentId?: string;
  momentIds?: string[];
  /** Measured repair parameters; kept on-device, never sent to the audit log. */
  measuredVolume?: number;
  measuredDuration?: number;
  videoMetadata?: { id: string; duration: number; end?: number }[];
};
type MediaInfo = { width: number; height: number; duration?: number };
export type AudioInfo = {
  duration: number;
  rms: number;
  quietRms: number;
  clipped: boolean;
  levelsUnverified?: boolean;
};
export type QualityProbes = {
  media: (m: MediaItem, signal: AbortSignal) => Promise<MediaInfo>;
  audio: (url: string, signal: AbortSignal, mood?: string, audioId?: string) => Promise<AudioInfo>;
};
const valid = (value: number | undefined, min: number, max: number) =>
  value === undefined || (Number.isFinite(value) && value >= min && value <= max);
const clamp = (value: number | undefined, min: number, max: number, fallback: number) =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? value! : fallback));

/** Decode without playing sound. Use short, bounded probes; failures are never
 * reported as successful checks. No user uploads leave the device. */
async function savedBlob(id: string): Promise<Blob> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const blob = await Promise.race([
      getBlob(id),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Saved file check timed out.")), 2000);
      }),
    ]);
    if (!blob?.size) throw new Error("The original file is missing from this device.");
    return blob;
  } finally {
    clearTimeout(timer);
  }
}
async function probeMedia(item: MediaItem, signal: AbortSignal): Promise<MediaInfo> {
  if (item.source === "upload") await savedBlob(item.blobId ?? item.id);
  return new Promise((resolve, reject) => {
    const node = item.kind === "video" ? document.createElement("video") : new Image();
    const video = node instanceof HTMLVideoElement ? node : undefined;
    let finished = false;
    let timer: ReturnType<typeof setTimeout>;
    const finish = (info?: MediaInfo) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", fail);
      node.onload = null;
      node.onerror = null;
      if (video) {
        video.onloadeddata = null;
        video.removeAttribute("src");
        video.load();
      } else node.removeAttribute("src");
      if (info && info.width > 0 && info.height > 0) resolve(info);
      else reject(new Error("This moment could not be opened."));
    };
    const fail = () => finish();
    timer = setTimeout(fail, 4500);
    signal.addEventListener("abort", fail, { once: true });
    if (signal.aborted || !item.url) return fail();
    node.onerror = fail;
    if (video) {
      video.preload = "auto";
      video.muted = true;
      video.playsInline = true;
      video.onloadeddata = () =>
        finish({ width: video.videoWidth, height: video.videoHeight, duration: video.duration });
    } else {
      const img = node as HTMLImageElement;
      img.onload = () => finish({ width: img.naturalWidth, height: img.naturalHeight });
    }
    node.src = item.url;
  });
}

/** Sample every half-second of the decoded recording, including later speakers.
 * Active-window percentiles avoid treating intentional pauses as quiet speech. */
export function measureQualityAudio(
  buffer: Pick<AudioBuffer, "duration" | "sampleRate" | "numberOfChannels" | "getChannelData">,
): AudioInfo {
  const windows: number[] = [];
  let samples = 0,
    clipped = 0;
  const window = Math.max(1, Math.floor(buffer.sampleRate / 2));
  const stride = Math.max(1, Math.floor(buffer.sampleRate / 8000));
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel);
    for (let start = 0; start < data.length; start += window) {
      let sum = 0,
        count = 0;
      for (let i = start; i < Math.min(data.length, start + window); i += stride) {
        const value = data[i]!;
        sum += value * value;
        count++;
        samples++;
        if (Math.abs(value) >= 0.99) clipped++;
      }
      if (count) windows.push(Math.sqrt(sum / count));
    }
  }
  const active = windows.filter((v) => v >= 0.003).sort((a, b) => a - b);
  return {
    duration: buffer.duration,
    rms: active[Math.floor(active.length * 0.65)] ?? 0,
    quietRms: active[Math.floor(active.length * 0.15)] ?? 0,
    clipped: samples > 0 && clipped / samples > 0.005,
  };
}

async function decodeQualityAudio(
  url: string,
  signal: AbortSignal,
  mood?: string,
): Promise<AudioInfo> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  let context: OfflineAudioContext | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (signal.aborted) abort();
    return await Promise.race([
      (async () => {
        const integrity = mood ? soundtrackIntegrity(mood) : undefined;
        const response = await fetch(url, {
          signal: controller.signal,
          ...(integrity ? { integrity, cache: "force-cache" as const } : {}),
        });
        if (!response.ok) throw new Error("Audio could not load.");
        const blob = await response.blob();
        const bytes = await blob.arrayBuffer();
        if (!bytes.byteLength) throw new Error("Audio is empty.");
        if (mood && globalThis.crypto?.subtle) {
          const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
          if ("sha256-" + btoa(String.fromCharCode(...digest)) !== soundtrackIntegrity(mood))
            throw new Error("Soundtrack integrity mismatch.");
        }
        const Offline =
          window.OfflineAudioContext ??
          (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
            .webkitOfflineAudioContext;
        if (!Offline || controller.signal.aborted)
          throw new Error("Audio decoding is unavailable.");
        context = new Offline(1, 1, 22050);
        const decoded = await context.decodeAudioData(bytes);
        if (
          controller.signal.aborted ||
          !Number.isFinite(decoded.duration) ||
          decoded.duration <= 0 ||
          (mood &&
            (!soundtrackDurationMatches(mood, decoded.duration) || decoded.numberOfChannels !== 2))
        )
          throw new Error("Audio duration or format is invalid.");
        return measureQualityAudio(decoded);
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          abort();
          reject(new Error("Audio check timed out."));
        }, 9000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
    abort();
  }
}
/** Native media playback supports recordings some mobile Web Audio decoders
 * cannot analyze. Verify the very same URL that Preview uses, without playing
 * sound or creating a second persistent copy. Metadata alone is not enough. */
function probeVoicePlayback(url: string, signal: AbortSignal): Promise<AudioInfo> {
  return new Promise((resolve, reject) => {
    const audio = document.createElement("audio");
    let finished = false;
    const finish = (playable: boolean) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", fail);
      audio.onloadeddata = audio.oncanplay = audio.onerror = null;
      const duration = audio.duration;
      audio.removeAttribute("src");
      audio.load();
      if (playable && (!Number.isFinite(duration) || duration > 0))
        resolve({
          duration: Number.isFinite(duration) ? duration : NaN,
          rms: 0,
          quietRms: 0,
          clipped: false,
          levelsUnverified: true,
        });
      else reject(new Error("Voice playback could not be verified."));
    };
    const fail = () => finish(false);
    const timer = setTimeout(fail, 4500);
    signal.addEventListener("abort", fail, { once: true });
    if (signal.aborted) return fail();
    audio.preload = "auto";
    audio.onloadeddata = audio.oncanplay = () => finish(true);
    audio.onerror = fail;
    audio.src = url;
    audio.load();
  });
}

async function probeAudio(
  url: string,
  signal: AbortSignal,
  mood?: string,
  audioId?: string,
): Promise<AudioInfo> {
  try {
    // Preview plays this URL. Requiring an additional IndexedDB lookup here
    // falsely rejected otherwise valid iPhone recordings.
    return await decodeQualityAudio(url, signal, mood);
  } catch (error) {
    if (signal.aborted || mood || !audioId) throw error;
    return probeVoicePlayback(url, signal);
  }
}

export const browserQualityProbes: QualityProbes = { media: probeMedia, audio: probeAudio };

/** Detect a missing displayed caption across measured words without treating a
 * quiet pause or a creator's manually corrected spelling as missing speech. */
function timedWordsMissingFromDisplay(p: KeepProject): boolean {
  const cues = p.captionCues.filter((cue) => cue.text.trim()).sort((a, b) => a.start - b.start);
  let run = 0,
    start = 0,
    index = 0;
  for (const word of [...(p.captionWords ?? [])].sort((a, b) => a.start - b.start)) {
    if (!Number.isFinite(word.start) || !Number.isFinite(word.end) || word.end <= word.start)
      continue;
    const middle = (word.start + word.end) / 2;
    while (index < cues.length - 1 && cues[index]!.end + 0.3 < middle) index++;
    const cue = cues[index];
    if (cue && middle >= cue.start - 0.3 && middle <= cue.end + 0.3) {
      run = 0;
      continue;
    }
    if (!run) start = word.start;
    run += word.word.trim().split(/\s+/u).filter(Boolean).length;
    if (run >= 4 && word.end - start >= 1.5) return true;
  }
  return false;
}

export async function checkEditorQuality(
  project: KeepProject,
  options: {
    signal: AbortSignal;
    onStep: (step: number) => void;
    captionFailed?: boolean;
    groupValid?: boolean;
    /** An explicit audio diagnosis can report unavailable analysis; the final
     * touches gate must not present it as a quality defect. */
    reportUnverifiedVoiceLevels?: boolean;
    probes?: QualityProbes;
  },
): Promise<QualityIssue[]> {
  const { signal, onStep, probes = browserQualityProbes } = options;
  const issues: QualityIssue[] = [];
  const add = (issue: QualityIssue) => issues.push(issue);
  const step = async (n: number) => {
    if (signal.aborted) throw new Error("Check cancelled.");
    onStep(n);
    // Make tiny, synchronous checks legible without an artificial long wait.
    if (n < QUALITY_STEPS.length) await new Promise((resolve) => setTimeout(resolve, 160));
    if (signal.aborted) throw new Error("Check cancelled.");
  };
  const p = project,
    rec = p.finalVoiceRecording,
    mix = { ...defaultAudioMix, ...p.audioMix };
  const moments = p.memories;
  await step(0);
  if (p.restoreIncomplete || missingReviewedMoments(p).length)
    add({
      id: "missing",
      category: "Memories",
      title: "Some memories need restoring",
      detail:
        "Try recovering the original files from your saved Keep. If they are still missing, return to Photos and re-add them.",
      blocking: true,
      fix: "restore",
    });
  if (!moments.length)
    add({
      id: "no-scenes",
      category: "Memories",
      title: "Your film has no moments yet",
      detail:
        "Return to Photos to add or restore your memories. Keep won't substitute sample photos.",
      blocking: true,
    });
  if (!p.publicationToken && personalStoryMoments(p).some(needsKeepVideoTrim))
    add({
      id: "trim-required",
      category: "Memories",
      title: "A video needs a shorter clip",
      detail: "Choose your favorite 3–5 seconds in framing review before finishing.",
      blocking: true,
    });
  const filmIds = new Set(moments.map((m) => m.id));
  const omitted = personalStoryMoments(p).filter(
    (m) => m.source === "upload" && !m.excludedFromAutoFilm && !filmIds.has(m.id),
  );
  if (omitted.length && p.selfiePresentation !== "full")
    add({
      id: "omitted",
      category: "Memories",
      title: "Some added memories aren't in the film",
      detail:
        "Review the photo order and choose which memories should appear. Your original uploads are safe.",
    });
  // The normal film path has a small number of assets; limit concurrent
  // decodes and give an honest retry message if an unusually long film takes too long.
  const failed: MediaItem[] = [],
    skipped: MediaItem[] = [],
    lowResolution: MediaItem[] = [],
    invalidVideo: MediaItem[] = [],
    videoMetadata: NonNullable<QualityIssue["videoMetadata"]> = [];
  const unique = [...new Map(moments.map((m) => [m.blobId ?? m.id, m])).values()];
  let cursor = 0;
  const deadline = Date.now() + 9500;
  await Promise.all(
    Array.from({ length: Math.min(5, unique.length) }, async () => {
      while (cursor < unique.length && !signal.aborted) {
        const item = unique[cursor++]!;
        if (!item.url) {
          failed.push(item);
          continue;
        }
        if (Date.now() >= deadline) {
          skipped.push(item);
          continue;
        }
        try {
          const info = await probes.media(item, signal);
          if (item.kind === "video") {
            for (const scene of moments.filter(
              (m) => (m.blobId ?? m.id) === (item.blobId ?? item.id),
            )) {
              const start = scene.videoStartSec ?? 0,
                end = scene.videoEndSec ?? info.duration!;
              // Correct only a known source clock or a slightly overlong
              // endpoint. Never select a new favorite section of a long video.
              const duration = info.duration!;
              if (
                Number.isFinite(duration) &&
                duration > 0 &&
                Number.isFinite(start) &&
                start >= 0 &&
                start < duration &&
                Number.isFinite(end) &&
                end > start &&
                (scene.isSelfie ||
                  Math.min(end, duration) - start <= KEEP_VIDEO_MAX_SECONDS + 0.001) &&
                (scene.isSelfie ||
                  duration <= KEEP_VIDEO_MAX_SECONDS ||
                  Math.min(end, duration) - start >= 2.999) &&
                (!Number.isFinite(scene.videoDurationSec) ||
                  Math.abs(scene.videoDurationSec! - duration) > 0.01 ||
                  end > duration + 0.001)
              ) {
                videoMetadata.push({
                  id: scene.id,
                  duration,
                  ...(end > duration + 0.001 ? { end: duration } : {}),
                });
              } else if (
                !Number.isFinite(info.duration) ||
                !Number.isFinite(start) ||
                !Number.isFinite(end) ||
                start < 0 ||
                start >= info.duration! ||
                end <= start ||
                end > info.duration! + 0.25
              )
                invalidVideo.push(scene);
            }
          }
          if (item.source === "upload" && Math.min(info.width, info.height) < 360)
            lowResolution.push(item);
        } catch {
          failed.push(item);
        }
      }
    }),
  );
  if (failed.length)
    add({
      id: "unreadable",
      category: "Memories",
      title: `${failed.length} ${failed.length === 1 ? "moment couldn't" : "moments couldn't"} be checked`,
      detail:
        "One or more files didn't open in time. Try restoring the original files, or review the affected photo or video.",
      blocking: true,
      fix: "restore",
      momentId: failed[0]!.id,
      momentIds: failed.map((m) => m.id),
    });
  if (skipped.length)
    add({
      id: "media-unverified",
      category: "Memories",
      title: "Some remaining memories need a preview",
      detail:
        "The quick check reached its time limit. Review the remaining memories in the film or retry the check.",
      momentId: skipped[0]!.id,
    });
  if (!rec?.demo && moments.some((m) => m.source === "sample"))
    add({
      id: "sample-photo",
      category: "Memories",
      title: "A sample photo is still in your film",
      detail:
        "Review it in Photos and replace it with a personal memory if you didn't choose it intentionally.",
      momentId: moments.find((m) => m.source === "sample")!.id,
    });
  if (videoMetadata.length)
    add({
      id: "video-metadata",
      category: "Memories",
      title: "Repair video clip timing",
      detail:
        "Correct the source duration and any endpoint beyond the actual video without changing the chosen section.",
      blocking: true,
      fix: "videoMetadata",
      videoMetadata,
    });
  if (invalidVideo.length)
    add({
      id: "video-trim",
      category: "Memories",
      title: "A video clip needs reviewing",
      detail:
        "Its selected clip extends beyond the available video. Choose a playable section in Photos.",
      blocking: true,
      momentId: invalidVideo[0]!.id,
    });
  if (lowResolution.length)
    add({
      id: "resolution",
      category: "Memories",
      title: "A memory may look soft",
      detail:
        "A low-resolution photo or video may look blurry when enlarged. Review it or keep it if it's meaningful to you.",
      momentId: lowResolution[0]!.id,
    });
  await step(1);
  const captions = captionRecoveryStatus(p, false, !!options.captionFailed);
  // Check the displayed cues as well as the original word alignment. Older
  // drafts can retain all timed words even after an entire caption disappears.
  const displayedGaps =
    p.captionStyle !== "None" && rec && !rec.demo
      ? captionCoverageGaps(
          p.captionWords?.length
            ? p.captionWords.map((word) => word.word).join(" ")
            : p.messageParagraphs.join(" "),
          p.captionCues
            .filter((cue) => cue.text.trim())
            .map((cue) => ({ word: cue.text, start: cue.start, end: cue.end })),
          rec.durationSec,
        ).length > 0
      : false;
  const invalidCues =
    p.captionStyle !== "None" &&
    rec &&
    !rec.demo &&
    p.captionCues.some(
      (cue) =>
        !cue.text.trim() ||
        !Number.isFinite(cue.start) ||
        !Number.isFinite(cue.end) ||
        cue.start < 0 ||
        cue.end <= cue.start ||
        cue.end > rec.durationSec + 0.25,
    );
  // If the cues vanished but the complete measured words survived, restore
  // them locally rather than sending the recording for another transcription.
  const savedWords = p.captionWords ?? [];
  const localCues =
    p.captionStyle !== "None" &&
    rec &&
    !rec.demo &&
    !p.captionCues.some((c) => c.text.trim()) &&
    !p.captionTimingEstimated &&
    savedWords.length &&
    savedWords.every(
      (w) =>
        Number.isFinite(w.start) &&
        Number.isFinite(w.end) &&
        w.start >= 0 &&
        w.end > w.start &&
        w.end <= rec.durationSec + 0.25,
    ) &&
    !captionCoverageGaps(p.messageParagraphs.join(" "), savedWords, rec.durationSec).length
      ? groupTimedWords(savedWords, Math.round(clamp(p.captionWordsPerCue, 1, 12, 5)))
      : [];
  const canRestoreCues =
    localCues.length > 0 && !captionTimingIsBroken(savedWords, localCues, rec?.durationSec ?? 0);
  if (
    (captions && captions !== "ready") ||
    displayedGaps ||
    invalidCues ||
    (p.captionStyle !== "None" && timedWordsMissingFromDisplay(p))
  )
    add({
      id: "caption-sync",
      category: "Captions",
      title: canRestoreCues
        ? "Restore missing captions from saved timing"
        : "Captions need another sync",
      detail: canRestoreCues
        ? "Rebuild the missing display from your existing timed words without another transcription."
        : "Re-align captions to the actual recording to repair missing or unreliable timing. This may replace manual caption edits.",
      blocking: true,
      fix: canRestoreCues ? "captionRestore" : "captions",
    });
  if (
    p.captionStyle !== "None" &&
    (!CAPTION_CHOICES.some((c) => c.name === p.captionStyle) ||
      !valid(p.captionSize, 50, 150) ||
      !valid(p.captionLines, 1, 3) ||
      (p.captionLines !== undefined && !Number.isInteger(p.captionLines)) ||
      !valid(p.captionWordsPerCue, 1, 12) ||
      (p.captionWordsPerCue !== undefined && !Number.isInteger(p.captionWordsPerCue)) ||
      (p.captionPosition !== undefined && !["top", "middle", "bottom"].includes(p.captionPosition)))
  )
    add({
      id: "caption-style",
      category: "Captions",
      title: "Caption display settings need adjusting",
      detail: "Restore unsupported caption settings to a readable layout.",
      fix: "captionStyle",
    });
  await step(2);
  let voice: AudioInfo | undefined;
  const voiceVolume = p.voiceVolume ?? 60,
    musicVolume = p.musicVolume ?? 60;
  if (options.groupValid === false)
    add({
      id: "group-voice",
      category: "Voice",
      title: "Shared recordings need combining",
      detail:
        "Return to the shared recordings and combine the latest contributions before finishing.",
      blocking: true,
    });
  if (!rec || rec.demo || !rec.audioId || !rec.audioUrl)
    add({
      id: "voice-missing",
      category: "Voice",
      title: "Your recorded voice is missing",
      detail: "Restore your saved recording or return to Voice to record it again.",
      blocking: true,
      ...(rec?.audioId ? { fix: "restore" as const } : {}),
    });
  else if (rec.audioUrl) {
    try {
      voice = await probes.audio(rec.audioUrl, signal, undefined, rec.audioId);
      if (
        Number.isFinite(voice.duration) &&
        (!Number.isFinite(rec.durationSec) ||
          rec.durationSec <= 0 ||
          Math.abs(voice.duration - rec.durationSec) > Math.max(0.35, rec.durationSec * 0.005))
      )
        add({
          id: "voice-clock",
          category: "Voice",
          title: "Recording and timeline lengths differ",
          detail:
            "Correct the film clock to the recording's measured duration; then check the captions again.",
          blocking: true,
          fix: "voiceClock",
          measuredDuration: voice.duration,
        });
      if (
        !Number.isFinite(voice.duration) &&
        (!Number.isFinite(rec.durationSec) || rec.durationSec <= 0)
      )
        add({
          id: "voice-missing",
          category: "Voice",
          title: "Your recording length could not be restored",
          detail: "Recover the saved recording or return to recording before finishing.",
          blocking: true,
          fix: "restore",
        });
      // Native playback verified the actual recording used by Preview.
      // Unsupported waveform analysis is not a defect in the customer's film.
      // Keep checking its clock, captions, and other settings, but don't ask
      // the creator to repair or acknowledge unavailable level measurements.
      if (voice.levelsUnverified && options.reportUnverifiedVoiceLevels)
        add({
          id: "voice-analysis",
          category: "Voice",
          title: "Your voice can play; sound levels couldn't be measured",
          detail: "The browser could open the saved recording but could not measure its levels.",
        });
      if (!voice.levelsUnverified && !mix.voiceMuted && voiceVolume > 0) {
        if (voice.rms < 0.003)
          add({
            id: "silent-voice",
            category: "Voice",
            title: "Very little voice was detected",
            detail:
              "Listen to your recording. You may need to record again; turning up a nearly silent recording won't restore missing speech.",
          });
        else if (voice.clipped)
          add({
            id: "voice-clipping",
            category: "Voice",
            title: "Parts of the voice may sound distorted",
            detail:
              "The original recording contains peaks near its maximum. Listen in Voice and consider recording those parts again.",
          });
        if (voice.rms >= 0.003 && (voice.rms * voiceVolume) / 100 < 0.021) {
          add({
            id: "voice-quiet",
            category: "Voice",
            title: "Some voice levels may be hard to hear",
            detail:
              "Raise the voice level or listen to individual voices and adjust quieter recordings.",
            ...(!voice.clipped && voiceVolume < 100
              ? {
                  fix: "voiceLevel" as const,
                  measuredVolume: Math.min(100, Math.max(voiceVolume, Math.ceil(2.4 / voice.rms))),
                }
              : {}),
          });
        }
        if (voice.rms >= 0.003 && voice.quietRms < voice.rms * 0.16 && voice.quietRms < 0.012) {
          add({
            id: "voice-uneven",
            category: "Voice",
            title: "Some parts of your recording are much quieter",
            detail:
              "Listen to the quieter sections and use individual voice adjustments or re-record if needed. Raising every voice could distort the louder sections.",
          });
        }
      }
    } catch {
      add({
        id: "voice-read",
        category: "Voice",
        title: "We couldn't automatically verify your voice",
        detail:
          "This doesn't mean your recording is damaged. Play your saved voice below and confirm it sounds good, or try recovering it if it won't play.",
        blocking: true,
        ...(rec.audioId ? { fix: "restore" as const } : {}),
      });
    }
  }
  await step(3);
  if (
    !valid(p.voiceVolume, 0, 100) ||
    !valid(p.musicVolume, 0, 100) ||
    !valid(mix.fadeIn, 0, 6) ||
    !valid(mix.fadeOut, 0, 8) ||
    typeof mix.ducking !== "boolean" ||
    (mix.voiceTone !== undefined &&
      !["natural", "warm", "soft", "vintage", "radio", "dreamscape", "clear", "studio"].includes(
        mix.voiceTone,
      )) ||
    (mix.voiceTreatmentVersion !== undefined && ![1, 2].includes(mix.voiceTreatmentVersion))
  )
    add({
      id: "levels",
      category: "Music",
      title: "Sound settings are outside their supported range",
      detail:
        "Bring volume and fades back into the supported range without changing your soundtrack.",
      fix: "levels",
    });
  if (!mix.musicMuted && musicVolume > 0 && p.musicMood !== "None") {
    const path = soundtrackPath(p.musicMood);
    try {
      if (!path) throw new Error("Unknown soundtrack");
      const music = await probes.audio(path, signal, p.musicMood);
      const backing =
        ((music.rms * musicVolume) / 100) *
        2.5 *
        musicUnderLevel(musicBalanceLevel(p.voiceMusicBalance), mix.ducking);
      if (
        voice &&
        !voice.levelsUnverified &&
        !mix.voiceMuted &&
        voiceVolume > 0 &&
        voice.rms > 0.003 &&
        backing > ((voice.rms * voiceVolume) / 100) * 0.8
      )
        add({
          id: "balance",
          category: "Music",
          title: "Music may overpower your words",
          detail: "Lower the backing track and turn on voice priority so the narration stands out.",
          fix: "balance",
          measuredVolume: Math.max(
            1,
            Math.min(
              musicVolume,
              Math.floor(
                (((voice.rms * voiceVolume) / 100) * 0.65 * 100) /
                  (music.rms * 2.5 * musicUnderLevel(musicBalanceLevel(p.voiceMusicBalance), true)),
              ),
            ),
          ),
        });
    } catch {
      add({
        id: "music-read",
        category: "Music",
        title: "Your soundtrack couldn't be verified",
        detail:
          "Retry the check or select a different track. Keep won't replace your music automatically.",
        blocking: true,
      });
    }
  }
  await step(4);
  const badFrames = moments.filter(
    (m) =>
      !valid(m.focusX, 0, 100) ||
      !valid(m.focusY, 0, 100) ||
      !valid(m.zoom, 1.03, 1.35) ||
      (m.transition !== undefined && !["fade", "dissolve", "cut"].includes(m.transition)) ||
      (m.motion !== undefined && !["in", "out", "left", "right"].includes(m.motion)) ||
      !valid(m.displayDurationSec, 0.05, Number.MAX_SAFE_INTEGER),
  );
  if (badFrames.length)
    add({
      id: "framing",
      category: "Style",
      title: "A moment has invalid framing or timing",
      detail:
        "Repair only out-of-range framing, motion, transitions or timing. Your original photos and order stay the same.",
      fix: "framing",
      momentId: badFrames[0]!.id,
    });
  if (
    !VISUAL_STYLE_CHOICES.some((s) => s.name === p.visualStyle) &&
    !isRetiredVisualStyle(p.visualStyle)
  )
    add({
      id: "style",
      category: "Style",
      title: "An older visual setting is unavailable",
      detail: "Use the Natural look to keep your original colors.",
      fix: "style",
    });
  await step(5);
  return issues;
}

/** Safe, explicit repairs only. Missing media and real caption alignment use
 * the existing private restore/sync flows. Never replace authored words or media. */
export function repairEditorQuality(
  p: KeepProject,
  fix: QualityFix,
  issue?: QualityIssue,
): KeepProject {
  const mix = { ...defaultAudioMix, ...p.audioMix };
  switch (fix) {
    case "levels":
      return {
        ...p,
        voiceVolume: clamp(p.voiceVolume, 0, 100, 60),
        musicVolume: clamp(p.musicVolume, 0, 100, 60),
        audioMix: {
          ...mix,
          fadeIn: clamp(mix.fadeIn, 0, 6, 2.5),
          fadeOut: clamp(mix.fadeOut, 0, 8, 3),
          ducking: typeof mix.ducking === "boolean" ? mix.ducking : true,
          ...(![
            "natural",
            "warm",
            "soft",
            "vintage",
            "radio",
            "dreamscape",
            "clear",
            "studio",
          ].includes(mix.voiceTone ?? "natural")
            ? { voiceTone: "natural" as const }
            : {}),
          ...(mix.voiceTreatmentVersion !== undefined && ![1, 2].includes(mix.voiceTreatmentVersion)
            ? { voiceTreatmentVersion: 2 as const }
            : {}),
        },
      };
    case "balance":
      return {
        ...p,
        musicVolume:
          issue?.measuredVolume !== undefined
            ? Math.min(p.musicVolume ?? 60, clamp(issue.measuredVolume, 0, 100, 25))
            : Math.max(0, Math.min(25, (p.musicVolume ?? 60) * 0.5)),
        audioMix: { ...mix, ducking: true },
      };
    case "voiceLevel":
      return {
        ...p,
        voiceVolume: Math.max(p.voiceVolume ?? 60, clamp(issue?.measuredVolume, 0, 100, 90)),
      };
    case "captionRestore":
      return !p.captionCues.some((c) => c.text.trim()) && p.captionWords?.length
        ? {
            ...p,
            captionCues: groupTimedWords(
              p.captionWords,
              Math.round(clamp(p.captionWordsPerCue, 1, 12, 5)),
            ),
          }
        : p;
    case "voiceClock":
      return p.finalVoiceRecording &&
        Number.isFinite(issue?.measuredDuration) &&
        issue!.measuredDuration! > 0
        ? {
            ...p,
            finalVoiceRecording: {
              ...p.finalVoiceRecording,
              durationSec: issue!.measuredDuration!,
            },
          }
        : p;
    case "videoMetadata": {
      const updates = new Map(issue?.videoMetadata?.map((value) => [value.id, value]));
      if (!updates.size) return p;
      const repair = (m: MediaItem): MediaItem => {
        const value = updates.get(m.id);
        return value
          ? {
              ...m,
              videoDurationSec: value.duration,
              ...(value.end !== undefined ? { videoEndSec: value.end } : {}),
            }
          : m;
      };
      return {
        ...p,
        memories: p.memories.map(repair),
        ...(p.selfieBaseMedia ? { selfieBaseMedia: p.selfieBaseMedia.map(repair) } : {}),
        ...(p.selfieVideos ? { selfieVideos: p.selfieVideos.map(repair) } : {}),
      };
    }
    case "style":
      return { ...p, visualStyle: "Natural" };
    case "captionStyle":
      return {
        ...p,
        captionStyle: CAPTION_CHOICES.some((c) => c.name === p.captionStyle)
          ? p.captionStyle
          : "Clean",
        captionSize: normalizeCaptionSize(p.captionSize),
        captionLines: Math.round(clamp(p.captionLines, 1, 3, 1)),
        captionWordsPerCue: Math.round(clamp(p.captionWordsPerCue, 1, 12, 5)),
        captionPosition: ["top", "middle", "bottom"].includes(p.captionPosition ?? "bottom")
          ? (p.captionPosition ?? "bottom")
          : "bottom",
      };
    case "framing": {
      const fixMoment = (m: MediaItem): MediaItem => ({
        ...m,
        ...(!valid(m.focusX, 0, 100) ? { focusX: clamp(m.focusX, 0, 100, 50) } : {}),
        ...(!valid(m.focusY, 0, 100) ? { focusY: clamp(m.focusY, 0, 100, 50) } : {}),
        ...(!valid(m.zoom, 1.03, 1.35) ? { zoom: clamp(m.zoom, 1.03, 1.35, 1.08) } : {}),
        ...(m.transition !== undefined && !["fade", "dissolve", "cut"].includes(m.transition)
          ? { transition: "dissolve" as const }
          : {}),
        ...(m.motion !== undefined && !["in", "out", "left", "right"].includes(m.motion)
          ? { motion: "in" as const }
          : {}),
        ...(!valid(m.displayDurationSec, 0.05, Number.MAX_SAFE_INTEGER)
          ? {
              displayDurationSec: Math.max(
                0.05,
                (p.finalVoiceRecording?.durationSec || 4) / Math.max(1, p.memories.length),
              ),
            }
          : {}),
      });
      return {
        ...p,
        memories: p.memories.map(fixMoment),
        ...(p.selfieBaseMedia ? { selfieBaseMedia: p.selfieBaseMedia.map(fixMoment) } : {}),
      };
    }
    default:
      return p;
  }
}
