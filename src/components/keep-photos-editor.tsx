import { useRef, useState } from "react";
import { needsKeepVideoTrim } from "@/lib/keep-video-upload";
import { ChevronDown, ChevronLeft, ChevronRight, Images, Play, Plus, Trash2, X } from "lucide-react";
import { KeepMomentAssignment } from "@/components/keep-moment-assignment";
import { KeepMomentFramingDialog } from "@/components/keep-framing-review";
import type { MomentFraming } from "@/lib/keep-framing";
import type { MediaItem } from "@/lib/keep-project";
import { MIN_CONTRIBUTOR_PHOTO_SECONDS } from "@/lib/keep-story-layout";

type Transition = NonNullable<MediaItem["transition"]>;
type Props = {
  advanced?: boolean;
  timing?: number | undefined;
  timingBounds?: {min:number;max:number} | undefined;
  onTiming?: (seconds: number) => void;
  moments: MediaItem[];
  selectedIndex: number;
  onClose: () => void;
  onSelect: (index: number) => void;
  onAdd: () => void;
  onReplace: () => void;
  onMove: (from: number, to: number) => void;
  onContributorMoments?: (() => void) | undefined;
  unusedCount?: number | undefined;
  stagedMoments?: readonly MediaItem[] | undefined;
  onPlaceStaged?: ((id:string)=>void) | undefined;
  onReviewStaged?: ((id:string)=>void) | undefined;
  contributors?: {id:string;name:string}[] | undefined;
  allMoments?: MediaItem[] | undefined;
  onAssignContributor?: ((momentIds: string[], id: string) => void) | undefined;
  onReviewFraming?: ((id: string, focus: MomentFraming) => void) | undefined;
  onOpenFraming?: (() => void) | undefined;
  onTransition: (transition: Transition) => void;
  onRemove: () => void;
};
export function KeepPhotosEditor({ timing, timingBounds, onTiming, moments, selectedIndex, onClose, onSelect, onAdd, onReplace,
  onMove, onContributorMoments, unusedCount, stagedMoments = [], onPlaceStaged, onReviewStaged, contributors, allMoments, onAssignContributor, onReviewFraming, onOpenFraming, onTransition, onRemove }: Props) {
  const dragging = useRef<number | null>(null);
  const [placement,setPlacement]=useState<string|null>(null);
  const selected = moments[selectedIndex];
  const canTransition = selectedIndex < moments.length - 1;
  const canMoveEarlier = selectedIndex > 0 && !selected?.isSelfie && !moments[selectedIndex - 1]?.isSelfie;
  const canMoveLater = canTransition && !selected?.isSelfie && !moments[selectedIndex + 1]?.isSelfie;
  return <section className="keep-studio-compact p-3.5 sm:p-4" aria-label="Photos">
    <div className="flex items-center justify-between gap-3">
      <div><h2 className="font-display text-[25px] leading-none">Photos</h2>
        <p className="mt-1 text-[11px] text-[#BDB3AA]">Choose a moment to refine.</p></div>
      <button type="button" onClick={onClose} aria-label="Close Photos" className="keep-studio-icon-button"><X className="size-4" /></button>
    </div>
    <div className="thin-scroll mt-2.5 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Choose a photo to edit">
      {moments.map((item,index) =>
        <button key={item.id} type="button" draggable={!item.isSelfie && typeof window !== "undefined" && window.matchMedia("(hover:hover) and (pointer:fine)").matches}
          onDragStart={() => {dragging.current=index;}} onDragEnd={() => {dragging.current=null;}}
          onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();if(dragging.current!==null && !item.isSelfie)onMove(dragging.current,index);dragging.current=null;}}
          onClick={()=>{if(dragging.current===null)onSelect(index);}} aria-label={`Select photo ${index+1} of ${moments.length}`} aria-pressed={index===selectedIndex}
          className={`relative h-[70px] w-[52px] shrink-0 overflow-hidden rounded-lg border border-[#625447] bg-[#312A25] p-0 ${index===selectedIndex?"ring-2 ring-[#D2BA99]":"opacity-80"}`}>
          {item.kind==="video"
            ? <video src={item.url} muted playsInline preload="metadata" className="h-full w-full object-cover" />
            : <img src={item.url} alt="" loading="lazy" className="h-full w-full object-cover" />}
          {item.kind==="video" && <Play className="absolute bottom-1 left-1 size-3 text-white" fill="currentColor" />}
        </button>)}
    </div>
    <div className="mt-2 flex items-center gap-2" role="group" aria-label="Transition">
      <span className="shrink-0 text-[10px] text-[#D1C0AC]">Transition</span>
      {([{key:"fade",label:"Fade"},{key:"dissolve",label:"Dissolve"},{key:"cut",label:"Cut"}] as const).map(option=>
        <button type="button" key={option.key} disabled={!canTransition || !!selected?.isSelfie} aria-pressed={(selected?.transition??"dissolve")===option.key}
          onClick={()=>onTransition(option.key)}
          className={`keep-studio-choice min-h-9 min-w-0 flex-1 px-1 text-[10px] disabled:opacity-30 ${(selected?.transition??"dissolve")===option.key?"keep-studio-choice--selected":""}`}>{option.label}</button>)}
    </div>
    <div className="mt-3">
      <h3 className="mb-2 text-[10px] font-medium uppercase tracking-[.12em] text-[#C7B8A7]">Photo tools</h3>
      <div className="keep-photo-tools" role="group" aria-label="Photo tools">
        <button type="button" onClick={onAdd} className="keep-studio-secondary-action"><Plus className="size-4"/> Add moments</button>
        <button type="button" onClick={onReplace} disabled={!selected || !!selected.isSelfie} className="keep-studio-secondary-action"><Images className="size-4"/> Replace</button>
        {onReviewFraming && <KeepMomentFramingDialog moment={selected} number={selectedIndex + 1} onOpen={onOpenFraming} onConfirm={onReviewFraming} />}
        {contributors && onAssignContributor && <KeepMomentAssignment moments={allMoments ?? moments} contributors={contributors} onAssign={onAssignContributor} />}
        {onContributorMoments && <button type="button" onClick={onContributorMoments} className="keep-studio-secondary-action"><Images className="size-4"/> Contributor photos &amp; videos</button>}
        <button type="button" disabled={moments.length<=1 || !!selected?.isSelfie} onClick={onRemove} className="keep-studio-secondary-action keep-photo-tools__remove"><Trash2 className="size-4"/> Remove moment</button>
      </div>
      {(onAssignContributor || !!unusedCount) && <div className="mt-2 space-y-1 text-[10px] leading-4 text-[#BDB3AA]">
        {onAssignContributor && <p>Automatic timing: at least {MIN_CONTRIBUTOR_PHOTO_SECONDS} seconds per photo.</p>}
        {!!unusedCount && <p>{unusedCount} extra {unusedCount === 1 ? "moment is" : "moments are"} saved outside the film. Find them in Assign photos &amp; videos.</p>}
      </div>}
    </div>
    {!!stagedMoments.length && onPlaceStaged && <section aria-label="Saved outside the film" className="mt-3 space-y-2 rounded-lg border border-[#625447] p-3">
      <h3 className="text-sm font-medium">Saved outside the film</h3>
      <p className="text-[11px] leading-4 text-[#BDB3AA]">These moments won’t change your film until you place them.</p>
      {stagedMoments.map((item,index)=>{
        const label=item.name||`New ${item.kind==="video"?"video":"photo"} ${index+1}`;
        const needsTrim=needsKeepVideoTrim(item);
        return <div key={item.id} className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs" title={label}>{label}</span>
            {needsTrim ? <button type="button" onClick={()=>onReviewStaged?.(item.id)} disabled={!item.url} className="keep-studio-secondary-action">Review trim</button> :
              <button type="button" aria-label={`Place ${label} in film`} aria-expanded={placement===item.id} disabled={!item.url}
                onClick={()=>setPlacement(placement===item.id?null:item.id)} className="keep-studio-secondary-action">Place in film</button>}
          </div>
          {placement===item.id && <div className="space-y-2 rounded-md border border-[#625447] p-2">
            <p className="text-[11px] leading-4 text-[#BDB3AA]">{selected && selected.selfieRole!=="outro" ? "Add after the selected moment." : "Add at the end, before any closing video."} The recording stays the same length, so moments already in the film will have less time on screen. Your original files, crops and clip trims won’t change.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={()=>{onPlaceStaged(item.id);setPlacement(null);}} className="keep-studio-secondary-action">Add and adjust timing</button>
              <button type="button" onClick={()=>setPlacement(null)} className="keep-studio-secondary-action">Keep saved</button>
            </div>
          </div>}
        </div>;
      })}
    </section>}
    <details className="keep-studio-more mt-2">
      <summary className="flex min-h-10 cursor-pointer items-center justify-between text-[11px] text-[#D7C2A6]">
        More photo tools <ChevronDown className="size-4" />
      </summary>
      <div className="space-y-3 pt-3">
        {timing!==undefined && timingBounds && onTiming && <div className="block text-[12px]">Time on screen <span className="float-right text-[#D7C2A6]">{timing.toFixed(1)} seconds</span>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" aria-label="Shorten photo time" disabled={timing<=timingBounds.min+.001} onClick={()=>onTiming(timing-0.5)} className="keep-studio-secondary-action justify-center disabled:opacity-40">− 0.5 sec</button>
            <button type="button" aria-label="Lengthen photo time" disabled={timing>=timingBounds.max-.001} onClick={()=>onTiming(timing+0.5)} className="keep-studio-secondary-action justify-center disabled:opacity-40">+ 0.5 sec</button>
          </div>
          <p className="mt-2 text-[11px] leading-4 text-[#BDB1A5]">Other photos adjust to keep the film in sync with your voice.</p>
        </div>}
        <p className="text-[11px] leading-5 text-[#BDB1A5]">{selected?.isSelfie ? "This recording stays in sync with your voice." : "Drag the photo in the preview above to adjust framing. Gentle motion is applied automatically."}</p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={!canMoveEarlier} onClick={()=>onMove(selectedIndex,selectedIndex-1)} className="keep-studio-secondary-action justify-center disabled:opacity-40"><ChevronLeft className="size-4"/> Earlier</button>
          <button type="button" disabled={!canMoveLater} onClick={()=>onMove(selectedIndex,selectedIndex+1)} className="keep-studio-secondary-action justify-center disabled:opacity-40">Later <ChevronRight className="size-4"/></button>
        </div>
      </div>
    </details>
  </section>;
}
