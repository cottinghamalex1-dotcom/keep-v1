import { cameraMotion, type FilmMoment } from "../../supabase/functions/keep-render/composition";

/** Keep the first frame still during the dedication and the first spoken beat. */
export const LIVE_OPENING_PHOTO_HOLD_SECONDS = 0.65;
const MIN_PHOTO_MOVE_SECONDS = 7;
// Do not spend a long frame's elapsed time all at once when Safari resumes
// painting. The photograph can lag the audio slightly; it must never jump.
const MAX_CAMERA_FRAME_SECONDS = 1 / 30;

export function livePhotoTarget(elapsed: number, duration: number, firstPhoto: boolean) {
  const hold = firstPhoto ? LIVE_OPENING_PHOTO_HOLD_SECONDS : 0;
  const time = Math.max(0, elapsed - hold);
  // A soft acceleration avoids starting the camera at full speed immediately.
  const eased = time < 1 ? time * time / 2 : time - 0.5;
  // Normalize the eased travel to the actual (possibly re-timed) photo
  // window, not a fixed animation preset. Short legacy scenes still use the
  // gentle speed limit instead of rushing to the endpoint.
  const travel = Math.max(MIN_PHOTO_MOVE_SECONDS, duration - hold - 0.5);
  return Math.min(1, eased / travel);
}

export function advanceLivePhoto(current: number, target: number, frameSeconds: number) {
  return Math.min(Math.max(current, target), current + Math.min(MAX_CAMERA_FRAME_SECONDS, Math.max(0, frameSeconds)) / MIN_PHOTO_MOVE_SECONDS);
}

export function livePhotoTransform(moment: FilmMoment, index: number, fraction: number) {
  const { from, to, shift } = cameraMotion(moment, index);
  return `translateX(${shift[0] + (shift[1] - shift[0]) * fraction}%) scale(${from + (to - from) * fraction})`;
}
