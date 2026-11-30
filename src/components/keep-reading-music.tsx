import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Music2, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { soundtrackPath } from "../../supabase/functions/keep-render/soundtrack";
import { claimSoundtrackFocus, releaseSoundtrackFocus, lockOriginalAudioRate } from "@/lib/keep-audio-rate";

type Props = { musicMood: string; expanded?: boolean; onExpandedChange?: (expanded: boolean) => void };

/** A Web Audio gain controls Read music on iPhone, where mediaElement.volume is ignored. */
export function KeepReadingMusic({ musicMood, expanded, onExpandedChange }: Props) {
  const [localExpanded, setLocalExpanded] = useState(false);
  const open = expanded ?? localExpanded;
  const panelId = useId();
  const audioRef = useRef<HTMLAudioElement>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(40);
  const [error, setError] = useState("");
  const track = soundtrackPath(musicMood);

  // Audio element volume is fixed on iOS Safari. Route it through a GainNode,
  // created only after a user gesture to comply with iPhone audio permissions.
  const ensureGain = () => {
    if (contextRef.current) return contextRef.current;
    const audio = audioRef.current;
    if (!audio) return null;
    const AudioContextClass = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return null;
    let context: AudioContext | null = null;
    try {
      context = new AudioContextClass();
      const source = context.createMediaElementSource(audio);
      const gain = context.createGain();
      gain.gain.value = volume / 100;
      source.connect(gain);
      gain.connect(context.destination);
      audio.volume = 1; // The GainNode, not the element, is the volume control.
      contextRef.current = context;
      gainRef.current = gain;
      return context;
    } catch {
      if (context) void context.close();
      return null;
    }
  };

  useEffect(() => {
    const audio = audioRef.current;
    const context = contextRef.current;
    const gain = gainRef.current;
    if (context && gain) {
      gain.gain.setTargetAtTime(volume / 100, context.currentTime, 0.015);
    } else if (audio) {
      audio.volume = volume / 100; // Desktop/legacy fallback.
    }
  }, [volume]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const unlock = lockOriginalAudioRate(audio);
    return () => { unlock(); releaseSoundtrackFocus(audio); audio.pause(); };
  }, [track]);
  useEffect(() => () => {
    gainRef.current?.disconnect();
    gainRef.current = null;
    const context = contextRef.current;
    contextRef.current = null;
    if (context) void context.close();
  }, []);

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio || !track) return;
    if (!audio.paused) { audio.pause(); return; }
    setError("");
    const context = ensureGain();
    try {
      // Both are invoked synchronously in the tap handler, before awaiting.
      claimSoundtrackFocus(audio, () => audio.pause());
      const resume = context?.resume();
      const play = audio.play();
      await Promise.all([resume, play]);
      setPlaying(true);
    } catch {
      audio.pause();
      setPlaying(false);
      setError("The music couldn't start. Tap play again, or check your device sound.");
    }
  };

  if (!track) return null;
  return <>
    <audio ref={audioRef} src={track} loop preload="none" onEnded={() => setPlaying(false)}
      onPause={e => { releaseSoundtrackFocus(e.currentTarget); setPlaying(false); }} onPlay={() => setPlaying(true)}
      onError={() => setError("This soundtrack could not load. Please try again.")} />
    <button type="button" className="keep-read__tool keep-read__music-trigger" aria-expanded={open} aria-controls={panelId}
      onClick={() => { if (onExpandedChange) onExpandedChange(!open); else setLocalExpanded(!open); }}>
      <Music2 size={15} strokeWidth={1.6} aria-hidden="true" /> Music
      {playing && <span className="keep-read__music-indicator" aria-label="Playing" />}
      <ChevronDown size={13} aria-hidden="true" />
    </button>
    <section id={panelId} hidden={!open} className="keep-read__panel keep-read__music-panel" aria-label="Optional background music">
      <button type="button" aria-label={playing ? "Pause background music" : "Play background music"} onClick={() => void toggle()} className="keep-read__music-play">
        {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
        <span>{playing ? "Pause music" : "Play music"}</span>
      </button>
      <label className="keep-read__volume">
        {volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
        <span className="sr-only">Background music volume</span>
        <input type="range" min="0" max="100" step="5" value={volume}
          aria-label="Background music volume" onChange={e => setVolume(Number(e.target.value))} />
        <span className="keep-read__volume-value">{volume}%</span>
      </label>
      {error && <p className="keep-read__music-error" role="alert">{error}</p>}
    </section>
  </>;
}
