import { FILM_WIDTH, FILM_HEIGHT, keepOpeningLeadSeconds, KEEP_OPENING_PHOTO_FADE_SECONDS, sceneDuration, sceneBoundary, captionDisplayIntervals } from "./composition.ts";
import { filmDuration, type RenderProject, type ShotstackEdit, type ShotstackSources } from "./shotstack.ts";
import { probeDimensions } from "./media-metadata.ts";

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
function invalid(message: string): never { throw new Error("Keep could not verify " + message); }
const durationMatches = (actual: unknown, expected: number, tolerance: number) =>
  finite(actual) && actual > 0 && Math.abs(actual - expected) <= tolerance;

/** Checks authored input without modifying deliberate creative choices (including mute and no captions). */
export function verifyProject(project: RenderProject) {
  if (!Array.isArray(project.memories) || !project.memories.length || !finite(project.voiceDuration) || project.voiceDuration <= 0 || project.voiceDuration > 7200)
    invalid("the complete story or voice recording. Return to the editor before rendering.");
  if (project.memories.some((_, index) => sceneDuration(project.memories, index, project.voiceDuration) < 1 / 30))
    invalid("the photo timing. Remove a few moments or extend your recording before rendering.");
  if (project.captionStyle !== "None") {
    const cues = project.captionCues;
    if (!Array.isArray(cues) || !cues.length || !cues.some(c => typeof c.text === "string" && c.text.trim()))
      invalid("the captions. Re-sync them in the editor before rendering.");
    for (let i = 0; i < cues.length; i++) {
      const cue = cues[i]!;
      // A few transcription milliseconds beyond the recording are normal.
      if (!cue.text.trim() || !finite(cue.start) || !finite(cue.end) || cue.start < 0 ||
          cue.end <= cue.start || cue.start >= project.voiceDuration || cue.end > project.voiceDuration + 0.3 ||
          (i > 0 && cue.start < cues[i - 1]!.start - 0.001))
        invalid("the caption timing. Re-sync captions in the editor before rendering.");
    }
  }
}

type Stream = { codec_type?: string; codec_name?: string; avg_frame_rate?: string; duration?: string | number; disposition?: {attached_pic?:number} };
function metadata(probe: unknown) {
  const payload = probe as {success?:boolean; response?:{metadata?:{streams?: Stream[];format?:{duration?:string|number}};streams?:Stream[];format?:{duration?:string|number}}};
  return payload?.success === false ? undefined : payload?.response?.metadata ?? payload?.response;
}
export function verifyNarration(probe: unknown, expected: number) {
  const info = metadata(probe);
  const audio = info?.streams?.find(s => s.codec_type === "audio");
  if (!audio) invalid("the voice recording. Reopen the editor and check your saved recording.");
  // Some browser-recorded WebM streams have no duration header. When present,
  // compare the measured track duration to the authored narration clock.
  const duration = [Number(audio.duration), Number(info?.format?.duration)].find(n => Number.isFinite(n) && n > 0);
  if (duration !== undefined && !durationMatches(duration, expected, Math.max(1.5, expected * 0.015)))
    invalid("the voice recording length. Reopen the editor and re-sync captions or combine your voices again.");
}
export function verifyVideoSource(duration: number | undefined, start: number | undefined, index: number, end?: number) {
  if (!finite(duration) || duration <= 0 || (start ?? 0) >= duration + 0.15 || (end !== undefined && (!finite(end) || end <= (start ?? 0) || end > duration + .15)))
    invalid("video " + index + "'s playback or trim. Check that moment in the editor.");
}

const end = (clip: {start:number;length:number}) => clip.start + clip.length;
function covers(clips: {start:number;length:number}[], start: number, finish: number) {
  let covered = start;
  for (const clip of clips.slice().sort((a,b)=>a.start-b.start)) {
    if (end(clip) <= covered) continue;
    if (clip.start > covered + 0.034) return false;
    covered = Math.max(covered, end(clip));
  }
  return covered >= finish - 0.034;
}
/** Validate the actual provider payload, not just the source manifest. */
export function verifyComposition(project: RenderProject, sources: ShotstackSources, edit: ShotstackEdit) {
  const duration = filmDuration(project);
  const intro = keepOpeningLeadSeconds(project.openingMessage, true);
  const clips = edit.timeline.tracks.flatMap(track => track.clips);
  for (const clip of clips) {
    if (!finite(clip.start) || !finite(clip.length) || clip.start < 0 || clip.length <= 0 || end(clip) > duration + 0.034)
      invalid("the film timeline. No render was submitted.");
  }
  // JSON serializes NaN/Infinity to null, which could otherwise send invalid crop/keyframes to Shotstack.
  function allFinite(value: unknown): boolean {
    if (typeof value === "number") return Number.isFinite(value);
    if (value && typeof value === "object") return Object.values(value).every(allFinite);
    return true;
  }
  if (!allFinite(edit)) invalid("the film's camera or audio settings. No render was submitted.");
  const visualUrls = new Set(Object.values(sources.memoryUrls));
  const visuals = clips.filter(c => (c.asset["type"] === "image" || c.asset["type"] === "video") && visualUrls.has(String(c.asset["src"])));
  if (!covers(visuals, intro - KEEP_OPENING_PHOTO_FADE_SECONDS, duration) ||
      [...visualUrls].some(url => !visuals.some(c => c.asset["src"] === url)))
    invalid("every photo and video on the timeline. No render was submitted.");
  const values=(value:unknown):number[]=>typeof value==="number"?[value]:Array.isArray(value)?value.flatMap(t=>[Number(t.from),Number(t.to)]):[0];
  for(const clip of visuals) {
    const scales=values(clip.scale), xs=values(clip.offset?.x), ys=values(clip.offset?.y);
    if(clip.asset["crop"] || !clip.width || !clip.height || scales.length!==xs.length || scales.length!==ys.length ||
      scales.some((scale,i)=>clip.width!*scale+3 < FILM_WIDTH*(1+2*Math.abs(xs[i]!)) ||
        clip.height!*scale+3 < FILM_HEIGHT*(1+2*Math.abs(ys[i]!))))
      invalid("the full-frame photo and video coverage. No render was submitted.");
  }
  for (const [index, moment] of project.memories.entries()) {
    const start = intro + (index ? sceneBoundary(project.memories,index-1,project.voiceDuration) : 0);
    const finish = intro + sceneBoundary(project.memories,index,project.voiceDuration);
    if (!covers(visuals.filter(c=>c.asset["src"]===sources.memoryUrls[moment.storagePath]),start,finish))
      invalid("moment " + (index+1) + "'s visual timing. No render was submitted.");
  }
  const audio = clips.filter(c => c.asset["type"] === "audio");
  if (!project.audioMix?.voiceMuted && !covers(audio.filter(c=>c.asset["src"]===sources.voiceUrl), intro, intro + project.voiceDuration))
    invalid("the narration timeline. No render was submitted.");
  if (!project.audioMix?.musicMuted && !covers(audio.filter(c=>c.asset["src"]===sources.musicUrl), 0, duration))
    invalid("the soundtrack timeline. No render was submitted.");
  if (project.captionStyle !== "None") {
    const intervals = captionDisplayIntervals(project.captionCues,project.voiceDuration).filter(c=>c.end-c.start>=0.034);
    const textClips = clips.filter(c=>sources.captionAssets?c.asset["type"]==="image":c.asset["type"]==="rich-text");
    if (!intervals.length || intervals.some(cue=>!textClips.some(c=>(sources.captionAssets?c.asset["src"]===sources.captionAssets[cue.text]?.url:c.asset["text"]===cue.text) &&
        Math.abs(c.start-intro-cue.start)<0.003 && Math.abs(end(c)-intro-cue.end)<0.004)))
      invalid("the rendered captions. Re-sync captions before rendering.");
  }
  if (edit.output.format !== "mp4" || edit.output.size.width !== FILM_WIDTH || edit.output.size.height !== FILM_HEIGHT || edit.output.fps !== 30 || edit.output.quality !== "veryhigh")
    invalid("the 1080p export settings. No render was submitted.");
}

export function verifyProviderDuration(value: unknown, expected: number) {
  if (!durationMatches(Number(value), expected, 3)) invalid("the finished film duration.");
}
export function verifyFinishedMedia(probe: unknown, expected: number, audioExpected: boolean) {
  const info = metadata(probe);
  const video = info?.streams?.find(s=>s.codec_type==="video" && !s.disposition?.attached_pic);
  const dimensions = probeDimensions(probe);
  if (!video || dimensions?.width !== FILM_WIDTH || dimensions.height !== FILM_HEIGHT || video.codec_name !== "h264")
    invalid("the saved MP4's 1080p H.264 video stream.");
  const [frames, seconds] = (video.avg_frame_rate ?? "").split("/").map(Number);
  if (frames && seconds && Math.abs(frames / seconds - 30) > 0.2)
    invalid("the saved MP4's 30 fps playback.");
  if (!durationMatches(dimensions.duration, expected, 3))
    invalid("the saved MP4's full playback duration.");
  if (audioExpected) {
    const audio = info?.streams?.find(s=>s.codec_type==="audio");
    if (!audio || audio.codec_name !== "aac") invalid("the saved MP4's playable audio track.");
    const seconds = Number(audio.duration);
    if (Number.isFinite(seconds) && seconds > 0 && !durationMatches(seconds, expected, 3))
      invalid("the saved MP4's full audio duration.");
  }
}
export const MAX_MP4_BYTES = 450_000_000;
export function assertFilmSize(bytes: number) {
  if (!Number.isSafeInteger(bytes) || bytes < 1024) invalid("the finished MP4 file size.");
  if (bytes > MAX_MP4_BYTES)
    throw new Error("The 1080p MP4 is above the 450 MB storage safety limit.");
}
export function contentLength(headers: Headers) {
  const value = headers.get("content-length");
  return value && /^\d+$/.test(value) ? Number(value) : undefined;
}
/** Verify actual stored file bytes, including a seek to the final byte. The
 * bounded range requests never read an entire 1080p movie into Edge memory. */
export async function verifyStoredBytes(url: string, expected: number, fetcher: typeof fetch = fetch) {
  assertFilmSize(expected);
  for (const [first, last] of [[0, 15], [expected-1, expected-1]] as const) {
    const response = await fetcher(url, {headers:{Range:`bytes=${first}-${last}`}, signal:AbortSignal.timeout(12000)});
    if (response.status !== 206 || response.headers.get("content-range") !== `bytes ${first}-${last}/${expected}`) {
      await response.body?.cancel();
      invalid("the saved MP4's complete, seekable storage file.");
    }
    const limit = last-first+1;
    const reader = response.body?.getReader();
    if (!reader) invalid("the saved MP4's readable storage file.");
    const bytes = new Uint8Array(limit);
    let count = 0;
    try {
      for (;;) {
        const {value, done} = await reader.read();
        if (done) break;
        if (count + value.length > limit) invalid("the saved MP4's range playback.");
        bytes.set(value, count);
        count += value.length;
      }
    } finally { await reader.cancel().catch(()=>undefined); }
    if (count !== limit || (first === 0 && String.fromCharCode(...bytes.subarray(4,8)) !== "ftyp"))
      invalid("the saved MP4 file header or last byte.");
  }
}
