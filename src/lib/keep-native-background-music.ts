import { soundtrackPath } from "../../supabase/functions/keep-render/soundtrack";
import { acquirePlaybackSession, claimSoundtrackFocus, lockOriginalAudioRate, releasePlaybackSession, releaseSoundtrackFocus } from "./keep-audio-rate";

/** A direct device player, independent of Web Audio. Only used when explicitly
 * requested or Web Audio is unavailable. Some WebKit failures leave a healthy
 * audio clock but route no sound to the speaker; JS cannot detect that reliably.
 * Replaying the same bundled track in a native element provides a second route. */
export function createNativeBackgroundMusic(mood: string, volume: number, onInterrupted: (failed?: boolean) => void) {
  const path = soundtrackPath(mood);
  if (!path) throw new Error("The original soundtrack is unavailable.");
  const audio = new Audio(path);
  const owner = {};
  const unlockRate = lockOriginalAudioRate(audio);
  audio.preload = "auto";
  audio.loop = true;

  let disposed = false, wanted = false, playing = false, epoch = 0;
  let startupCancel: (() => void) | undefined;
  let watchdog: ReturnType<typeof setInterval> | undefined;
  const setVolume = (value: number) => {
    // In this explicit fallback mode the user owns the hardware volume.
    // Don't leave a hidden software mute if the previous PCM slider was 0.
    if (nativeUsesDeviceVolume()) {
      audio.muted = false;
      return;
    }
    const level = Math.max(0, Math.min(1, value));
    try { audio.volume = level; } catch { /* device may own media volume */ }
    audio.muted = level === 0;
  };
  setVolume(volume);
  const clearWatchdog = () => {
    if (watchdog !== undefined) clearInterval(watchdog);
    watchdog = undefined;
  };
  const pause = () => {
    wanted = false;
    playing = false;
    ++epoch;
    startupCancel?.();
    startupCancel = undefined;
    clearWatchdog();
    audio.pause();
    releaseSoundtrackFocus(owner);
    releasePlaybackSession(owner);
  };
  const interrupt = (failed = true) => {
    if (!wanted || disposed) return;
    pause();
    onInterrupted(failed);
  };
  const onError = () => interrupt();
  const onPause = () => { if (playing && audio.paused) interrupt(); };
  const onEnded = () => interrupt();
  audio.addEventListener("error", onError);
  audio.addEventListener("pause", onPause);
  audio.addEventListener("ended", onEnded);

  return {
    async play() {
      if (disposed) throw new Error("Music session closed.");
      if (wanted) return;
      wanted = true;
      const id = ++epoch;
      claimSoundtrackFocus(owner, () => interrupt(false));
      acquirePlaybackSession(owner, true);
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        // Start on the actual tap, with no async fetch or decoder between the
        // gesture and the media play() call.
        const deadline = new Promise<void>((resolve, reject) => {
          startupCancel = resolve;
          timeout = setTimeout(() => reject(new Error("Music took too long to start.")), 12000);
        });
        await Promise.race([audio.play(), deadline]);
        if (disposed || id !== epoch) return;
        if (audio.paused || audio.error) throw new Error("Music could not start.");
        playing = true;
        let previous = audio.currentTime, stalls = 0;
        watchdog = setInterval(() => {
          if (!wanted || disposed) return;
          const current = audio.currentTime;
          // A loop can legitimately return to the beginning of the same track.
          if (audio.paused || audio.error || (Math.abs(current - previous) <= .01 && ++stalls >= 4)) {
            interrupt();
            return;
          }
          if (Math.abs(current - previous) > .01) stalls = 0;
          previous = current;
        }, 1000);
      } catch (error) {
        if (disposed || id !== epoch) return;
        pause();
        throw error;
      } finally {
        clearTimeout(timeout);
        if (id === epoch) startupCancel = undefined;
      }
    },
    pause,
    setVolume,
    stop() {
      if (disposed) return;
      disposed = true;
      pause();
      audio.removeEventListener("error", onError);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("ended", onEnded);
      unlockRate();
      audio.removeAttribute("src");
      audio.load();
    },
  };
}

/** Safari on iPhone/iPad controls native-media volume via the device, not a
 * reliable JavaScript gain. Keep the fine-grained slider on the PCM route. */
export function nativeUsesDeviceVolume() {
  if (typeof navigator === "undefined") return false;
  return /iPhone|iPad|iPod/i.test(navigator.userAgent ?? "") ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
