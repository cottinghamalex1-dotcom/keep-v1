import { defaultAudioMix, type KeepProject, type MediaItem } from "./keep-project";
import { sceneDuration } from "./keep-film-timing";

export type CreativeLevel = "beautiful" | "personal" | "detail";
export type CreativeContext = "solo" | "together" | "remote";

/** Existing drafts and films retain their manual choices and are not re-styled. */
export function creativeLevel(project: Pick<KeepProject, "creativeLevel">): CreativeLevel {
  return project.creativeLevel ?? "personal";
}

export function creativeContext(
  project: Pick<KeepProject, "voiceMode" | "voiceRecordingLocation">,
): CreativeContext {
  return project.voiceMode !== "together"
    ? "solo"
    : project.voiceRecordingLocation === "remote"
      ? "remote"
      : "together";
}

/** Every control level starts with the same intentional, occasion-aware film.
 * Do not reset previously assembled films, manual choices, or published Keeps. */
export function curatedCreativeSettings(project: KeepProject): Partial<KeepProject> {
  if (
    project.creativePrepared ||
    project.creativePreservePreferences ||
    project.creativeLevel === undefined ||
    project.publicationToken
  )
    return {};
  const occasion = project.occasion.toLowerCase();
  const feelings = (project.recipientFeelings ?? []).join(" ").toLowerCase();
  const reflective = /celebration of life|remember|loss|grief/.test(occasion);
  const romantic = /anniversary|wedding/.test(occasion);
  const joyful = !reflective && /joy|celebrat|excite|smile|happy|laugh/.test(feelings);
  const hopeful = !reflective && /hopeful|encouraged|inspired/.test(feelings);
  const upbeat = /birthday|graduation|trip|new baby/.test(occasion);
  const musicMood = reflective
    ? "Reflective"
    : joyful
      ? "Joyful"
      : romantic
        ? "Romantic"
        : upbeat
          ? "Joyful"
          : hopeful
            ? "Hopeful"
            : "Warm + Nostalgic";
  return {
    musicMood,
    visualStyle: "Natural",
    captionStyle: "Clean",
    captionPosition: "bottom",
    captionSize: 100,
    captionLines: 2,
    audioMix: { ...defaultAudioMix, voiceTone: "natural", voiceTreatmentVersion: 2 },
    voiceMusicBalance: "Balanced",
    voiceVolume: 60,
    musicVolume: 60,
    creativePrepared: true,
  };
}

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

export const visibleCreativeTools = (level: CreativeLevel): readonly string[] =>
  level === "beautiful"
    ? []
    : level === "personal"
      ? ["Music", "Style", "Captions", "Voice"]
      : ["Memories", "Captions", "Music", "Voice", "Style", "Selfie", "Words"];
