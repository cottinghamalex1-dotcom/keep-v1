import { useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowRight, Check, ChevronLeft, Minus, Move, Plus, RotateCcw, Scissors, Play, Pause, ChevronDown, Trash2 } from "lucide-react";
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

function FramingSurface({ moment, number, onFocus, onTrim, onTrimPendingChange, inDialog = false }: {
  moment: MediaItem; number: number; onFocus: (focus: MomentFraming) => void; onTrim?: ((trim: MomentTrim) => void) | undefined; onTrimPendingChange?: (pending: boolean) => void; inDialog?: boolean;
}) {
  const [source, setSource] = useState({ width: 0, height: 0 });
  const [failed, setFailed] = useState(false);
  const [duration, setDuration] = useState(moment.videoDurationSec ?? 0);
  const [trimOpen, setTrimOpen] = useState(() => moment.kind === "video" && !!onTrim && needsKeepVideoTrim(moment));
  const [draftRange, setDraftRange] = useState<{ videoStartSec: number; videoEndSec: number } | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const sourceRange = videoWindow(draftRange ?? moment, duration);
  const maxLength = Math.min(duration, KEEP_VIDEO_MAX_SECONDS);
  const minLength = Math.min(duration, duration > KEEP_VIDEO_MAX_SECONDS ? KEEP_VIDEO_RECOMMENDED_SECONDS : .5);
  const length = Math.min(maxLength, Math.max(minLength, sourceRange.length));
  const start = Math.max(0, Math.min(duration - length, sourceRange.start));
  const range = videoWindow({ videoStartSec: start, videoEndSec: start + length }, duration);
  const trimAvailable = moment.kind === "video" && !!onTrim && !moment.isSelfie;
  const clipSelected = !draftRange && moment.videoEndSec !== undefined && !needsKeepVideoTrim(moment);
  const format = (seconds: number) => `${seconds.toFixed(1)}s`;
  const seek = (seconds: number) => {
    if (video.current) try { video.current.currentTime = Math.max(0, Math.min(seconds, duration - .02)); } catch { /* metadata may still be loading */ }
  };
  const preview = () => {
    if (!video.current) return;
    if (previewing) {
      video.current.pause();
      setPreviewing(false);
      return;
    }
    video.current.parentElement?.scrollIntoView?.({ block: "nearest", behavior: "auto" });
    seek(range.start);
    setPreviewing(true);
    void video.current.play()?.catch(() => setPreviewing(false));
  };
  const stopPreview = (at: number) => {
    video.current?.pause();
    setPreviewing(false);
    seek(at);
  };
  const adjustRange = (start: number, end: number) => {
    const next = videoWindow({ videoStartSec: start, videoEndSec: end }, duration);
    setDraftRange({ videoStartSec: next.start, videoEndSec: next.end });
    onTrimPendingChange?.(true);
    stopPreview(next.start);
  };
  const confirmRange = () => {
    onTrim?.({ videoStartSec: range.start, videoEndSec: range.end,
      videoDurationSec: duration, displayDurationSec: Math.max(.01, range.length) });
    setDraftRange(null);
    onTrimPendingChange?.(false);
    stopPreview(range.start);
  };
  const keepInRange = (clip: HTMLVideoElement) => {
    if (duration > 0 && !clip.paused && (clip.currentTime < range.start || clip.currentTime >= range.end)) {
      if (previewing) stopPreview(range.start);
      else seek(range.start);
    }
  };
  const drag = useRef<{ pointerId: number; x: number; y: number; focus: MomentFocus; width: number; height: number } | null>(null);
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
  // Keep the control column independent of viewport height. On mobile,
  // browser chrome moves during scroll, so dvh would resize the active frame.
  return <div className="mx-auto w-full max-w-[320px]" data-testid="framing-controls">
    <div role="group" aria-label={`Reposition ${label} ${number}`} tabIndex={0}
      style={inDialog ? { width: "min(100%, max(128px, calc(50.625svh - 164px)))" } : undefined}
      className="relative mx-auto aspect-[9/16] w-full max-w-[272px] cursor-grab touch-none select-none overflow-hidden rounded-[18px] bg-[#171311] shadow-[0_12px_32px_rgba(32,24,18,.18)] active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#A58A70]"
      onPointerDown={event => {
        if (event.button > 0 || event.isPrimary === false || drag.current || failed || !source.width || !source.height) return;
        const rect = event.currentTarget.getBoundingClientRect();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, focus, width: rect.width, height: rect.height };
      }}
      onPointerMove={event => {
        const start = drag.current;
        if (!start || start.pointerId !== event.pointerId) return;
        update(focusAfterDrag(start.focus, { x: event.clientX - start.x, y: event.clientY - start.y },
          source, { width: start.width, height: start.height }, scale));
      }}
      onPointerUp={event => { if (drag.current?.pointerId === event.pointerId) drag.current = null; }}
      onPointerCancel={event => { if (drag.current?.pointerId === event.pointerId) drag.current = null; }}
      onLostPointerCapture={event => { if (drag.current?.pointerId === event.pointerId) drag.current = null; }}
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
            onEnded={() => {
              if (previewing) stopPreview(range.start);
              else if (trimAvailable || moment.videoEndSec !== undefined) {
                seek(range.start);
                void video.current?.play()?.catch(() => undefined);
              }
            }}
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
          className="h-11 min-w-0 flex-1 cursor-pointer touch-pan-y accent-[#9A8065] disabled:cursor-default disabled:opacity-40" />
        <button type="button" aria-label="Zoom in" onClick={() => setZoom(zoom + FRAMING_ZOOM_STEP)} disabled={unavailable || zoom >= FRAMING_ZOOM_MAX}
          className="grid size-11 shrink-0 place-items-center rounded-full border border-[#DAD0C5] bg-white/60 text-[#44382D] transition-colors hover:bg-white active:bg-[#E2D9CE] disabled:opacity-35"><Plus className="size-4" aria-hidden="true" /></button>
      </div>
    </div>
    {trimAvailable && <div className="mt-4 overflow-hidden rounded-2xl border border-[#DAD0C5] bg-[#FFFCF8] shadow-[0_4px_18px_rgba(45,35,25,.05)]">
      <button type="button" aria-expanded={trimOpen} disabled={unavailable || duration <= 0}
        onClick={() => setTrimOpen(open => !open)}
        className="flex min-h-14 w-full items-center gap-2.5 px-4 py-3 text-left text-[#332920] disabled:opacity-50">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#EEE7DD]"><Scissors className="size-4" aria-hidden="true" /></span>
        <span className="min-w-0 flex-1 text-sm font-semibold">Trim video
          {clipSelected && <span className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-[#41603B]"><Check className="size-3.5" aria-hidden="true" /> Clip selected</span>}
        </span>
        <span className="shrink-0 rounded-full bg-[#F0EAE3] px-2.5 py-1 text-xs font-medium tabular-nums text-[#67533E]">{duration > 0 ? format(range.length) : "Loading…"}</span>
        <ChevronDown className={`size-4 shrink-0 text-[#786450] transition-transform ${trimOpen ? "rotate-180" : ""}`} aria-hidden="true"/>
      </button>
      {trimOpen && duration > 0 && <div className="border-t border-[#E4DACF] px-4 pb-4 pt-4">
        <p className="mb-4 text-[13px] leading-5 text-[#50453B]">{duration > KEEP_VIDEO_MAX_SECONDS ? "Choose your favorite 3–5 seconds of this video." : "Keep the whole video or choose a shorter moment."}</p>
        <div className="rounded-xl bg-[#F3EEE8] p-3">
          <div className="mb-2 flex items-center justify-between gap-2 text-xs font-medium text-[#50453B]">
            <span>Selected clip</span><span className="rounded-full bg-white px-2 py-1 font-semibold tabular-nums text-[#332920]">{format(range.length)}</span>
          </div>
          <div role="img" aria-label={`Selected portion of video: ${format(range.start)} to ${format(range.end)} of ${format(duration)}`} className="relative h-7 overflow-hidden rounded-md bg-[#D9D0C5]">
            <div aria-hidden="true" className="absolute inset-y-0 rounded-md border-2 border-[#725C44] bg-[#A78C70]" style={{ left: `${range.start / duration * 100}%`, width: `${range.length / duration * 100}%`, minWidth: "3px" }} />
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-[#786450]"><span>0.0s</span><span>{format(duration)}</span></div>
          <div className="mt-2 flex justify-between gap-2 border-t border-[#DED4C8] pt-2 text-xs tabular-nums text-[#514437]">
            <span>Start <strong>{format(range.start)}</strong></span><span>End <strong>{format(range.end)}</strong></span>
          </div>
        </div>
        <label className="mt-4 block text-xs font-semibold text-[#44382D]" htmlFor="clip-start">Move clip to the right moment</label>
        <input id="clip-start" type="range" aria-label="Clip start" aria-valuetext={format(range.start)}
          min={0} max={Math.max(0, duration - range.length)} step="any" value={range.start}
          disabled={unavailable || duration <= range.length}
          onChange={event => {const next = Number(event.currentTarget.value); adjustRange(next, next + range.length);}}
          className="h-11 w-full cursor-pointer touch-pan-y accent-[#80674F] disabled:opacity-40"/>
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-semibold text-[#44382D]" htmlFor="clip-length">Clip length</label>
          <span className="text-xs font-semibold tabular-nums text-[#67533E]">{format(range.length)}</span>
        </div>
        <input id="clip-length" type="range" aria-label="Clip length" aria-valuetext={format(range.length)}
          min={minLength} max={maxLength} step="any" value={range.length}
          disabled={unavailable || maxLength <= minLength}
          onChange={event => {const next = Number(event.currentTarget.value); const nextStart = Math.min(range.start, duration - next); adjustRange(nextStart, nextStart + next);}}
          className="h-11 w-full cursor-pointer touch-pan-y accent-[#80674F] disabled:opacity-40"/>
        <div className="mt-2 grid gap-2">
          <button type="button" disabled={unavailable} onClick={preview} className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#DAD0C5] bg-white px-3 text-sm font-medium text-[#44382D] hover:bg-[#F3EEE8] disabled:opacity-40">{previewing ? <><Pause className="size-4" aria-hidden="true"/> Pause preview</> : <><Play className="size-4" aria-hidden="true"/> Preview clip</>}</button>
          <button type="button" disabled={clipSelected || unavailable} onClick={confirmRange}
            className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors ${clipSelected ? "bg-[#E5EBE1] text-[#41603B]" : "bg-[#211C18] text-white hover:bg-[#3B3027] disabled:opacity-50"}`}>
            <Check className="size-4 shrink-0" aria-hidden="true" /> {clipSelected ? "Clip selected" : "Use this clip"}
          </button>
        </div>
        <p role="status" aria-live="polite" className={`mt-2 text-center text-[11px] leading-4 ${clipSelected ? "font-medium text-[#41603B]" : "text-[#746E67]"}`}>
          {clipSelected ? `Your ${format(range.length)} clip is selected. Original stays unchanged.` : "Tap Use this clip to save. Your original stays unchanged."}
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
      {draft && <Dialog.Content className="fixed left-1/2 top-1/2 z-[201] flex max-h-[90svh] w-[calc(100%-2rem)] max-w-[420px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[22px] border border-[#D8CCBF] bg-[#F7F5F2] text-[#30271F] shadow-2xl">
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
  const [pendingTrimId, setPendingTrimId] = useState<string | null>(null);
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
      <FramingSurface key={moment.id} moment={moment} number={active + 1} onFocus={focus => onFocus(moment.id, focus)} onTrim={onTrim ? trim => onTrim(moment.id, trim) : undefined} onTrimPendingChange={pending => setPendingTrimId(pending ? moment.id : null)} />
      <div className="mx-auto mb-3 mt-2 flex max-w-[320px] items-center justify-between gap-3">
        <p className="text-[11px] leading-4 text-[#746E67]">{moment.kind === "video" ? "Your original video stays unchanged." : "Previewed at the closest zoom. Gentle motion will be added to your film."}</p>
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
              <AlertDialogAction className="min-h-11 flex-1 rounded-xl bg-[#8F453B] text-white hover:bg-[#783B33]" onClick={() => { setPendingTrimId(null); onRemove(moment.id, Math.max(0, Math.min(active, moments.length - 2))); }}>Delete {mediaLabel}</AlertDialogAction>
            </div>
          </AlertDialogContent>
        </AlertDialog>}
      </div>
      {!!contributors?.length && onAssignContributor && !moment.isSelfie && moment.source !== "text" && <div className="mx-auto mb-3 max-w-[320px] rounded-xl border border-[#D8CCBF] bg-[#FFFCF8] p-3">
        <MomentContributorSelect moment={moment} contributors={contributors} onAssign={id => onAssignContributor(moment.id, id)} />
        <p className="mt-1 text-[10px] leading-4 text-[#746E67]">Saved automatically. Use Assign photos &amp; videos in the editor to update the film.</p>
      </div>}
      {onTrim && (needsKeepVideoTrim(moment) || pendingTrimId === moment.id) && <p role="status" className="mb-2 text-center text-xs font-medium text-[#79654F]">{moment.videoDurationSec ? "Select your favorite short clip and tap Use this clip before continuing." : "Loading the video length so you can choose your favorite clip."}</p>}
      <div className="flex items-stretch gap-2">
        <Button variant="quiet" size="touch" aria-label="Previous moment" disabled={active === 0} onClick={() => { setPendingTrimId(null); onIndex(active - 1); }} className="shrink-0 px-4"><ChevronLeft className="size-5" /></Button>
        <Button variant="keep" size="touch" className="keep-premium-action flex-1 justify-between" disabled={!!onTrim && (needsKeepVideoTrim(moment) || pendingTrimId === moment.id)} onClick={() => {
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
