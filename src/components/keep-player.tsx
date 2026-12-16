import { KeepFilmCard } from "@/components/keep-film-card";
import { KeepFilmCaption } from "@/components/keep-film-caption";
import { CinematicMedia } from "@/components/cinematic-media";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { usePlaybackWatchdog } from "@/lib/keep-playback-watchdog";
import { waitForOpeningBuffer } from "@/lib/keep-opening-buffer";
import { ArrowLeft, Volume2, VolumeX, Pause, Play } from "lucide-react";
import { leaveKeepFullscreen } from "@/lib/keep-fullscreen";
import { Button } from "@/components/ui/button";
import { createKeepVoiceMix, settleNarrationPosition, KEEP_MUSIC_TAIL_SECONDS, type MusicBalance } from "@/lib/keep-audio";
import type { AudioMix, CaptionCue } from "@/lib/keep-project";
import { captionAtTime, recoverCaptionTiming } from "@/lib/keep-caption-timing";
import { filmTotal, sceneDuration, sceneElapsed as filmSceneElapsed, sceneIndexAt } from "@/lib/keep-film-timing";
import { keepOpeningLeadSeconds, KEEP_OPENING_PHOTO_FADE_SECONDS } from "@/lib/keep-opening-timing";
import couple from "@/assets/memory-couple.jpg";
import home from "@/assets/memory-home.jpg";
import wedding from "@/assets/memory-wedding.jpg";
import travel from "@/assets/memory-travel.jpg";

export const memoryImages = [couple, wedding, travel, home, couple, travel, home, wedding, couple, home];
export const memoryLabels = ["The beginning", "Our wedding", "The places we've been", "The little things", "Us, always", "Another adventure", "Our family", "That day", "Everyday magic", "Home"];
const defaultLines = ["You make people feel at home.", "I still remember that day.", "Through every version of us.", "Then I got to watch you become a mom.", "I'd choose this life with you again."];

const styleSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export type PlayerMedia = { url: string; kind: "image" | "video"; isSelfie?: boolean | undefined; videoStartSec?: number | undefined; videoEndSec?: number | undefined; displayDurationSec?: number | undefined; focusX?: number | undefined; focusY?: number | undefined; zoom?: number | undefined; motion?: "in" | "out" | "left" | "right" | undefined; transition?: "fade" | "dissolve" | "cut" | undefined };
type Props = {
  name: string; from: string; year: string; onExit: () => void; onFinish?: () => void; recipient?: boolean; style?: string; captions?: string;
  subtitle?: string | undefined; openingMessage?: string | undefined; closingLine?: string | undefined; media?: PlayerMedia[] | undefined; audioUrl?: string | undefined; audioDuration?: number | undefined; lines?: string[] | undefined;
  captionCues?: CaptionCue[] | undefined; musicMood?: string | undefined; voiceMusicBalance?: string | undefined; voiceVolume?: number | undefined; musicVolume?: number | undefined; captionPosition?: "top" | "middle" | "bottom" | undefined; captionLines?: number | undefined; captionSize?: number | undefined; audioMix?: AudioMix | undefined;
  /** Notify the recipient experience once the first real photo/video frame can be displayed. */
  onOpeningFrameReady?: (() => void) | undefined;
  externalCinematicOpening?: boolean;
  /** A published cover may prepare its player without starting any media. */
  startRequested?: boolean;
  unlockAudioRef?: RefObject<(() => void) | null> | undefined;
  onOpeningProgress?: ((seconds: number) => void) | undefined;
  onOpeningBlocked?: (() => void) | undefined;
  onPlaybackError?: (() => void) | undefined;
  /** A decoded image alone does not mean the recipient heard the message. */
  onPlaybackStarted?: (() => void) | undefined;
};

export function KeepPlayer({ name, from, year, onExit, onFinish, recipient = false, style = "Natural", captions = "Reel", subtitle, openingMessage, closingLine, media, audioUrl, audioDuration, lines, captionCues = [], musicMood = "Warm + Nostalgic", voiceMusicBalance = "Balanced", voiceVolume = 60, musicVolume = 60, captionPosition = "bottom", captionLines = 2, captionSize = 100, audioMix, onOpeningFrameReady, externalCinematicOpening = false, startRequested = true, unlockAudioRef, onOpeningProgress, onOpeningBlocked, onPlaybackError, onPlaybackStarted }: Props) {
  const cinematicOpening = !!recipient && !!audioUrl;
  const introSeconds = audioUrl ? keepOpeningLeadSeconds(openingMessage, cinematicOpening) : 0;
  const [silentScene, setScene] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [playbackRetry, setPlaybackRetry] = useState(0);
  const [audioTime, setAudioTime] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [masterDuration, setMasterDuration] = useState(audioDuration);
  const [voiceStarted, setVoiceStarted] = useState(false);
  const [openingMusicStarted, setOpeningMusicStarted] = useState(false);
  const [voiceEnded, setVoiceEnded] = useState(false);
  const [silentClosing, setSilentClosing] = useState(false);
  const [voiceBuffering, setVoiceBuffering] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [mediaReady, setMediaReady] = useState(false);
  // A stalled download or missing browser event must not trap the recipient.
  const slowPlayback = usePlaybackWatchdog(startRequested && !!onPlaybackError && playing && !blocked && !voiceEnded && !silentClosing, elapsedSeconds);
  useEffect(()=>{if(slowPlayback)onOpeningBlocked?.();},[slowPlayback,onOpeningBlocked]);
  const controlsTimer = useRef<number | null>(null);
  const finishSent = useRef(false);
  const voiceStartedRef = useRef(false);
  const firstVoiceConfirmed = useRef(false);
  const initialVoiceRetries = useRef(0);
  const silentElapsedRef = useRef(0);
  const introTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const mix = useRef<ReturnType<typeof createKeepVoiceMix>>(null);
  const unlockGesture = useRef<(() => void) | null>(null);
  const narrationPrime = useRef<Promise<boolean> | null>(null);
  const narrationPriming = useRef(false);
  const endingTimer = useRef<number | null>(null);
  const tailRemainingRef = useRef(KEEP_MUSIC_TAIL_SECONDS*1000);
  const tailStartedAtRef = useRef(0);
  // Parent/editor updates may recreate the media array without changing a frame.
  // Keep image layers and decode warmups stable across those unrelated rerenders.
  const mediaFingerprint = JSON.stringify(media ?? []);
  const items: PlayerMedia[] = useMemo(() => media?.length ? media : memoryImages.map((url) => ({ url, kind: "image" as const })), [mediaFingerprint]);
  // The narration sample is the only authored position. A separate scene state
  // could advance one render ahead of the caption (especially at 4s boundaries).
  const narrationDuration = masterDuration || audioDuration;
  const scene = audioUrl ? sceneIndexAt(items, audioTime, narrationDuration) : silentScene;
  const words = lines?.length ? lines : defaultLines;
  // Older published Keeps may have provider timestamps that are in range but unusable.
  // Fix playback timing without changing their narration or caption text.
  const playbackCues = useMemo(() => recoverCaptionTiming([], captionCues, masterDuration || audioDuration || 0).cues, [captionCues, masterDuration, audioDuration]);
  const closing = voiceEnded || silentClosing;
  const end = finishSent.current; // Hold the final frame underneath the farewell until completion.

  // Preload the real first frame behind the dark dedication so it can dissolve
  // into photography without showing an empty screen or interrupting audio.
  useEffect(() => {
    if (startRequested && mediaReady && (!audioUrl || openingMusicStarted)) { onOpeningFrameReady?.(); if (!audioUrl) onPlaybackStarted?.(); }
  }, [startRequested, mediaReady, openingMusicStarted, onOpeningFrameReady, audioUrl, onPlaybackStarted]);

  // The actual on-screen media owns readiness. Previously this component
  // decoded three large photos in addition to CinematicMedia's warmups, which
  // kept duplicate full-resolution frames in Safari memory for the entire film.
  // Wait for CinematicMedia to confirm the visible first frame instead.
  // Once ready, an updated media manifest must not restart the opening clock
  // or pause narration while another already-visible photo is being replaced.

  const showControls = () => {
    setControlsVisible(true);
    if (controlsTimer.current !== null) window.clearTimeout(controlsTimer.current);
    if (playing && !end) controlsTimer.current = window.setTimeout(() => {
      setControlsVisible(false);
      controlsTimer.current = null;
    }, 2200);
  };
  useEffect(() => {
    if (controlsTimer.current !== null) window.clearTimeout(controlsTimer.current);
    // Let recipients see the controls for the first moments of actual playback,
    // not only while the first photo is still downloading.
    if (startRequested && playing && mediaReady && !end) {
      setControlsVisible(true);
      controlsTimer.current = window.setTimeout(() => {
        setControlsVisible(false);
        controlsTimer.current = null;
      }, 2200);
    } else setControlsVisible(true);
    return () => {
      if (controlsTimer.current !== null) window.clearTimeout(controlsTimer.current);
      controlsTimer.current = null;
    };
  }, [startRequested, playing, mediaReady, end]);

  // A phone call or backgrounded Safari must not let a hidden video/soundtrack
  // run ahead. Resume only when the recipient presses Play again.
  useEffect(()=>{
    const onHide=()=>{if(startRequested && document.hidden)setPlaying(false);};
    document.addEventListener("visibilitychange",onHide);
    return ()=>document.removeEventListener("visibilitychange",onHide);
  },[startRequested]);

  // The last image is held beneath a dark farewell. The final page must
  // never abruptly replace the last frame, even for photo-only Keeps.
  useEffect(() => {
    if (audioUrl || !silentClosing || !playing || finishSent.current) return;
    const timer = window.setTimeout(() => {
      if (finishSent.current) return;
      finishSent.current = true;
      onFinish?.();
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [audioUrl, silentClosing, playing, onFinish]);

  // The first photograph is already framed and decoded under the cover.
  // Hold its exact starting camera through the music-only dedication; the
  // shared live camera eases in only after narration begins. Do not switch
  // between an intro-clock zoom and a narration-clock zoom at the dissolve.
  const targetSceneSeconds = sceneDuration(items, Math.max(0, scene), audioUrl ? narrationDuration : undefined) || 7;
  const visualSceneElapsed = audioUrl
    ? voiceStarted ? filmSceneElapsed(items, scene, audioTime, masterDuration || audioDuration) : 0
    : filmSceneElapsed(items, scene, elapsedSeconds);
  // Silent/photo-only Keeps retain one clock across pause and resume, rather
  // than restarting the timer for the current image after every interruption.
  useEffect(() => {
    if (!startRequested || audioUrl || !playing || !mediaReady || silentClosing) return;
    let last = performance.now();
    const update = () => {
      const now = performance.now();
      const total = filmTotal(items);
      silentElapsedRef.current = Math.min(total, silentElapsedRef.current + Math.max(0, now - last) / 1000);
      last = now;
      setElapsedSeconds(silentElapsedRef.current);
      if (silentElapsedRef.current >= total) {
        setSilentClosing(true);
        return;
      }
      const nextScene = sceneIndexAt(items, silentElapsedRef.current);
      setScene(current => current === nextScene ? current : nextScene);
    };
    const timer = window.setInterval(update, 100);
    return () => { window.clearInterval(timer); update(); };
  }, [startRequested, playing, mediaReady, audioUrl, items, silentClosing]);

  // A passive progress display follows real narration time, including its
  // musical lead-in and outro. It never advances while the voice is buffering.
  useEffect(() => {
    if (!startRequested || !audioUrl || !playing || !mediaReady || end) return;
    const update = () => {
      if (voiceEnded) {
        const remaining = Math.max(0, tailRemainingRef.current - Math.max(0, performance.now() - tailStartedAtRef.current));
        setElapsedSeconds(introSeconds + (masterDuration || audioDuration || 0) + (KEEP_MUSIC_TAIL_SECONDS - remaining / 1000));
      } else if (voiceStartedRef.current && (!recipient || firstVoiceConfirmed.current)) {
        setElapsedSeconds(introSeconds + (audio.current?.currentTime ?? 0));
      } else if (introTimerRef.current !== null) {
        // No wall-clock animation over a downloading, interrupted or suspended soundtrack.
        setElapsedSeconds(Math.min(introSeconds, mix.current?.musicPosition() ?? 0));
      }
    };
    update();
    if (onOpeningProgress) {
      // Animate the actual music lead at display refresh rate while the cover
      // is visible. The existing narration clock remains the single authority.
      let raf = 0;
      const tick = () => { update(); raf = requestAnimationFrame(tick); };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }
    const timer = window.setInterval(update, 100);
    return () => window.clearInterval(timer);
  }, [startRequested, audioUrl, playing, mediaReady, end, voiceEnded, masterDuration, audioDuration, introSeconds, onOpeningProgress]);

  // Poll the audio's playback position at animation-frame cadence. Never run
  // an independent slideshow timer over a buffered or stalled recording.
  useEffect(() => {
    if (!startRequested || !audioUrl || !playing || !mediaReady || end) return;
    let raf = 0;
    let lastPublished = -1;
    const tick = () => {
      const element = audio.current;
      if (element && voiceStartedRef.current && (!recipient || firstVoiceConfirmed.current) && !element.paused && !element.seeking) {
        const time = element.currentTime;
        // Sample the actual narration clock with sub-frame caption precision.
        // React updates only when the audio position advances, never on slideshow timers.
        if (lastPublished < 0 || Math.abs(time - lastPublished) >= 0.055) {
          lastPublished = time;
          setAudioTime(time);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [startRequested, audioUrl, playing, mediaReady, end]);

  // A browser can restore a stale position in its native play/playing event
  // even after a successful rewind. Retry the initial handoff once, while the
  // voice gate is silent and the first photograph/captions are still at zero.
  const verifyVoiceStart = (element: HTMLAudioElement, confirm = false) => {
    if (!recipient || firstVoiceConfirmed.current || !voiceStartedRef.current) return true;
    if (!element.seeking && Number.isFinite(element.currentTime) && Math.abs(element.currentTime) <= .5) {
      if (confirm) firstVoiceConfirmed.current = true;
      return true;
    }
    voiceStartedRef.current = false;
    setVoiceStarted(false);
    mix.current?.holdNarration?.();
    element.pause();
    void mix.current?.pause();
    setAudioTime(0);
    if (mix.current && initialVoiceRetries.current++ === 0) setPlaybackRetry(value => value + 1);
    else { setPlaying(false); setBlocked(true); }
    return false;
  };

  useLayoutEffect(() => {
    const a = audio.current;
    if (!a || !audioUrl) return;
    const controller = createKeepVoiceMix(a, musicMood, (["Soft", "Balanced", "Full"].includes(voiceMusicBalance) ? voiceMusicBalance : "Balanced") as MusicBalance, audioDuration || 1, introSeconds, audioMix, false, () => { setPlaying(false); setBlocked(true); }, recipient);
    mix.current = controller;
    controller?.setLevels(voiceVolume, musicVolume);
    if (controller) controller.setMuted(muted);
    const authorize = () => {
      // Activate the native media session AND the exact narration element
      // synchronously inside the original tap. Authorizing the Web Audio
      // context alone does not authorize the later HTMLMediaElement.play().
      void controller?.unlock().catch(() => undefined);
      if (controller && recipient && !voiceStartedRef.current) {
        narrationPriming.current = true;
        const prime = controller.primeNarration();
        narrationPrime.current = prime;
        void prime.finally(() => {
          if (narrationPrime.current === prime) narrationPriming.current = false;
        });
      }
    };
    unlockGesture.current = authorize;
    if (unlockAudioRef) unlockAudioRef.current = authorize;
    return () => {
      if (unlockAudioRef) unlockAudioRef.current = null;
      unlockGesture.current = null;
      narrationPrime.current = null;
      narrationPriming.current = false;
      if (!a.paused) a.pause();
      if (endingTimer.current) window.clearTimeout(endingTimer.current);
      endingTimer.current = null;
      void controller?.stop();
      mix.current = null;
    };
  }, [audioUrl]);
  useEffect(() => {
    if (masterDuration || audioDuration) mix.current?.setNarrationDuration(masterDuration || audioDuration!, introSeconds);
  }, [masterDuration, audioDuration, introSeconds]);

  useEffect(() => {
    if (!mix.current) return;
    mix.current.restartMusic(musicMood, (["Soft", "Balanced", "Full"].includes(voiceMusicBalance) ? voiceMusicBalance : "Balanced") as MusicBalance, audioMix);
    if (recipient) void mix.current.prepare().catch(() => undefined);
  }, [audioUrl, recipient, musicMood, voiceMusicBalance, audioMix?.fadeIn, audioMix?.fadeOut, audioMix?.ducking]);

  useEffect(() => {
    const a = audio.current;
    if (!a || !audioUrl) return;
    let cancelled = false;
    if (!startRequested || !playing || !mediaReady || end) {
      // A first-frame decode or the cover's flushSync must not abort a native
      // play() already requested inside the original tap. A real pause/exit
      // may still cancel that request.
      if (!narrationPriming.current || !playing || end) a.pause();
      void mix.current?.pause();
      return;
    }
    const openingBufferAbort = new AbortController();
    const start = async () => {
      const controller = mix.current;
      // Starting music first is essential: the voice must never run ahead of
      // a slow-loading MP3 or a suspended iOS AudioContext.
      try {
        if (!controller) throw new Error("Music mixing is unavailable");
        // In the cold-mount path the gesture callback is installed by the
        // synchronous render immediately after this effect. Let that same
        // click finish, then wait for the silent native play/rewind to settle.
        await Promise.resolve();
        if (cancelled) return;
        if (narrationPrime.current && !(await narrationPrime.current)) throw new Error("Narration was not authorized");
        if (!voiceStartedRef.current && !(await settleNarrationPosition(a, 0))) throw new Error("Narration rewind did not complete");
        if (cancelled) return;
        // Do not start even the opening music until the spoken opening is buffered.
        // The original tap already authorized this exact element; keep it paused at zero.
        if (recipient && !voiceStartedRef.current && !(await waitForOpeningBuffer(a, openingBufferAbort.signal))) throw new Error("Narration opening is not buffered");
        if (cancelled) return;
        // A newly opened recipient experience cannot inherit a prepared soundtrack's offset.
        // Do not reset the clock when the viewer is simply resuming a paused opening.
        if (recipient && !openingMusicStarted) controller.seekNarration?.(0);
        await controller.play();
      } catch {
        if (!cancelled) setBlocked(true);
        return;
      }
      // A stale asynchronous start must not pause a newer playback attempt.
      // The current effect owns pausing; disposal owns the old controller.
      if (cancelled) return;
      setBlocked(false);
      setOpeningMusicStarted(true);
      if (voiceStartedRef.current) {
        // During the outro, the music continues after the audio element ends.
        if (!a.ended) void a.play().catch(() => { if (!cancelled) { void controller.pause(); setBlocked(true); } });
        return;
      }
      // The decoded soundtrack is the clock for the whole opening, not a timer
      // that can expire while the device has not emitted any audio.
      introTimerRef.current = window.setInterval(() => {
        if (cancelled || controller.musicPosition() < introSeconds) return;
        if (introTimerRef.current !== null) window.clearInterval(introTimerRef.current);
        introTimerRef.current = null;
        const beginNarration = () => {
          if (cancelled) return;
          setAudioTime(0);
          voiceStartedRef.current = true;
          controller.releaseNarration?.();
          void a.play().then(() => {
            if (!cancelled && voiceStartedRef.current && verifyVoiceStart(a, true)) {
              setVoiceStarted(true); setBlocked(false);
            }
          }).catch(() => {
            // iOS may reject delayed audio.play(). Freeze the soundtrack's
            // envelope so it cannot run ahead of narration while we request a tap.
            if (!cancelled && voiceStartedRef.current) { voiceStartedRef.current = false; a.pause(); void controller.pause(); setBlocked(true); }
          });
        };
        // Metadata restoration or a late decoder seek can happen AFTER priming
        // and during the music-only dedication. Verify zero again at the exact
        // handoff; do not expose or report a frame/caption from the wrong moment.
        if (recipient && (a.seeking || !Number.isFinite(a.currentTime) || Math.abs(a.currentTime) > .015)) {
          a.pause();
          void controller.pause();
          void settleNarrationPosition(a, 0).then(async ready => {
            if (cancelled) return;
            if (!ready) { setBlocked(true); return; }
            try { await controller.play(); }
            catch { if (!cancelled) setBlocked(true); return; }
            if (cancelled) return;
            // A second unexpected seek is a failed start, never a mid-film start.
            if (a.seeking || Math.abs(a.currentTime) > .015) { void controller.pause(); setBlocked(true); return; }
            beginNarration();
          });
        } else beginNarration();
      }, 25);
    };
    void start();
    return () => {
      cancelled = true;
      openingBufferAbort.abort();
      if (introTimerRef.current !== null) {
        window.clearInterval(introTimerRef.current);
        introTimerRef.current = null;
      }
    };
  }, [startRequested, playing, mediaReady, end, audioUrl, playbackRetry, introSeconds]);

  // After the final spoken word, keep the music outro playing. If the viewer
  // pauses, freeze this remaining tail instead of firing the completion screen
  // during a pause (or losing the end of the soundtrack).
  useEffect(()=>{
    if(!audioUrl || !voiceEnded || !playing || finishSent.current)return;
    tailStartedAtRef.current=performance.now();
    const remaining=Math.max(0,tailRemainingRef.current);
    endingTimer.current=window.setTimeout(()=>{
      endingTimer.current=null;
      tailRemainingRef.current=0;
      if(finishSent.current)return;
      finishSent.current=true;
      onFinish?.();
    },remaining);
    return ()=>{
      if(endingTimer.current!==null)window.clearTimeout(endingTimer.current);
      endingTimer.current=null;
      tailRemainingRef.current=Math.max(0,tailRemainingRef.current-(performance.now()-tailStartedAtRef.current));
    };
  },[audioUrl,voiceEnded,playing,onFinish]);

  useEffect(() => { mix.current?.setMuted(muted); }, [muted]);
  useEffect(() => { mix.current?.setLevels(voiceVolume, musicVolume); }, [voiceVolume, musicVolume]);
  useEffect(() => { mix.current?.setTrackMutes(!!audioMix?.voiceMuted, !!audioMix?.musicMuted); }, [audioMix?.voiceMuted, audioMix?.musicMuted]);
  useEffect(() => { mix.current?.setVoiceTone(audioMix?.voiceTone ?? "natural"); }, [audioMix?.voiceTone]);

  const resumeAudio = () => {
    // Directly unlock the audio context from the user's tap on iOS.
    const controller = mix.current;
    if (!controller) {
      // An older browser without Web Audio must still be able to hear its Keep.
      const element = audio.current;
      if (!element) return;
      const start = () => {
        setPlaying(true);
        voiceStartedRef.current = true;
        void element.play().then(() => {
          if (voiceStartedRef.current && verifyVoiceStart(element, true)) { setVoiceStarted(true); setBlocked(false); }
        }).catch(() => setBlocked(true));
      };
      if (recipient && !voiceStartedRef.current && (element.seeking || Math.abs(element.currentTime) > .015)) {
        element.pause();
        void settleNarrationPosition(element, 0).then(ready => { if (audio.current === element && ready) start(); else setBlocked(true); });
      } else start();
      return;
    }
    unlockGesture.current?.();
    // If the viewer deliberately resumes after the introduction, request the
    // native element directly in this gesture too, not from a later effect.
    if (voiceStartedRef.current && audio.current && !audio.current.ended) {
      void audio.current.play().catch(() => setBlocked(true));
    }
    setBlocked(false);
    setPlaying(true);
    setPlaybackRetry(value => value + 1);
  };
  const totalSeconds = audioUrl
    ? introSeconds + Math.max(0, masterDuration || audioDuration || 0) + KEEP_MUSIC_TAIL_SECONDS
    : filmTotal(items);
  const shownSeconds = Math.max(0, Math.min(totalSeconds, elapsedSeconds));
  const percent = totalSeconds > 0 ? Math.max(0, Math.min(100, shownSeconds / totalSeconds * 100)) : 0;
  const stamp = (seconds: number) => Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
  const item = scene >= 0 ? items[Math.min(scene, items.length - 1)] : undefined;
  const nextItem = scene >= 0 ? items[scene + 1] : undefined;
  const finalWords = closingLine?.trim() || "You are so loved.";
  // The selected cover is already mounted in the recipient shell. Keep its
  // word reveal synchronized with our original music / narration clock.
  useEffect(() => { onOpeningProgress?.(elapsedSeconds); }, [elapsedSeconds, onOpeningProgress]);
  useEffect(() => { if (blocked) onOpeningBlocked?.(); }, [blocked, onOpeningBlocked]);
  const openingDedication = openingMessage?.trim() || "";
  const openingTransitioning = cinematicOpening && (voiceStarted || elapsedSeconds >= introSeconds - KEEP_OPENING_PHOTO_FADE_SECONDS);
  const openingTextVisible = cinematicOpening && openingMusicStarted && !openingTransitioning;
  const preparingNarration = () => !voiceStartedRef.current && (narrationPriming.current || narrationPrime.current !== null);
  const activeCue = captionAtTime(playbackCues, audioTime, masterDuration || audioDuration);
  // A real recording must never display demo captions as a fallback.
  const captionText = audioUrl ? (voiceStarted && !voiceEnded ? activeCue?.text ?? "" : "") : (scene >= 0 ? words[scene % words.length] : "");

  return <div className="relative keep-h-screen keep-film-frame min-h-0 w-full overflow-hidden bg-[#F7F5F2] text-foreground" onClick={(event) => {
    if (closing || (event.target as HTMLElement).closest("button")) return;
    if (controlsVisible) setControlsVisible(false);
    else showControls();
  }}>
    {audioUrl && <audio key={audioUrl} ref={audio} crossOrigin="anonymous" src={audioUrl} playsInline preload="auto" onError={onPlaybackError} onPlay={event => { if (preparingNarration() || !startRequested || !verifyVoiceStart(event.currentTarget)) return; setVoiceEnded(false); setVoiceBuffering(false); tailRemainingRef.current=KEEP_MUSIC_TAIL_SECONDS*1000; }}
      onSeeking={event => { if (recipient && !firstVoiceConfirmed.current && voiceStartedRef.current && Math.abs(event.currentTarget.currentTime) > .5) verifyVoiceStart(event.currentTarget); }}
      onWaiting={() => { if(playing && voiceStartedRef.current){setVoiceBuffering(true);void mix.current?.pause();} }}
      onStalled={(event) => { if(event.currentTarget.readyState < 3 && playing && voiceStartedRef.current){setVoiceBuffering(true);void mix.current?.pause();} }}
      onPlaying={event => {if (preparingNarration() || !startRequested || (recipient && !voiceStartedRef.current) || !verifyVoiceStart(event.currentTarget, true)) return;if(voiceStartedRef.current)setVoiceStarted(true);setVoiceBuffering(false);onPlaybackStarted?.();if(playing&&voiceStartedRef.current)void mix.current?.play().catch(()=>{audio.current?.pause();setBlocked(true);});}} onLoadedMetadata={(event) => { const duration = event.currentTarget.duration; if (Number.isFinite(duration) && duration > 0) setMasterDuration(duration); }} onEnded={() => { if (!preparingNarration()) setVoiceEnded(true); }} onTimeUpdate={(e) => { if (preparingNarration() || !voiceStartedRef.current || (recipient && !firstVoiceConfirmed.current) || !playing || e.currentTarget.seeking) return; setAudioTime(e.currentTarget.currentTime); }} />}
    {item && !end && <><CinematicMedia item={item} nextItem={nextItem} followingItem={items[scene + 2]} sceneKey={scene} motionIndex={scene} playing={startRequested && playing && !blocked && !voiceEnded && !voiceBuffering && (!audioUrl || voiceStarted || item.kind === "image")} duration={targetSceneSeconds} onFirstFrameReady={()=>setMediaReady(true)}
      onMediaError={onPlaybackError} sceneElapsed={visualSceneElapsed} smoothMotion
      className="absolute inset-0" imageClassName={`editor-image-${styleSlug(style)}`} /><div className="pointer-events-none absolute inset-0 photo-shade" /></>}
    {cinematicOpening && !externalCinematicOpening && !end && <div
      aria-hidden={openingTransitioning}
      className={`pointer-events-none absolute inset-0 z-[25] flex items-center justify-center bg-[#171311] px-7 text-center text-[#F5EDE5] transition-opacity duration-[1500ms] ease-in-out motion-reduce:duration-0 ${openingTransitioning ? "opacity-0" : "opacity-100"}`}>
      <KeepFilmCard mode="opening" name={name} message={openingDedication} visible={openingTextVisible}/>
    </div>}
    {slowPlayback && !end && <div role="status" className="absolute inset-x-5 bottom-36 z-50 mx-auto max-w-sm rounded-2xl bg-[#171311]/90 p-4 text-center text-[#F7F5F2]">
      <p className="text-sm">Still loading your Keep…</p><button type="button" className="mt-2 min-h-11 text-xs underline underline-offset-4" onClick={onPlaybackError}>Try again or choose another way</button>
    </div>}
    {blocked && !end && <div className="absolute inset-x-0 bottom-24 z-40 flex justify-center px-6">
      <div className="flex flex-col items-center gap-2">
        <Button variant="keep" size="touch" onClick={resumeAudio}><Volume2 /> Tap to start your Keep</Button>
        {onPlaybackError && <button type="button" className="min-h-11 rounded-full bg-[#171311]/85 px-5 text-xs text-[#F7F5F2] underline underline-offset-4" onClick={onPlaybackError}>Choose another way or retry</button>}
      </div>
    </div>}
    {!end && <>
      {/* Keep's wordmark stays on screen throughout the film; only controls fade. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-[29] h-32 bg-gradient-to-b from-black/45 via-black/15 to-transparent" />
      <div inert={!controlsVisible} aria-hidden={!controlsVisible} className={`pointer-events-none absolute inset-x-0 top-0 z-30 bg-gradient-to-b from-black/65 via-black/25 to-transparent px-5 pb-12 pt-[max(22px,env(safe-area-inset-top))] transition-opacity duration-500 ease-out ${controlsVisible ? "opacity-100" : "opacity-0"}`}>
        <div className="flex items-center justify-between gap-3">
          <button type="button" aria-label="Exit preview" onClick={() => { leaveKeepFullscreen(); onExit(); }} className="pointer-events-auto flex size-11 items-center justify-center rounded-full border border-white/20 bg-black/25 text-[#F7F5F2] shadow-sm backdrop-blur-md transition-colors hover:bg-black/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
            <ArrowLeft className="size-5" strokeWidth={1.7} />
          </button>
          <span aria-hidden="true" className="flex-1" />
          <div className="flex items-center gap-2">
            <button type="button" aria-label={muted ? "Unmute" : "Mute"} onClick={() => { setMuted(!muted); showControls(); }} className="pointer-events-auto flex size-11 items-center justify-center rounded-full border border-white/20 bg-black/25 text-[#F7F5F2] shadow-sm backdrop-blur-md transition-colors hover:bg-black/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
              {muted ? <VolumeX className="size-5" strokeWidth={1.7} /> : <Volume2 className="size-5" strokeWidth={1.7} />}
            </button>
          </div>
        </div>
      </div>{scene >= 0 && <>{!media?.length && <div className="absolute inset-x-7 top-28 text-center eyebrow mb-5 text-foreground/80">{memoryLabels[scene % memoryLabels.length]}</div>}<KeepFilmCaption text={captionText??""} style={captions} position={captionPosition} lines={captionLines} captionSize={captionSize} /></>}
      <div aria-hidden={!controlsVisible} inert={!controlsVisible} className={`pointer-events-none absolute inset-x-7 z-30 text-white drop-shadow-[0_1px_3px_rgba(0,0,0,.65)] transition-opacity duration-500 ease-out ${controlsVisible ? "opacity-100" : "opacity-0"}`} style={{ bottom: "max(22px, env(safe-area-inset-bottom))" }}>
        <div className="mb-2 flex items-center justify-between text-[11px] font-medium tabular-nums tracking-[.025em]">
          <span>{stamp(shownSeconds)}</span>
          <span aria-label="Time remaining">−{stamp(Math.max(0, totalSeconds - shownSeconds))}</span>
        </div>
        <div role="progressbar" aria-label="Keep playback progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)} className="h-[3px] w-full overflow-hidden rounded-full bg-white/40">
          <div className="h-full rounded-full bg-white transition-[width] duration-100 ease-linear" style={{ width: percent + "%" }} />
        </div>
      </div>
      <div inert={!controlsVisible} aria-hidden={!controlsVisible} className={`pointer-events-none absolute left-0 right-0 z-30 flex justify-center transition-opacity duration-500 ease-out ${controlsVisible ? "opacity-100" : "opacity-0"}`} style={{ bottom: "calc(max(22px, env(safe-area-inset-bottom)) + 51px)" }}>
      <button type="button" aria-label={playing ? "Pause" : "Play"} onClick={() => { if (!playing && recipient && audioUrl) resumeAudio(); else setPlaying(!playing); showControls(); }} className="pointer-events-auto flex size-12 items-center justify-center rounded-full border border-white/25 bg-black/40 text-[#F7F5F2] shadow-lg backdrop-blur-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
        {playing ? <Pause className="size-5" fill="currentColor" /> : <Play className="ml-0.5 size-5" fill="currentColor" />}
      </button>
    </div></>}
    <div className="pointer-events-none absolute inset-x-0 top-0 z-[46] h-full">
      <img src="/brand/keep-film-wordmark.png" alt="Keep" className="absolute left-[40%] top-[5%] h-auto w-[20%]" />
    </div>
    {/* The existing final frame fades into a quiet dark dedication while the
        original soundtrack completes. No extra blank photo or hard cut. */}
    <div aria-hidden={!closing}
      className={`pointer-events-none absolute inset-0 z-[45] flex items-center justify-center bg-[#171311] px-9 text-center text-[#F5EDE5] transition-opacity duration-[1600ms] ease-in-out motion-reduce:duration-0 ${closing ? "opacity-100" : "opacity-0"}`}>
      <KeepFilmCard mode="closing" name={name} message={finalWords} sender={from} visible={closing}/>
    </div>
  </div>;
}
