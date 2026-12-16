import { describe, expect, it } from "vitest";
import { advanceLivePhoto, livePhotoTarget, livePhotoTransform, LIVE_OPENING_PHOTO_HOLD_SECONDS } from "@/lib/keep-live-camera";
import { cameraMotion } from "../../supabase/functions/keep-render/composition";

describe("live camera continuity", () => {
  it("waits through the first spoken beat and eases into its motion on exceptionally short scenes", () => {
    expect(livePhotoTarget(0, .6, true)).toBe(0);
    expect(livePhotoTarget(LIVE_OPENING_PHOTO_HOLD_SECONDS, .6, true)).toBe(0);
    expect(livePhotoTarget(0.75, .6, true)).toBeLessThan(.001);
    expect(livePhotoTarget(1.6, .6, true)).toBeLessThan(.07);
    expect(livePhotoTarget(4, 4, false)).toBe(.5);
  });

  it.each([4, 8, 15, 30, 60, 120])("keeps camera motion advancing until the end of a %is photo, including the closing second", duration => {
    for (const first of [false, true]) {
      const fractions = [1, 2, duration / 2, duration - 1, duration - .25, duration]
        .filter((time, i, times) => i === 0 || time > times[i-1]!)
        .map(time => livePhotoTarget(time, duration, first));
      for (let i=1;i<fractions.length;i++) expect(fractions[i]).toBeGreaterThan(fractions[i-1]!);
      expect(fractions.at(-1)).toBeLessThanOrEqual(1);
    }
  });
  it("never catches up in one frame after a long stall or reverses on a stale audio sample", () => {
    const next = advanceLivePhoto(.2, 1, 4);
    expect(next-.2).toBeLessThan(.005);
    expect(advanceLivePhoto(next, 0, 1/60)).toBe(next);
    expect(advanceLivePhoto(0, 0, 1/60)).toBe(0);
  });

  it.each(["in", "out", "left", "right"] as const)("preserves authored %s framing and caps per-frame scale and pan", motion => {
    const item = {motion, zoom:1.3, focusX:10, focusY:90};
    const cam = cameraMotion(item, 0);
    expect(livePhotoTransform(item,0,0)).toBe(`translateX(${cam.shift[0]}%) scale(${cam.from})`);
    const step = advanceLivePhoto(0,1,10);
    expect(Math.abs(cam.to-cam.from)*step).toBeLessThan(.0005);
    expect(Math.abs(cam.shift[1]-cam.shift[0])*step).toBeLessThan(.025);
  });
});
