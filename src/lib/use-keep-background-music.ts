import { useEffect, useRef, useState } from "react";
import { createStandaloneSoundtrack } from "./keep-soundtrack-transport";
import { createNativeBackgroundMusic, nativeUsesDeviceVolume } from "./keep-native-background-music";

export function useKeepBackgroundMusic(mood: string, volume: number) {
  const session = useRef<ReturnType<typeof createStandaloneSoundtrack> | null>(null);
  const nativePreferred = useRef(false);
  const [native, setNative] = useState(false);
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
    nativePreferred.current = false;
    setNative(false);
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

  const play = async (useNative: boolean) => {
    requested.current = true;
    pending.current = true;
    setLoading(true);
    setPlaying(false);
    setError(false);
    const id = ++generation.current;
    try {
      const interrupted = (failed?: boolean) => reset(!!failed, true);
      if (!session.current) {
        // Older iOS/webviews without AudioSession cannot reliably route
        // Web Audio through Silent Mode. Use direct media on the first tap.
        const needsNative = useNative || (nativeUsesDeviceVolume() && !("audioSession" in navigator));
        if (needsNative) {
          nativePreferred.current = true;
          setNative(true);
          session.current = createNativeBackgroundMusic(mood, volume, interrupted);
        } else {
          try { session.current = createStandaloneSoundtrack(mood, volume, interrupted); }
          catch {
            // A missing/unsupported audio context is a synchronous failure,
            // so native playback can still use the same original tap.
            nativePreferred.current = true;
            setNative(true);
            session.current = createNativeBackgroundMusic(mood, volume, interrupted);
          }
        }
      }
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
  const toggle = () => {
    if (requested.current) { reset(); return; }
    return play(nativePreferred.current);
  };
  const standardAvailable = !(nativeUsesDeviceVolume() && typeof navigator !== "undefined" && !("audioSession" in navigator));
  const switchPlayback = () => {
    // Stop the old route before starting a new one. Explicit user gesture
    // provides native media permission even when Web Audio claimed success.
    reset(false, true);
    const next = !nativePreferred.current;
    nativePreferred.current = next;
    setNative(next);
    return play(next);
  };
  return { playing, loading, error, toggle, native, switchPlayback, standardAvailable, deviceVolume: native && nativeUsesDeviceVolume() };
}
