import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { ArrowLeft, Maximize, Minimize, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { toggleKeepFullscreen } from "@/lib/keep-fullscreen";

const clock = (value: number) => {
  const seconds = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
const roundButton = "pointer-events-auto flex size-11 shrink-0 items-center justify-center rounded-full border border-white/20 bg-black/35 text-white backdrop-blur-md focus-visible:outline-2 focus-visible:outline-white";

type Props = {
  videoRef: RefObject<HTMLVideoElement | null>;
  opening: boolean;
  onSeek: (seconds: number) => void;
  onExit: () => void;
};

/** Keep seeking and fullscreen in the same DOM as the cinematic title.
 * Native video-only fullscreen/PiP would expose the old encoded title card. */
export function KeepRenderedFilmControls({ videoRef, opening, onSeek, onExit }: Props) {
  const [visible, setVisible] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const timer = useRef<number | null>(null);
  const scrubbing = useRef(false);
  const clearTimer = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const show = useCallback(() => {
    clearTimer();
    setVisible(true);
    if (videoRef.current && !videoRef.current.paused && !scrubbing.current)
      timer.current = window.setTimeout(() => setVisible(false), 3200);
  }, [clearTimer, videoRef]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const sync = () => {
      setPosition(video.currentTime);
      setDuration(Number.isFinite(video.duration) ? video.duration : 0);
      setMuted(video.muted);
    };
    const started = () => { setPlaying(true); if (visible) show(); };
    const paused = () => { setPlaying(false); show(); };
    sync();
    for (const event of ["timeupdate", "loadedmetadata", "durationchange", "seeked", "seeking", "volumechange"]) video.addEventListener(event, sync);
    video.addEventListener("playing", started);
    video.addEventListener("play", started);
    video.addEventListener("pause", paused);
    return () => {
      for (const event of ["timeupdate", "loadedmetadata", "durationchange", "seeked", "seeking", "volumechange"]) video.removeEventListener(event, sync);
      video.removeEventListener("playing", started);
      video.removeEventListener("play", started);
      video.removeEventListener("pause", paused);
    };
  }, [videoRef, visible, show, clearTimer]);
  useEffect(() => {
    if (!opening) show();
  }, [opening, show]);
  useEffect(() => clearTimer, [clearTimer]);
  useEffect(() => {
    const sync = () => setFullscreen(Boolean(document.fullscreenElement));
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggle = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play().catch(() => { setPlaying(false); show(); });
    else video.pause();
    show();
  };
  const seek = (seconds: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(seconds)) return;
    // Update both the film and overlay in the same interaction. Do not play,
    // pause, or reload the underlying file simply because the viewer scrubs.
    try {
      if (Math.abs(video.currentTime - seconds) > 0.0001) {
        video.currentTime = seconds;
        onSeek(seconds);
      }
      setPosition(seconds);
      show();
    } catch { /* Metadata may not yet be available. */ }
  };
  const scrubEnd = () => { scrubbing.current = false; show(); };
  const canFullscreen = typeof document.documentElement.requestFullscreen === "function" && document.fullscreenEnabled !== false;
  return <>
    {/* An actual page button provides a reliable touch/keyboard target even
        on iOS browsers that consume taps on a video element. */}
    <button type="button" aria-label={visible && playing ? "Hide playback controls" : "Show playback controls"}
      onClick={() => { if (visible && !videoRef.current?.paused) { clearTimer(); setVisible(false); } else show(); }}
      className="fixed inset-0 z-[75] cursor-default bg-transparent focus-visible:outline-2 focus-visible:outline-white" />
    <button type="button" aria-label="Back to experiences" onClick={onExit}
      aria-hidden={opening && !visible} inert={opening && !visible}
      className={`fixed left-4 top-[max(16px,env(safe-area-inset-top))] z-[80] ${roundButton} ${opening && !visible ? "invisible" : ""}`}>
      <ArrowLeft className="size-5" />
    </button>
    <div aria-label="Film playback controls" role="group" aria-hidden={!visible} inert={!visible}
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-[80] flex justify-center bg-gradient-to-t from-black/80 to-transparent px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-14 text-white transition-opacity duration-300 ${visible ? "opacity-100" : "opacity-0"}`}>
      <div className="pointer-events-auto flex w-full max-w-[540px] flex-col gap-2" style={{ visibility: visible ? "visible" : "hidden" }}>
        <div className="flex items-center gap-3 text-[12px] tabular-nums">
          <span>{clock(position)}</span>
          <input aria-label="Seek through Keep" aria-valuetext={`${clock(position)} of ${clock(duration)}`} type="range" min={0} max={duration || 1} step={0.01}
            disabled={!duration} value={Math.min(position, duration || 1)}
            onPointerDown={() => { scrubbing.current = true; clearTimer(); }}
            onPointerUp={scrubEnd} onPointerCancel={scrubEnd} onBlur={scrubEnd}
            onChange={event => seek(Number(event.currentTarget.value))}
            className="h-8 min-w-0 flex-1 cursor-pointer accent-[#F7F5F2]" />
          <span>{clock(duration)}</span>
        </div>
        <div className="flex items-center justify-center gap-4">
          <button type="button" aria-label="Replay from beginning" onClick={() => { seek(0); const v = videoRef.current; if (v?.paused) void v.play().catch(() => { setPlaying(false); show(); }); }} className={roundButton}><RotateCcw className="size-5" /></button>
          <button type="button" aria-label={playing ? "Pause" : "Play"} onClick={toggle} className={roundButton}>{playing ? <Pause className="size-5" /> : <Play className="size-5" />}</button>
          <button type="button" aria-label={muted ? "Unmute" : "Mute"} onClick={() => { const v = videoRef.current; if (v) { v.muted = !v.muted; setMuted(v.muted); } show(); }} className={roundButton}>{muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}</button>
          {canFullscreen && <button type="button" aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"} onClick={() => { void toggleKeepFullscreen(); show(); }} className={roundButton}>{fullscreen ? <Minimize className="size-5" /> : <Maximize className="size-5" />}</button>}
        </div>
      </div>
    </div>
  </>;
}
