import { useEffect, useRef, useState } from "react";
import { createStandaloneSoundtrack } from "./keep-soundtrack-transport";

export function useKeepBackgroundMusic(mood: string, volume: number) {
  const session = useRef<ReturnType<typeof createStandaloneSoundtrack> | null>(null);
  const requested = useRef(false);
  const pending = useRef(false);
  const generation = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const reset = (failed = false, dispose = false) => {
    ++generation.current;
    requested.current = false;
    if (dispose || pending.current || failed) {
      session.current?.stop();
      session.current = null;
    } else session.current?.pause();
    pending.current = false;
    setPlaying(false);
    setLoading(false);
    setError(failed);
  };
  useEffect(() => {
    setPlaying(false);
    setLoading(false);
    setError(false);
    const hide = () => {
      if (document.hidden) reset(false, true);
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", hidePage);
    function hidePage() { reset(false, true); }
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", hidePage);
      ++generation.current;
      requested.current = false;
      pending.current = false;
      session.current?.stop();
      session.current = null;
    };
  }, [mood]);
  useEffect(() => {
    session.current?.setVolume(volume);
  }, [volume]);

  const toggle = async () => {
    if (requested.current) {
      reset();
      return;
    }
    requested.current = true;
    pending.current = true;
    setLoading(true);
    setPlaying(false);
    setError(false);
    const id = ++generation.current;
    try {
      session.current ??= createStandaloneSoundtrack(mood, volume, failed => reset(!!failed, true));
      await session.current.play();
      if (id !== generation.current) return;
      pending.current = false;
      setLoading(false);
      setPlaying(true);
    } catch {
      if (id !== generation.current) return;
      // A fresh context on the next tap recovers from iOS interruptions,
      // failed unlocks and bad decoder state without overlapping sources.
      reset(true, true);
    }
  };
  return { playing, loading, error, toggle };
}
