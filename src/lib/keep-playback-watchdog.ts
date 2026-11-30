import { useEffect, useRef, useState } from "react";

/** Browsers do not reliably dispatch waiting/error when a media request hangs.
 * Watch the authored playback clock rather than the browser's network events.
 * An intentional pause, autoplay block or completed experience disarms it. */
export function usePlaybackWatchdog(active: boolean, progress: number, timeoutMs = 15_000) {
  const latest = useRef(progress);
  latest.current = progress;
  const [stalled, setStalled] = useState(false);
  useEffect(() => {
    setStalled(false);
    if (!active) return;
    let last = latest.current;
    let lastAdvance = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      if (Math.abs(latest.current - last) > .001) {
        last = latest.current;
        lastAdvance = now;
        setStalled(false);
      } else if (now - lastAdvance >= timeoutMs) setStalled(true);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [active, timeoutMs]);
  return active && stalled;
}
