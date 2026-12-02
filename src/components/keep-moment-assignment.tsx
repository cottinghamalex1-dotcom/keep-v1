import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Check, Images, UserRound, X } from "lucide-react";
import type { MediaItem } from "@/lib/keep-project";

type Contributor = { id: string; name: string };
const AUTOMATIC = "__automatic";
const CHOOSE = "__choose";

export function contributorLabel(moment: MediaItem, contributors: Contributor[]) {
  return moment.contributorId === "" ? "Shared"
    : contributors.find(person => person.id === moment.contributorId)?.name ?? "Automatic (from upload)";
}

export function MomentContributorSelect({ moment, contributors, onAssign, dark = false }: {
  moment: MediaItem; contributors: Contributor[]; onAssign: (id: string) => void; dark?: boolean;
}) {
  const value = moment.contributorId === "" || contributors.some(person => person.id === moment.contributorId)
    ? moment.contributorId! : AUTOMATIC;
  const kind = moment.kind === "video" ? "Video" : "Photo";
  return <label className="flex items-center justify-between gap-2 text-xs font-medium">
    {kind} belongs to
    <select aria-label={kind + " contributor"} value={value} onChange={event => onAssign(event.target.value)}
      className={`min-h-11 min-w-0 max-w-[62%] rounded-lg border px-3 text-sm ${dark ? "border-[#625447] bg-[#312A25] text-[#F7F2EA]" : "border-[#D8CCBF] bg-[#FFFCF8] text-[#30271F]"}`}>
      {value === AUTOMATIC && <option value={AUTOMATIC} disabled>Automatic (from upload)</option>}
      <option value="">Shared</option>
      {contributors.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
    </select>
  </label>;
}

/** All editable personal uploads, not just the scenes selected for playback. */
export function KeepMomentAssignment({ moments, contributors, onAssign, creation = false, disabled = false }: {
  moments: MediaItem[]; contributors: Contributor[];
  onAssign: (momentIds: string[], contributorId: string) => void;
  creation?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [target, setTarget] = useState(CHOOSE);
  const available = moments.filter(item => !item.isSelfie && item.source !== "text");
  const chosen = available.filter(item => selected.includes(item.id));
  if (!available.length || contributors.length < 2) return null;
  const changeOpen = (next: boolean) => {
    setOpen(next);
    setSelected([]);
    setTarget(CHOOSE);
  };
  return <Dialog.Root open={open} onOpenChange={changeOpen}>
    <Dialog.Trigger asChild><button type="button" disabled={disabled} className={creation ? "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#D8CCBF] bg-[#FFFCF8] px-3 text-xs font-semibold text-[#6A5849] disabled:opacity-45" : "keep-studio-secondary-action mt-2 w-full justify-center"}>
      <UserRound className="size-4" /> {creation ? "Assign existing photos & videos" : "Assign photos & videos"}
    </button></Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[200] bg-black/65 backdrop-blur-sm" />
      <Dialog.Content className="fixed left-1/2 top-1/2 z-[201] flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[22px] border border-[#D8CCBF] bg-[#F7F5F2] text-[#30271F] shadow-2xl">
        <header className="shrink-0 border-b border-[#E6DED3] p-5">
          <div className="flex items-center justify-between gap-3">
            <Dialog.Title className="font-display text-[28px] leading-tight">Assign moments to a voice.</Dialog.Title>
            <Dialog.Close asChild><button type="button" aria-label="Close photo assignment" className="grid size-10 shrink-0 place-items-center rounded-full border border-[#D8CCBF]"><X size={18}/></button></Dialog.Close>
          </div>
          <Dialog.Description className="mt-2 text-xs leading-5 text-[#746E67]">Select photos or videos, then choose whose voice they should appear with. You can add moments for any contributor, even if they haven't uploaded anything.</Dialog.Description>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <div className="mb-3 flex items-center justify-between gap-2 text-xs text-[#746E67]">
            <span>{chosen.length} of {available.length} selected</span>
            <button type="button" className="min-h-10 font-medium underline underline-offset-4" onClick={() => setSelected(chosen.length === available.length ? [] : available.map(item => item.id))}>{chosen.length === available.length ? "Clear selection" : "Select all"}</button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {available.map((item, index) => {
              const checked = selected.includes(item.id);
              return <label key={item.id} className={`relative cursor-pointer overflow-hidden rounded-xl border bg-[#FFFCF8] ${checked ? "border-[#81674D] ring-2 ring-[#81674D]" : "border-[#D8CCBF]"}`}>
                {item.url ? item.kind === "video"
                  ? <video src={item.url} muted playsInline preload="metadata" className="aspect-square w-full object-cover" />
                  : <img src={item.url} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                  : <div className="flex aspect-square items-center justify-center bg-[#E6DED3]"><Images className="size-6 text-[#998A79]" /></div>}
                <input type="checkbox" aria-label={`Select ${item.kind === "video" ? "video" : "photo"} ${index + 1}`} checked={checked}
                  onChange={event => setSelected(old => event.target.checked ? [...old, item.id] : old.filter(id => id !== item.id))}
                  className="absolute right-2 top-2 size-6 accent-[#81674D]" />
                <div className="p-2">
                  <p className="truncate text-xs font-medium">{contributorLabel(item, contributors)}</p>
                  <p className="mt-1 text-[10px] text-[#746E67]">{item.kind === "video" ? "Video" : "Photo"} {index + 1}{item.excludedFromAutoFilm ? " · Not in film" : ""}</p>
                </div>
              </label>;
            })}
          </div>
        </div>
        <footer className="shrink-0 space-y-3 border-t border-[#E6DED3] p-4 pb-[max(16px,env(safe-area-inset-bottom))]">
          <label className="flex items-center justify-between gap-2 text-xs font-medium">Assign selected to
            <select aria-label="Assign selected moments to" value={target} onChange={event => setTarget(event.target.value)} className="min-h-11 min-w-0 max-w-[62%] rounded-lg border border-[#D8CCBF] bg-[#FFFCF8] px-3 text-sm">
              <option value={CHOOSE} disabled>Choose a contributor</option>
              {contributors.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
              <option value="">Shared</option>
            </select>
          </label>
          <button type="button" disabled={disabled || !chosen.length || target === CHOOSE} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#211D19] px-4 text-sm font-medium text-white disabled:opacity-40"
            onClick={() => { onAssign(chosen.map(item => item.id), target); changeOpen(false); }}>
            <Check size={16} /> {creation ? "Save assignments" : "Assign & align to voices"}
          </button>
          <p className="text-center text-[11px] leading-4 text-[#746E67]">{creation ? "Keep will match these moments to the chosen voice when it builds your film. Original uploads stay unchanged." : "Aligns the film to the voices, keeping photos on screen for at least four seconds when they fit. Original uploads stay unchanged."}</p>
        </footer>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
