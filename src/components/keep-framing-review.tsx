import { useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowRight, Check, ChevronLeft, Minus, Move, Plus, RotateCcw, Scissors, Play, ChevronDown, Trash2 } from "lucide-react";
import { KEEP_VIDEO_MAX_SECONDS, KEEP_VIDEO_RECOMMENDED_SECONDS, needsKeepVideoTrim } from "@/lib/keep-video-upload";
import { videoWindow } from "../../supabase/functions/keep-render/video-window";
import { Button } from "@/components/ui/button";
import { MomentContributorSelect } from "@/components/keep-moment-assignment";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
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
  contributors?: { id: string; name: string }[] | undefined;
  onAssignContributor?: ((momentId: string, contributorId: string) => void) | undefined;
  onRemove?: (id: string, nextIndex: number) => void;
  onComplete: () => void;
  completeLabel?: string;
};

function FramingSurface({ moment, number, onFocus, onTrim, inDialog = false }: {
  moment: MediaItem; number: number; onFocus: (focus: MomentFraming) => void; onTrim?: ((trim: MomentTrim) => void) | undefined; inDialog?: boolean;
}) {
  const [source, setSource] = useState({ width: 0, height: 0 });
  const [failed, setFailed] = useState(false);
  const [duration, setDuration] = useState(moment.videoDurationSec ?? 0);
  const [trimOpen, setTrimOpen] = useState(() => moment.kind === "video" && !!onTrim && needsKeepVideoTrim(moment));
  const [confirmedRange, setConfirmedRange] = useState<{ start: number; end: number } | null>(() =>
    moment.kind === "video" && moment.videoEndSec !== undefined && !needsKeepVideoTrim(moment)
      ? { start: moment.videoStartSec ?? 0, end: moment.videoEndSec }
      : null);
  const video = useRef<HTMLVideoElement>(null);
  const sourceRange = videoWindow(moment, duration);
  const maxLength = Math.min(duration, KEEP_VIDEO_MAX_SECONDS);
  const minLength = Math.min(duration, duration > KEEP_VIDEO_MAX_SECONDS ? KEEP_VIDEO_RECOMMENDED_SECONDS : .5);
  const length = Math.min(maxLength, Math.max(minLength, sourceRange.length));
  const start = Math.max(0, Math.min(duration - length, sourceRange.start));
  const range = videoWindow({ videoStartSec: start, videoEndSec: start + length }, duration);
  const trimAvailable = moment.kind === "video" && !!onTrim && !moment.isSelfie;
  // Confirm the exact selected range only once it is reflected in the draft.
  const clipSelected = confirmedRange !== null && !needsKeepVideoTrim(moment) &&
    Math.abs((moment.videoStartSec ?? 0) - confirmedRange.start) < .001 &&
    Math.abs((moment.videoEndSec ?? -1) - confirmedRange.end) < .001 &&
    Math.abs(range.start - confirmedRange.start) < .001 &&
    Math.abs(range.end - confirmedRange.end) < .001;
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
    onTrim?.({ videoStartSec: next.start, videoEndSec: next.end,
      videoDurationSec: duration, displayDurationSec: Math.max(.01, next.length) });
    video.current?.pause();
    seek(next.start);
    return next;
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
  return <div className="mx-auto" style={{ width: inDialog ? "min(100%, 320px)" : "min(100%, 320px, max(164px, calc(56.25dvh - 186px)))" }}>
    <div role="group" aria-label={`Reposition ${label} ${number}`} tabIndex={0}
      style={inDialog ? { width: "min(100%, max(128px, calc(50.625dvh - 164px)))" } : undefined}
      className="relative mx-auto aspect-[9/16] w-full cursor-grab touch-none select-none overflow-hidden rounded-[18px] bg-[#171311] shadow-[0_12px_32px_rgba(32,24,18,.18)] active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#A58A70]"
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
        ? <video ref={video} src={moment.url} muted autoPlay loop={moment.videoEndSec === undefined && duration <= KEEP_VIDEO_MAX_SECONDS} playsInline preload="auto" aria-label={`Video ${number} framing preview`}
            onLoadedMetadata={event => {
              const clip = event.currentTarget;
              setSource({ width: clip.videoWidth, height: clip.videoHeight });
              if (Number.isFinite(clip.duration) && clip.duration > 0) {
                setDuration(clip.duration);
                if (trimAvailable && clip.duration > KEEP_VIDEO_MAX_SECONDS && needsKeepVideoTrim({ ...moment, videoDurationSec: clip.duration })) setTrimOpen(true);
                if (trimAvailable && (moment.videoDurationSec !== clip.duration || (clip.duration <= KEEP_VIDEO_MAX_SECONDS && moment.videoEndSec === undefined))) {
                  onTrim?.({ videoDurationSec: clip.duration, displayDurationSec: Math.min(KEEP_VIDEO_MAX_SECONDS, clip.duration),
                    ...(clip.duration <= KEEP_VIDEO_MAX_SECONDS && moment.videoEndSec === undefined
                      ? {videoStartSec: 0, videoEndSec: clip.duration}
                      : {videoStartSec: moment.videoStartSec, videoEndSec: moment.videoEndSec}) });
                }
                if (moment.videoStartSec !== undefined) clip.currentTime = videoWindow(moment, clip.duration).start;
              }
            }}
            onTimeUpdate={event => keepInRange(event.currentTarget)}
            onEnded={() => { if (trimAvailable || moment.videoEndSec !== undefined) preview(); }}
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
        <span className="flex flex-1 items-center gap-1.5 text-[13px] font-medium">Trim video
          {clipSelected && <><Check className="size-3.5 text-[#517349]" aria-hidden="true" /><span className="sr-only"> (Clip selected)</span></>}
        </span>
        <span className="text-[11px] tabular-nums text-[#786450]">{duration > 0 ? (duration > KEEP_VIDEO_MAX_SECONDS ? `${format(range.length)} of ${format(duration)}` : format(range.length)) : "Loading…"}</span>
        <ChevronDown className={`size-4 transition-transform ${trimOpen ? "rotate-180" : ""}`} aria-hidden="true"/>
      </button>
      {trimOpen && duration > 0 && <div className="border-t border-[#E4DACF] px-3 pb-3 pt-3">
        <p className="mb-2 text-xs leading-5 text-[#44382D]">{duration > KEEP_VIDEO_MAX_SECONDS ? "Choose your favorite 3–5 seconds. A short clip keeps the feeling of your Keep flowing." : "Keep the whole clip or choose a shorter moment."}</p>
        <div className="flex justify-between text-[11px] text-[#786450] tabular-nums">
          <span>Start {format(range.start)}</span><span>End {format(range.end)}</span>
        </div>
        <label className="mt-2 block text-xs font-medium text-[#44382D]" htmlFor="clip-start">Choose where the clip starts</label>
        <input id="clip-start" type="range" aria-label="Clip start" aria-valuetext={format(range.start)}
          min={0} max={Math.max(0, duration - range.length)} step="any" value={range.start}
          disabled={duration <= range.length}
          onChange={event => {setConfirmedRange(null); const next = Number(event.currentTarget.value); saveRange([next, next + range.length]);}}
          className="h-11 w-full accent-[#9A8065]"/>
        <label className="block text-xs font-medium text-[#44382D]" htmlFor="clip-length">Clip length · {format(range.length)}</label>
        <input id="clip-length" type="range" aria-label="Clip length" aria-valuetext={format(range.length)}
          min={duration > KEEP_VIDEO_MAX_SECONDS ? minLength : Math.min(.5, duration)} max={maxLength} step="any" value={range.length}
          disabled={maxLength <= Math.min(.5, duration)}
          onChange={event => {setConfirmedRange(null); const next = Number(event.currentTarget.value); const nextStart = Math.min(range.start, duration - next); saveRange([nextStart, nextStart + next]);}}
          className="h-11 w-full accent-[#9A8065]"/>
        <div className="mt-2 flex items-center justify-between gap-2">
          <button type="button" onClick={() => preview()} className="flex min-h-11 items-center gap-1.5 text-xs font-medium text-[#44382D]"><Play className="size-3.5"/> Preview clip</button>
          <button type="button" disabled={clipSelected || unavailable} onClick={() => {
            setConfirmedRange(saveRange([range.start, range.end]));
          }} className={`flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors ${clipSelected ? "bg-[#E5EBE1] text-[#41603B]" : "bg-[#211C18] text-white disabled:opacity-50"}`}>
            {clipSelected ? <><Check className="size-4 shrink-0" aria-hidden="true" /> Clip selected</> : "Use this clip"}
          </button>
        </div>
        <p role="status" aria-live="polite" className={`mt-1 text-center text-[10px] ${clipSelected ? "font-medium text-[#41603B]" : "text-[#746E67]"}`}>
          {clipSelected ? `Your ${format(range.length)} clip is selected. Original stays unchanged.` : "Saved automatically · Original stays unchanged"}
        </p>
      </div>}
    </div>}
  </div>;
}

/** Inspect a single film moment without navigating away or starting the guided review.
 * Edits remain local until Confirm; the stable ID protects all other moments. */
export function KeepMomentFramingDialog({ moment, number, onOpen, onConfirm }: {
  moment: MediaItem | undefined; number: number; onOpen?: (() => void) | undefined;
  onConfirm: (id: string, focus: MomentFraming) => void;
}) {
  const [draft, setDraft] = useState<{ moment: MediaItem; number: number; focus?: MomentFraming } | null>(null);
  const available = !!moment?.url && !moment.isSelfie && moment.source !== "text";
  const changeOpen = (open: boolean) => {
    if (!open) { setDraft(null); return; }
    if (moment && available) {
      onOpen?.();
      setDraft({ moment, number });
    }
  };
  return <Dialog.Root open={draft !== null} onOpenChange={changeOpen}>
    <Dialog.Trigger asChild>
      <button type="button" disabled={!available} className="keep-studio-secondary-action" aria-label="Review photo & video framing"><Move className="size-4" /> Review framing</button>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[200] bg-black/65 backdrop-blur-sm" />
      {draft && <Dialog.Content className="fixed left-1/2 top-1/2 z-[201] flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-[420px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[22px] border border-[#D8CCBF] bg-[#F7F5F2] text-[#30271F] shadow-2xl">
        <header className="shrink-0 border-b border-[#E6DED3] px-5 pb-3 pt-4">
          <Dialog.Title className="font-display text-[26px] leading-tight">Review framing</Dialog.Title>
          <Dialog.Description className="mt-1 text-xs leading-5 text-[#746E67]">Drag and zoom this {draft.moment.kind === "video" ? "video" : "photo"} to keep the important details in view.</Dialog.Description>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-2 pt-3">
          <FramingSurface inDialog key={draft.moment.id} moment={{ ...draft.moment, ...draft.focus }} number={draft.number}
            onFocus={focus => setDraft(current => current ? { ...current, focus: { ...current.focus, ...focus } } : null)} />
        </div>
        <footer className="flex shrink-0 gap-2 border-t border-[#E6DED3] px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          <Dialog.Close asChild><button type="button" className="min-h-12 flex-1 rounded-xl border border-[#D8CCBF] text-sm font-medium">Cancel</button></Dialog.Close>
          <button type="button" className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#211D19] px-4 text-sm font-medium text-white"
            onClick={() => { if (draft.focus) onConfirm(draft.moment.id, draft.focus); changeOpen(false); }}><Check className="size-4" /> Confirm</button>
        </footer>
      </Dialog.Content>}
    </Dialog.Portal>
  </Dialog.Root>;
}

/** One quick, deliberate confirmation per uploaded moment. No duplicate uploads
 * or separate save actions; focus edits are written directly to the draft. */
export function KeepFramingReview({ moments, index, onIndex, onFocus, onTrim, contributors, onAssignContributor, onRemove, onComplete, completeLabel = "Finish review" }: Props) {
  const active = Math.min(Math.max(0, index), Math.max(0, moments.length - 1));
  const moment = moments[active];
  const last = active >= moments.length - 1;
  const mediaLabel = moment?.kind === "video" ? "video" : "photo";
  return <section className="mx-auto max-w-[440px] px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-4 sm:px-7" aria-label="Review photo and video framing">
    <div className="mb-4 text-center">
      <h1 className="font-display text-[clamp(27px,7vw,36px)] leading-[1.08] tracking-[-.035em] text-[#231C17]">Frame your moments.</h1>
      <p className="mx-auto mt-2 max-w-[34ch] text-[13px] leading-5 text-[#746E67]">Drag and zoom each moment to keep the people and details that matter in view. Choose your favorite 3–5 seconds of any longer video.</p>
    </div>
    {moment ? <>
      <div className="mx-auto mb-3 flex max-w-[320px] items-center justify-between gap-3">
        <p role="status" aria-live="polite" className="text-[11px] font-semibold uppercase tracking-[.12em] text-[#79654F]">{moment.kind === "video" ? "Video" : "Photo"} {active + 1} of {moments.length}</p>
        <div aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#E2D9CE]"><div className="h-full rounded-full bg-[#9A8065] transition-[width]" style={{ width: `${(active + 1) / moments.length * 100}%` }} /></div>
      </div>
      <FramingSurface key={moment.id} moment={moment} number={active + 1} onFocus={focus => onFocus(moment.id, focus)} onTrim={onTrim ? trim => onTrim(moment.id, trim) : undefined} />
      <div className="mx-auto mb-3 mt-2 flex max-w-[320px] items-center justify-between gap-3">
        <p className="text-[11px] leading-4 text-[#746E67]">Previewed at the closest zoom. Gentle motion will be added to your film.</p>
        {onRemove && <AlertDialog key={moment.id}>
          <AlertDialogTrigger asChild>
            <button type="button" className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-md px-1 text-xs font-medium text-[#8F453B] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">
              <Trash2 className="size-4" aria-hidden="true" /> Delete {mediaLabel}
            </button>
          </AlertDialogTrigger>
          <AlertDialogContent className="w-[calc(100%_-_32px)] max-w-[360px] rounded-[20px] border-[#DAD0C5] bg-[#F7F5F2] p-5 text-[#231C17]">
            <AlertDialogTitle className="font-display text-2xl font-normal">Delete this {mediaLabel}?</AlertDialogTitle>
            <AlertDialogDescription className="text-[#746E67]">This {mediaLabel} will be removed from your Keep selection. Your original file is unchanged.</AlertDialogDescription>
            <div className="mt-1 flex gap-2">
              <AlertDialogCancel className="mt-0 min-h-11 flex-1 rounded-xl">Cancel</AlertDialogCancel>
              <AlertDialogAction className="min-h-11 flex-1 rounded-xl bg-[#8F453B] text-white hover:bg-[#783B33]" onClick={() => onRemove(moment.id, Math.max(0, Math.min(active, moments.length - 2)))}>Delete {mediaLabel}</AlertDialogAction>
            </div>
          </AlertDialogContent>
        </AlertDialog>}
      </div>
      {!!contributors?.length && onAssignContributor && !moment.isSelfie && moment.source !== "text" && <div className="mx-auto mb-3 max-w-[320px] rounded-xl border border-[#D8CCBF] bg-[#FFFCF8] p-3">
        <MomentContributorSelect moment={moment} contributors={contributors} onAssign={id => onAssignContributor(moment.id, id)} />
        <p className="mt-1 text-[10px] leading-4 text-[#746E67]">Saved automatically. Use Assign photos &amp; videos in the editor to update the film.</p>
      </div>}
      {onTrim && needsKeepVideoTrim(moment) && <p role="status" className="mb-2 text-center text-xs font-medium text-[#79654F]">{moment.videoDurationSec ? "Select your favorite short clip and tap Use this clip before continuing." : "Loading the video length so you can choose your favorite clip."}</p>}
      <div className="flex items-stretch gap-2">
        <Button variant="quiet" size="touch" aria-label="Previous moment" disabled={active === 0} onClick={() => onIndex(active - 1)} className="shrink-0 px-4"><ChevronLeft className="size-5" /></Button>
        <Button variant="keep" size="touch" className="keep-premium-action flex-1 justify-between" disabled={!!onTrim && needsKeepVideoTrim(moment)} onClick={() => {
          if (!last) { onIndex(active + 1); return; }
          const pending = onTrim ? moments.findIndex(needsKeepVideoTrim) : -1;
          if (pending >= 0) onIndex(pending); else onComplete();
        }}>
          {last ? completeLabel : "Next moment"} {last ? <Check className="size-5" /> : <ArrowRight className="size-5" />}
        </Button>
      </div>
    </> : <>
      <p role="status" className="mb-5 text-center text-sm text-[#746E67]">No photos or videos left to frame. You can continue without them.</p>
      <Button variant="keep" size="touch" onClick={onComplete} className="w-full justify-between">Continue <ArrowRight /></Button>
    </>}
  </section>;
}
