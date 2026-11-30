/** Moment clips are short; the original source is preserved for framing. */
export const KEEP_VIDEO_RECOMMENDED_SECONDS = 3;
export const KEEP_VIDEO_MAX_SECONDS = 5;
export const KEEP_VIDEO_LIMIT = 5;
// The publishing schema supports source metadata up to two hours. This is a
// technical source guard, not a recommended clip length.
export const KEEP_VIDEO_MAX_SOURCE_SECONDS = 7200;

export function isKeepVideoFile(file: Pick<File, "type" | "name">) {
  return file.type.startsWith("video/") || /\.(mov|mp4|m4v|webm)$/i.test(file.name);
}
export function countKeepVideos(items: readonly { kind: string; isSelfie?: boolean | undefined }[]) {
  return items.filter(item => item.kind === "video" && !item.isSelfie).length;
}
export function remainingKeepVideos(items: readonly { kind: string; isSelfie?: boolean | undefined }[]) {
  return Math.max(0, KEEP_VIDEO_LIMIT - countKeepVideos(items));
}
export const KEEP_VIDEO_LIMIT_MESSAGE = "Each Keep can include up to five video clips. Choose photos for the rest.";

export function needsKeepVideoTrim(item: { kind: string; isSelfie?: boolean | undefined; videoDurationSec?: number | undefined; videoStartSec?: number | undefined; videoEndSec?: number | undefined }) {
  if (item.kind !== "video" || item.isSelfie) return false;
  const duration = item.videoDurationSec;
  if (!duration || !Number.isFinite(duration)) return true;
  const start = item.videoStartSec ?? 0;
  const end = item.videoEndSec ?? duration;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end > duration + .001) return true;
  const length = end - start;
  return length <= 0 || length > KEEP_VIDEO_MAX_SECONDS + .001 ||
    (duration > KEEP_VIDEO_MAX_SECONDS && length < KEEP_VIDEO_RECOMMENDED_SECONDS - .001);
}
export const KEEP_VIDEO_MAX_SOURCE_BYTES = 100 * 1024 * 1024;
export const KEEP_VIDEO_MAX_BYTES = KEEP_VIDEO_MAX_SOURCE_BYTES;
export const KEEP_REMOTE_VIDEO_MAX_BYTES = 40 * 1024 * 1024;

export function checkKeepVideo(sizeBytes: number, durationSeconds: number, maxBytes = KEEP_VIDEO_MAX_BYTES): string | null {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return "This video appears to be empty.";
  if (sizeBytes > maxBytes) return `This video exceeds ${Math.round(maxBytes / 1024 / 1024)} MB. Trim the clip without reducing its resolution, then try again.`;
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return "Couldn't read this video's length. Try a short MP4 or MOV clip.";
  if (durationSeconds > KEEP_VIDEO_MAX_SOURCE_SECONDS) return "This source video is too long to open. Choose a shorter original, then trim your favorite 3–5 seconds in Keep.";
  return null;
}

export async function readKeepVideoDuration(file: File): Promise<number> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "metadata";
  video.muted = true;
  video.playsInline = true;
  return new Promise<number>((resolve, reject) => {
    let finished = false;
    const finish = (duration: number | null) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timeout);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      if (duration === null) reject(new Error("Video metadata unavailable"));
      else resolve(duration);
    };
    const timeout = window.setTimeout(() => finish(null), 12000);
    video.onloadedmetadata = () => finish(video.duration);
    video.onerror = () => finish(null);
    video.src = url;
    video.load();
  });
}
