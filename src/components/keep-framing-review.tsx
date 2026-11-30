import { useRef, useState } from "react";
import { ArrowRight, Check, ChevronLeft, Minus, Move, Plus, RotateCcw, Scissors, Play, ChevronDown } from "lucide-react";
import * as Range from "@radix-ui/react-slider";
import { videoWindow } from "../../supabase/functions/keep-render/video-window";
import { Button } from "@/components/ui/button";
import type { MediaItem } from "@/lib/keep-project";
import {
  focusAfterDrag, framingReviewScale, framingZoomPercent, momentFocus,
  FRAMING_ZOOM_MIN, FRAMING_ZOOM_MAX, FRAMING_ZOOM_DEFAULT, FRAMING_ZOOM_STEP,
  type MomentFocus, type MomentFraming, type MomentTrim,
} from "@/lib/keep-framing";

type Props = {
  moments: MediaItem[];
  index: number;
  onIndex: (index: number) => void;
  onFocus: (id: string, focus: MomentFraming) => void;
  onTrim?: (id: string, trim: MomentTrim) => void;
  onComplete: () => void;
  completeLabel?: string;
};

function FramingSurface({ moment, number, onFocus, onTrim }: {
  moment: MediaItem; number: number; onFocus: (focus: MomentFraming) => void; onTrim?: ((trim: MomentTrim) => void) | undefined;
}) {
  const [source, setSource] = useState({ width: 0, height: 0 });
  const [failed, setFailed] = useState(false);
  const [duration, setDuration] = useState(moment.videoDurationSec ?? 0);
  const [trimOpen, setTrimOpen] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const range = videoWindow(moment, duration);
  const trimAvailable = moment.kind === "video" && !!onTrim && !moment.isSelfie;
  const format = (seconds: number) => `${seconds.toFixed(1)}s`;
  const seek = (seconds: number) => {
    if (video.current) try { video.current.currentTime = Math.max(0, Math.min(seconds, duration - .02)); } catch { /* metadata may still be loading */ }
  };
  const preview = (start = range.start) => {
    seek(start);
    void video.current?.play()?.catch(() => undefined);
  };
  const saveRange = (values: number[]) => {
    const next = videoWindow({ videoStartSec: values[0], videoEndSec: values[1] }, duration);
    const full = next.start < .001 && next.end >= duration - .001;
    onTrim?.({ videoStartSec: full ? undefined : next.start, videoEndSec: full ? undefined : next.end,
      videoDurationSec: duration, displayDurationSec: Math.max(.01, next.length) });
    video.current?.pause();
    seek(next.start !== range.start ? next.start : Math.max(next.start, next.end - .05));
  };
  const keepInRange = (clip: HTMLVideoElement) => {
    if (duration > 0 && !clip.paused && (clip.currentTime < range.start || clip.currentTime >= range.end)) seek(range.start);
  };
  const drag = useRef<{ x: number; y: number; focus: MomentFocus; width: number; height: number } | null>(null);
  const focus = momentFocus(moment);
  const scale = framingReviewScale(moment);
  const zoom = framingZoomPercent(moment.zoom);
  const unavailable = failed || !moment.url;
  const setZoom = (percent: number) => {
    if (unavailable) return;
    const next = Math.min(FRAMING_ZOOM_MAX, Math.max(FRAMING_ZOOM_MIN, Math.round(percent)));
    onFocus({ ...focus, zoom: next / 100 });
  };
  const position = `${focus.focusX}% ${focus.focusY}%`;
  const style = { objectPosition: position, transformOrigin: position, transform: `scale(${scale})` };
  const label = moment.kind === "video" ? "video" : "photo";
  const update = (next: MomentFocus) => onFocus(momentFocus(next));
  return <div className="mx-auto" style={{ width: "min(100%, 320px, max(164px, calc(56.25dvh - 186px)))" }}>
    <div role="group" aria-label={`Reposition ${label} ${number}`} tabIndex={0}
      className="relative aspect-[9/16] w-full cursor-grab touch-none select-none overflow-hidden rounded-[18px] bg-[#171311] shadow-[0_12px_32px_rgba(32,24,18,.18)] active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#A58A70]"
      onPointerDown={event => {
        if (event.button > 0 || failed || !source.width || !source.height) return;
        const rect = event.currentTarget.getBoundingClientRect();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        drag.current = { x: event.clientX, y: event.clientY, focus, width: rect.width, height: rect.height };
      }}
      onPointerMove={event => {
        const start = drag.current;
        if (!start) return;
        update(focusAfterDrag(start.focus, { x: event.clientX - start.x, y: event.clientY - start.y },
          source, { width: start.width, height: start.height }, scale));
      }}
      onPointerUp={() => { drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}
      onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={event => {
        const moves: Record<string, [number, number]> = {
          ArrowLeft: [5, 0], ArrowRight: [-5, 0], ArrowUp: [0, 5], ArrowDown: [0, -5],
        };
        const move = moves[event.key];
        if (!move) return;
        event.preventDefault();
        update({ focusX: focus.focusX + move[0], focusY: focus.focusY + move[1] });
      }}>
      {!failed && moment.url && (moment.kind === "video"
        ? <video ref={video} src={moment.url} muted autoPlay loop={moment.videoEndSec === undefined} playsInline preload="auto" aria-label={`Video ${number} framing preview`}
            onLoadedMetadata={event => {
              const clip = event.currentTarget;
              setSource({ width: clip.videoWidth, height: clip.videoHeight });
              if (Number.isFinite(clip.duration) && clip.duration > 0) {
                setDuration(clip.duration);
                if (moment.videoStartSec !== undefined) clip.currentTime = videoWindow(moment, clip.duration).start;
              }
            }}
            onTimeUpdate={event => keepInRange(event.currentTarget)}
            onEnded={() => { if (moment.videoEndSec !== undefined) preview(); }}
            onError={() => setFailed(true)} style={style} className="pointer-events-none absolute inset-0 h-full w-full object-cover" />
        : <img src={moment.url} alt={`Photo ${number} framing preview`} draggable={false}
            onLoad={event => setSource({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
            onError={() => setFailed(true)} style={style} className="pointer-events-none absolute inset-0 h-full w-full object-cover" />)}
      {(failed || !moment.url) && <div className="absolute inset-0 grid place-content-center px-5 text-center text-xs leading-5 text-white/80">This moment couldn't preview. Your original is unchanged.</div>}
      <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-black/65 px-3 py-1.5 text-[11px] font-medium text-white backdrop-blur-sm"><Move className="size-3.5" /> Drag to reposition</div>
    </div>
    <div className="mt-3" role="group" aria-label="Zoom controls">
      <div className="flex items-center justify-between px-1">
        <label htmlFor="framing-zoom" className="text-[10px] font-semibold uppercase tracking-[.12em] text-[#79654F]">Zoom <span className="ml-1 tabular-nums tracking-normal">{zoom}%</span></label>
        <button type="button" onClick={() => onFocus({ focusX: 50, focusY: 50, zoom: FRAMING_ZOOM_DEFAULT / 100 })} disabled={unavailable}
          className="flex min-h-8 items-center gap-1.5 text-[12px] text-[#786450] underline-offset-4 hover:underline disabled:opacity-40"><RotateCcw className="size-3.5" /> Reset framing</button>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" aria-label="Zoom out" onClick={() => setZoom(zoom - FRAMING_ZOOM_STEP)} disabled={unavailable || zoom <= FRAMING_ZOOM_MIN}
          className="grid size-11 shrink-0 place-items-center rounded-full border border-[#DAD0C5] bg-white/60 text-[#44382D] transition-colors hover:bg-white active:bg-[#E2D9CE] disabled:opacity-35"><Minus className="size-4" aria-hidden="true" /></button>
        <input id="framing-zoom" type="range" aria-label="Zoom" aria-valuetext={`${zoom}%`} min={FRAMING_ZOOM_MIN} max={FRAMING_ZOOM_MAX} step={1} value={zoom}
          onChange={event => setZoom(Number(event.currentTarget.value))} disabled={unavailable}
          className="h-11 min-w-0 flex-1 cursor-pointer accent-[#9A8065] disabled:cursor-default disabled:opacity-40" />
        <button type="button" aria-label="Zoom in" onClick={() => setZoom(zoom + FRAMING_ZOOM_STEP)} disabled={unavailable || zoom >= FRAMING_ZOOM_MAX}
          className="grid size-11 shrink-0 place-items-center rounded-full border border-[#DAD0C5] bg-white/60 text-[#44382D] transition-colors hover:bg-white active:bg-[#E2D9CE] disabled:opacity-35"><Plus className="size-4" aria-hidden="true" /></button>
      </div>
    </div>
    {trimAvailable && <div className="mt-2 rounded-xl border border-[#DAD0C5] bg-white/50">
      <button type="button" aria-expanded={trimOpen} disabled={unavailable || duration <= 0}
        onClick={() => { setTrimOpen(open => !open); if (trimOpen) preview(); }}
        className="flex min-h-12 w-full items-center gap-2.5 px-3 text-left text-[#44382D] disabled:opacity-50">
        <Scissors className="size-4 shrink-0" aria-hidden="true" />
        <span className="flex-1 text-[13px] font-medium">Trim video</span>
        <span className="text-[11px] tabular-nums text-[#786450]">{duration > 0 ? (moment.videoEndSec !== undefined ? `${format(range.length)} of ${format(duration)}` : format(range.length)) : "Loading…"}</span>
        <ChevronDown className={`size-4 transition-transform ${trimOpen ? "rotate-180" : ""}`} aria-hidden="true"/>
      </button>
      {trimOpen && duration > 0 && <div className="border-t border-[#E4DACF] px-3 pb-3 pt-3">
        <div className="flex justify-between text-[11px] text-[#786450] tabular-nums">
          <span>Start {format(range.start)}</span><span>End {format(range.end)}</span>
        </div>
        <Range.Root aria-label="Video trim range" value={[range.start, range.end]} onValueChange={saveRange}
          min={0} max={duration} step={duration < .5 ? .01 : .1} minStepsBetweenThumbs={duration < .5 ? 1 : 5}
          className="relative flex h-12 w-full touch-none select-none items-center">
          <Range.Track className="relative h-5 w-full grow rounded-md bg-[#DDD4C9]">
            <Range.Range className="absolute h-full rounded-md bg-[#A58A70]" />
          </Range.Track>
          <Range.Thumb aria-label="Trim start" aria-valuetext={format(range.start)} className="grid h-9 w-5 place-items-center rounded-md border border-[#90765D] bg-white shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A58A70]"><span className="h-4 w-1 rounded-full bg-[#A58A70]"/></Range.Thumb>
          <Range.Thumb aria-label="Trim end" aria-valuetext={format(range.end)} className="grid h-9 w-5 place-items-center rounded-md border border-[#90765D] bg-white shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A58A70]"><span className="h-4 w-1 rounded-full bg-[#A58A70]"/></Range.Thumb>
        </Range.Root>
        <p className="text-center text-xs text-[#746E67]">Drag the ends to keep just the best part.</p>
        <div className="mt-2 flex items-center justify-between gap-2">
          <button type="button" onClick={() => preview()} className="flex min-h-11 items-center gap-1.5 text-xs font-medium text-[#44382D]"><Play className="size-3.5"/> Preview clip</button>
          <button type="button" onClick={() => { saveRange([0, duration]); preview(0); }} className="min-h-11 text-xs text-[#786450] underline-offset-4 hover:underline">Restore full video</button>
        </div>
        <p className="text-center text-[10px] text-[#746E67]">Saved automatically · Original stays unchanged</p>
      </div>}
    </div>}
  </div>;
}

/** One quick, deliberate confirmation per uploaded moment. No duplicate uploads
 * or separate save actions; focus edits are written directly to the draft. */
export function KeepFramingReview({ moments, index, onIndex, onFocus, onTrim, onComplete, completeLabel = "Finish review" }: Props) {
  const active = Math.min(Math.max(0, index), Math.max(0, moments.length - 1));
  const moment = moments[active];
  const last = active >= moments.length - 1;
  return <section className="mx-auto max-w-[440px] px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-4 sm:px-7" aria-label="Review photo and video framing">
    <div className="mb-4 text-center">
      <h1 className="font-display text-[clamp(27px,7vw,36px)] leading-[1.08] tracking-[-.035em] text-[#231C17]">Frame your moments.</h1>
      <p className="mx-auto mt-2 max-w-[34ch] text-[13px] leading-5 text-[#746E67]">Drag and zoom each photo or video to keep the people and details that matter in view.</p>
    </div>
    {moment ? <>
      <div className="mx-auto mb-3 flex max-w-[320px] items-center justify-between gap-3">
        <p role="status" aria-live="polite" className="text-[11px] font-semibold uppercase tracking-[.12em] text-[#79654F]">{moment.kind === "video" ? "Video" : "Photo"} {active + 1} of {moments.length}</p>
        <div aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#E2D9CE]"><div className="h-full rounded-full bg-[#9A8065] transition-[width]" style={{ width: `${(active + 1) / moments.length * 100}%` }} /></div>
      </div>
      <FramingSurface key={moment.id} moment={moment} number={active + 1} onFocus={focus => onFocus(moment.id, focus)} onTrim={onTrim ? trim => onTrim(moment.id, trim) : undefined} />
      <p className="mb-3 mt-2 text-center text-[11px] leading-4 text-[#746E67]">Previewed at the closest zoom. Gentle motion will be added to your film.</p>
      <div className="flex items-stretch gap-2">
        <Button variant="quiet" size="touch" aria-label="Previous moment" disabled={active === 0} onClick={() => onIndex(active - 1)} className="shrink-0 px-4"><ChevronLeft className="size-5" /></Button>
        <Button variant="keep" size="touch" className="keep-premium-action flex-1 justify-between" onClick={() => last ? onComplete() : onIndex(active + 1)}>
          {last ? completeLabel : "Next moment"} {last ? <Check className="size-5" /> : <ArrowRight className="size-5" />}
        </Button>
      </div>
    </> : <Button variant="keep" size="touch" onClick={onComplete} className="w-full justify-between">Continue <ArrowRight /></Button>}
  </section>;
}
