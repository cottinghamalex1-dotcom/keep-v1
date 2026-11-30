/** Non-destructive source selection, independent of narration/scene timing. */
export type VideoWindow = { videoStartSec?: number | undefined; videoEndSec?: number | undefined; videoDurationSec?: number | undefined };
export function videoWindow(item: VideoWindow, duration: number) {
  const endOfSource = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const minimum = Math.min(.5, endOfSource);
  const start = Math.min(Math.max(0, endOfSource - minimum), Math.max(0,
    Number.isFinite(item.videoStartSec) ? item.videoStartSec! : 0));
  const end = Math.max(start + minimum, Math.min(endOfSource,
    Number.isFinite(item.videoEndSec) ? item.videoEndSec! : endOfSource));
  return { start, end, length: end - start };
}
export function selectedVideoLength(item: VideoWindow): number | undefined {
  if (!Number.isFinite(item.videoEndSec)) return undefined;
  const duration = item.videoEndSec! - (item.videoStartSec ?? 0);
  return duration > 0 && Number.isFinite(duration) ? duration : undefined;
}
