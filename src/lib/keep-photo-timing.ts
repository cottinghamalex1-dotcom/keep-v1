import type { MediaItem } from "./keep-project";
import { sceneDuration } from "./keep-film-timing";

const minSceneSeconds = 0.6;
/** Preserve the narration clock and every scene. For synced selfie scenes and
 * video clips the duration boundaries may be tied to actual recorded footage;
 * leave those scenes untouched and offer timing only when safe. */
export function photoTimingBounds(
  moments: MediaItem[],
  index: number,
  duration: number,
): { min: number; max: number } | undefined {
  const target = moments[index];
  if (
    !target ||
    target.kind !== "image" ||
    target.source === "text" ||
    moments.length < 2 ||
    moments.some((m) => m.isSelfie) ||
    !Number.isFinite(duration) ||
    duration <= moments.length * minSceneSeconds
  )
    return undefined;
  // Keep video playback lengths fixed, and redistribute among still/text scenes.
  const adjustable = moments.filter((m, i) => i !== index && m.kind === "image").length;
  if (!adjustable) return undefined;
  const fixed = moments.reduce(
    (total, m, i) => total + (m.kind === "video" ? sceneDuration(moments, i, duration) : 0),
    0,
  );
  const max = duration - fixed - adjustable * minSceneSeconds;
  if (
    max <= minSceneSeconds ||
    moments.some(
      (m, i) => m.kind === "video" && sceneDuration(moments, i, duration) < minSceneSeconds,
    )
  )
    return undefined;
  return { min: minSceneSeconds, max };
}

export function resizePhotoTiming(
  moments: MediaItem[],
  index: number,
  seconds: number,
  duration: number,
): MediaItem[] {
  const bounds = photoTimingBounds(moments, index, duration);
  if (!bounds || !Number.isFinite(seconds)) return moments;
  const next = Math.max(bounds.min, Math.min(bounds.max, seconds));
  const weights = moments.map((m, i) =>
    m.kind === "image" && i !== index
      ? Math.max(0, sceneDuration(moments, i, duration) - minSceneSeconds)
      : 0,
  );
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const remaining = bounds.max - next;
  const count = moments.filter((m, i) => m.kind === "image" && i !== index).length;
  return moments.map((item, i) => ({
    ...item,
    displayDurationSec:
      i === index
        ? next
        : item.kind === "video"
          ? sceneDuration(moments, i, duration)
          : minSceneSeconds + remaining * (weightSum > 0 ? weights[i]! / weightSum : 1 / count),
  }));
}
