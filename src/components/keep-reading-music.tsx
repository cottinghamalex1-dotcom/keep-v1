import { useId, useState } from "react";
import { ChevronDown, LoaderCircle, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { soundtrackPath } from "../../supabase/functions/keep-render/soundtrack";
import { useKeepBackgroundMusic } from "@/lib/use-keep-background-music";

type Props = { musicMood: string; expanded?: boolean; onExpandedChange?: (expanded: boolean) => void };

/** Read music uses the same verified PCM playback engine as Watch. */
export function KeepReadingMusic({ musicMood, expanded, onExpandedChange }: Props) {
  const [localExpanded, setLocalExpanded] = useState(false);
  const open = expanded ?? localExpanded;
  const panelId = useId();
  const [volume, setVolume] = useState(40);
  const { playing, loading, error, toggle, native, switchPlayback, standardAvailable, deviceVolume } = useKeepBackgroundMusic(musicMood, volume / 100);
  const track = soundtrackPath(musicMood);

  if (!track) return null;
  return <>
    <button type="button" className="keep-read__tool keep-read__music-trigger" aria-expanded={open} aria-controls={panelId}
      aria-description={playing ? "Background music is playing" : undefined}
      onClick={() => { if (onExpandedChange) onExpandedChange(!open); else setLocalExpanded(!open); }}>
      Music
      <ChevronDown size={13} aria-hidden="true" />
    </button>
    <section id={panelId} hidden={!open} className="keep-read__panel keep-read__music-panel" aria-label="Optional background music">
      <button type="button" aria-label={loading ? "Cancel music loading" : playing ? "Pause background music" : "Play background music"} onClick={() => void toggle()} className="keep-read__music-play">
        {loading ? <LoaderCircle size={16} className="motion-safe:animate-spin" /> : playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
        <span>{loading ? "Loading music…" : playing ? "Pause music" : "Play music"}</span>
      </button>
      {deviceVolume ? <p className="keep-read__volume">Adjust with your device’s volume buttons.</p> : <label className="keep-read__volume">
        {volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
        <span className="sr-only">Background music volume</span>
        <input type="range" min="0" max="100" step="5" value={volume}
          aria-label="Background music volume" onChange={e => setVolume(Number(e.target.value))} />
        <span className="keep-read__volume-value">{volume}%</span>
      </label>}
      {(!native || standardAvailable) && (playing || loading || error || native) && <button type="button" onClick={() => void switchPlayback()} className="keep-read__reset text-left">
        {native ? "Return to standard playback" : "No sound? Try device playback"}
      </button>}
      {error && <p className="keep-read__music-error" role="alert">The music couldn’t start. Tap play again to retry.</p>}
    </section>
  </>;
}
