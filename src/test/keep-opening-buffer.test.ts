import { afterEach, describe, expect, it, vi } from "vitest";
import { hasOpeningBuffer, waitForOpeningBuffer } from "@/lib/keep-opening-buffer";

function ranges(parts: [number, number][]): TimeRanges {
  return { length: parts.length, start: i => parts[i]![0], end: i => parts[i]![1] };
}
function mediaWithBuffer(parts: [number, number][], duration = 60) {
  const media = document.createElement("audio");
  let buffered = ranges(parts);
  Object.defineProperties(media, {
    duration: { configurable: true, value: duration },
    readyState: { configurable: true, value: 3 },
    buffered: { configurable: true, get: () => buffered },
  });
  return { media, update: (next: [number, number][]) => {
    buffered = ranges(next);
    media.dispatchEvent(new Event("progress"));
  } };
}
afterEach(() => vi.useRealTimers());
describe("recipient opening buffer", () => {
  it("does not confuse the decoder's readiness or a later cached range with the opening", () => {
    expect(hasOpeningBuffer(mediaWithBuffer([[0, 2]]).media)).toBe(false);
    expect(hasOpeningBuffer(mediaWithBuffer([[10, 30]]).media)).toBe(false);
    expect(hasOpeningBuffer(mediaWithBuffer([[0, 2], [3, 30]]).media)).toBe(false);
    expect(hasOpeningBuffer(mediaWithBuffer([[0, 15]]).media)).toBe(true);
  });
  it("accepts the complete narration for a shorter Keep", () => {
    expect(hasOpeningBuffer(mediaWithBuffer([[0, 6]], 6).media)).toBe(true);
  });
  it("holds the start while a slow connection has only the first two seconds", async () => {
    const { media, update } = mediaWithBuffer([[0, 2]]);
    const started = vi.fn();
    const abort = new AbortController();
    const pending = waitForOpeningBuffer(media, abort.signal).then(started);
    await Promise.resolve();
    expect(started).not.toHaveBeenCalled();
    update([[0, 10]]);
    await Promise.resolve();
    expect(started).not.toHaveBeenCalled();
    update([[0, 15]]);
    await pending;
    expect(started).toHaveBeenCalledExactlyOnceWith(true);
    expect(media.currentTime).toBe(0);
  });
  it("cleans up and fails safely when a viewer leaves or the connection never catches up", async () => {
    vi.useFakeTimers();
    const { media, update } = mediaWithBuffer([]);
    const abort = new AbortController();
    const pending = waitForOpeningBuffer(media, abort.signal);
    abort.abort();
    update([[0, 20]]);
    expect(await pending).toBe(false);
    update([]);
    const retry = waitForOpeningBuffer(media, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(15000);
    expect(await retry).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});
