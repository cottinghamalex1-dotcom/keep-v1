import { expect, it } from "vitest";
import { KEEP_MUSIC_LEAD_SECONDS, KEEP_MUSIC_TAIL_SECONDS, musicEnvelope } from "@/lib/keep-audio";

it("lets the music play for 2–3 seconds before voice, then ducks it gently", () => {
  const env = musicEnvelope(KEEP_MUSIC_LEAD_SECONDS, 55);
  expect(env.voiceStart).toBe(2.8);
  expect(env.introPeak).toBeGreaterThan(0.5);
  expect(env.introPeak).toBeLessThan(env.duckStart);
  expect(env.duckStart).toBeGreaterThan(2);
  expect(env.duckStart).toBeLessThan(env.voiceStart);
  expect(env.duckEnd).toBeGreaterThan(env.voiceStart);
  expect(env.duckEnd).toBeLessThan(env.voiceStart + 0.6);
});

it("restores the instrumental after the last word, then fades to silence", () => {
  const env = musicEnvelope(KEEP_MUSIC_LEAD_SECONDS, 55);
  expect(env.voiceEnd).toBeCloseTo(57.8, 3);
  expect(env.outroRise).toBeGreaterThan(env.voiceEnd);
  expect(env.outroRise).toBeLessThan(env.outroFadeStart);
  expect(env.outroEnd).toBe(env.voiceEnd + KEEP_MUSIC_TAIL_SECONDS);
  expect(env.outroEnd - env.voiceEnd).toBeGreaterThanOrEqual(4);
});

it("preserves configurable fade length without changing the narration start", () => {
  const fast = musicEnvelope(2.8, 55, 1, 1.2);
  const slow = musicEnvelope(2.8, 55, 4, 3.6);
  expect(fast.voiceStart).toBe(slow.voiceStart);
  expect(fast.introPeak).toBeLessThan(slow.introPeak);
  expect(fast.outroFadeStart).toBeGreaterThan(slow.outroFadeStart);
  expect(fast.outroEnd).toBe(slow.outroEnd);
});

it("supports the short, scrubbable editor bed without scheduling events backwards", () => {
  const env = musicEnvelope(0.8, 55);
  expect(env.introPeak).toBeLessThan(env.duckStart);
  expect(env.duckStart).toBeLessThan(env.duckEnd);
  expect(env.duckEnd).toBeLessThan(env.voiceEnd);
});

import { musicGainPoints, musicUnderLevel } from "../../supabase/functions/keep-render/composition";

it.each([0.8, 2.8, 7.5, 14])("eases through the voice handoff without gain jumps at a %ss intro", intro => {
  const e = musicEnvelope(intro, 100);
  for (const ducking of [true, false]) {
    const level = 0.24, under = musicUnderLevel(level, ducking);
    const points = musicGainPoints(intro, 100, level, under, level);
    expect(points[0]).toEqual([0, 0]);
    expect(points.at(-1)).toEqual([e.outroEnd, 0]);
    for (let i = 1; i < points.length; i++) {
      expect(points[i]![0]).toBeGreaterThan(points[i - 1]![0]);
    }
    const duck = points.filter(([time]) => time >= e.duckStart && time <= e.duckEnd);
    expect(duck).toHaveLength(17);
    expect(duck[0]![1]).toBe(level);
    expect(duck.at(-1)![1]).toBeCloseTo(under);
    const changes = duck.slice(1).map(([, gain], i) => duck[i]![1] - gain);
    expect(changes.every(delta => delta >= 0)).toBe(true);
    expect(changes[0]!).toBeLessThan(changes[7]! / 5);
    expect(changes.at(-1)!).toBeLessThan(changes[7]! / 5);
    expect(points.find(([time]) => time === e.voiceEnd)?.[1]).toBe(under);
  }
});

it("extends only Hear's musical tail without changing the rise or spoken-word timing", () => {
  const tail = 9;
  const standard = musicEnvelope(2.8, 55);
  const hear = musicEnvelope(2.8, 55, 2.5, 3, tail);
  expect(hear.voiceEnd).toBe(standard.voiceEnd);
  expect(hear.outroRise).toBe(standard.outroRise);
  expect(hear.outroFadeStart).toBeGreaterThan(standard.outroFadeStart);
  expect(hear.outroEnd).toBeCloseTo(hear.voiceEnd + tail);
  expect(musicGainPoints(2.8, 55, .24, .07, .24, 2.5, 3, tail).at(-1)).toEqual([hear.outroEnd, 0]);
});
