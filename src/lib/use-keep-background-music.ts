import { useEffect, useRef, useState } from "react";
import { createStandaloneSoundtrack } from "./keep-soundtrack-transport";
export function useKeepBackgroundMusic(mood: string, volume: number) {
  const session = useRef<ReturnType<typeof createStandaloneSoundtrack> | null>(null);
  const requested = useRef(false),
    generation = useRef(0);
  const [playing, setPlaying] = useState(false),
    [error, setError] = useState(false);
  const pause = () => {
    ++generation.current;
    requested.current = false;
    session.current?.pause();
    setPlaying(false);
  };
  useEffect(() => {
    setPlaying(false);
    setError(false);
    const hide = () => {
      if (document.hidden) pause();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      ++generation.current;
      requested.current = false;
      session.current?.stop();
      session.current = null;
    };
  }, [mood]);
  useEffect(() => {
    session.current?.setVolume(volume);
  }, [volume]);
  const toggle = async () => {
    if (requested.current) {
      pause();
      return;
    }
    requested.current = true;
    setPlaying(true);
    setError(false);
    const id = ++generation.current;
    try {
      session.current ??= createStandaloneSoundtrack(mood, volume, pause);
      await session.current.play();
    } catch {
      if (id !== generation.current) return;
      pause();
      setError(true);
    }
  };
  return { playing, error, toggle };
}
