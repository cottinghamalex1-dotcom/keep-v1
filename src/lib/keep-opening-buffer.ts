// Protect the spoken opening, not just the decoder's current frame.
export const KEEP_OPENING_BUFFER_SECONDS = 15;
const OPENING_BUFFER_TIMEOUT_MS = 15_000;

export function hasOpeningBuffer(media: Pick<HTMLMediaElement, "buffered" | "duration" | "readyState">): boolean {
  if (media.readyState < 2) return false;
  const target = Number.isFinite(media.duration) && media.duration > 0
    ? Math.min(KEEP_OPENING_BUFFER_SECONDS, media.duration)
    : KEEP_OPENING_BUFFER_SECONDS;
  // A cached later range (or the sum of disconnected ranges) is not the opening.
  for (let i = 0; i < media.buffered.length; i++) {
    if (media.buffered.start(i) <= 0.015 && media.buffered.end(i) >= target - 0.05) return true;
  }
  return false;
}

/** Wait silently at zero; cancellation belongs to the current player attempt. */
export function waitForOpeningBuffer(media: HTMLMediaElement, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted || media.error) return Promise.resolve(false);
  if (hasOpeningBuffer(media)) return Promise.resolve(true);
  return new Promise(resolve => {
    let finished = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let poll: ReturnType<typeof setInterval> | undefined;
    const events = ["progress", "loadedmetadata", "loadeddata", "canplay", "canplaythrough", "seeked"] as const;
    const finish = (ready: boolean) => {
      if (finished) return;
      finished = true;
      if (timeout !== undefined) clearTimeout(timeout);
      if (poll !== undefined) clearInterval(poll);
      for (const event of events) media.removeEventListener(event, check);
      media.removeEventListener("error", fail);
      media.removeEventListener("emptied", fail);
      signal.removeEventListener("abort", fail);
      resolve(ready);
    };
    const fail = () => finish(false);
    const check = () => {
      if (signal.aborted || media.error) fail();
      else if (hasOpeningBuffer(media)) finish(true);
    };
    for (const event of events) media.addEventListener(event, check);
    media.addEventListener("error", fail);
    media.addEventListener("emptied", fail);
    signal.addEventListener("abort", fail, { once: true });
    timeout = setTimeout(fail, OPENING_BUFFER_TIMEOUT_MS);
    // Mobile browsers sometimes grow the buffer without a progress event.
    poll = setInterval(check, 100);
    check();
  });
}
