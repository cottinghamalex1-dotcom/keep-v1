import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, GripVertical, ListOrdered, LockKeyhole } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { listRemoteInvites } from "@/lib/keep-remote";
import { usesRemoteRecording } from "@/lib/keep-recording-flow";
import type { KeepProject } from "@/lib/keep-project";
import { applyTranscriptOrder, arrangeTranscript, moveTranscriptPart, transcriptOrderLocked, transcriptParts } from "@/lib/keep-transcript-order";

type Props = {
  project: KeepProject;
  allowSolo?: boolean;
  onApply: (change: Pick<KeepProject, "messageParagraphs" | "paragraphSpeakers">) => void;
};

/** Only mounted in the authenticated creator's message editor, never in the
 * guest contribution route. The preview doesn't change a draft until applied. */
export function KeepTranscriptOrder({ project, onApply, allowSolo = false }: Props) {
  const [open, setOpen] = useState(false);
  const [order, setOrder] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [remoteLocked, setRemoteLocked] = useState(false);
  const operation = useRef(false);
  const parts = transcriptParts(project);
  const signature = JSON.stringify(parts);
  const openedSignature = useRef("");
  const locked = remoteLocked || transcriptOrderLocked(project);
  const changed = order.some((index, position) => index !== position);
  const checkAvailable = async () => {
    if (transcriptOrderLocked(project)) return false;
    if (!usesRemoteRecording(project)) return true;
    if (!project.publicationId) throw new Error("Please save your Keep before arranging the transcript.");
    const { invites } = await listRemoteInvites(project.publicationId);
    const available = !transcriptOrderLocked(project, invites);
    if (!available) setRemoteLocked(true);
    return available;
  };
  const begin = async () => {
    if (operation.current || locked) return;
    operation.current = true;
    setBusy(true);
    setError("");
    try {
      if (!await checkAvailable()) return;
      openedSignature.current = signature;
      setOrder(parts.map(part => part.index));
      setOpen(true);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "Couldn't check your transcript. Please try again.");
    } finally {
      operation.current = false;
      setBusy(false);
    }
  };
  const apply = async () => {
    if (operation.current || locked || !changed) return;
    operation.current = true;
    setBusy(true);
    setError("");
    try {
      if (openedSignature.current !== signature) throw new Error("Your transcript has changed. Close this editor and open it again.");
      if (!await checkAvailable()) {
        setOpen(false);
        return;
      }
      onApply(applyTranscriptOrder(project, order));
      setOpen(false);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "Couldn't save the new order. Please try again.");
    } finally {
      operation.current = false;
      setBusy(false);
    }
  };
  const speakerName = (id: string) => project.contributors?.find(person => person.id === id)?.name || "Contributor";
  const controlClass = "flex size-11 shrink-0 items-center justify-center rounded-xl border border-[#D8CCBF] bg-[#FFFDF9] text-[#44382B] transition-colors hover:bg-[#EEE5D9] disabled:opacity-30";
  const collaborative = project.voiceMode === "together" && (project.contributors?.length ?? 0) > 1;
  if ((!collaborative && !allowSolo) || parts.length < 2) return null;
  return <section className="mb-6 rounded-2xl border border-[#D8CCBF] bg-[#FFFDF9] p-4">
    <div className="flex items-center gap-3">
      <div className="grid size-11 shrink-0 place-items-center rounded-full border border-[#D7C9B9] bg-[#EEE5D9] text-[#594735]">
        {locked ? <LockKeyhole size={19} aria-hidden="true"/> : <ListOrdered size={21} aria-hidden="true"/>}
      </div>
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-xl leading-tight">Arrange the transcript.</h2>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">{locked ? "The order is locked to protect words already shared for review or recorded." : collaborative ? "Decide how the voices flow before approving the message. Only you, the creator, can change the order." : "Arrange the paragraphs in the order you want to read them, before recording."}</p>
      </div>
    </div>
    {!locked && <button type="button" disabled={busy} onClick={() => void begin()} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#28231F] px-3 text-sm font-medium text-[#FAF8F5] disabled:opacity-55">
      <GripVertical size={18} aria-hidden="true"/>{busy ? "Checking transcript…" : "Change paragraph order"}
    </button>}
    {error && !open && <p role="alert" className="mt-3 text-xs leading-5 text-[#9A4339]">{error}</p>}
    <Dialog open={open} onOpenChange={value => { if (!busy) { setOpen(value); setError(""); } }}>
      <DialogContent className="flex max-h-[85dvh] w-[calc(100%_-_2rem)] max-w-lg flex-col gap-4 overflow-y-auto rounded-[24px] border-[#DDD5CB] bg-[#FFFDF9] p-5 text-[#30271F] sm:p-6">
        <div className="pr-6">
          <p className="eyebrow">CREATOR ONLY · SPEAKING ORDER</p>
          <DialogTitle className="mt-2 font-display text-[30px] font-normal leading-tight">Make the story flow.</DialogTitle>
          <DialogDescription className="mt-2 text-sm leading-6">{collaborative ? "Move any paragraph up or down, or choose a starting arrangement. The words stay with their original speaker." : "Move your paragraphs up or down to shape the flow of your message."}</DialogDescription>
        </div>
        {collaborative && <div className="grid grid-cols-2 gap-2.5">
          {([
            { mode: "grouped", label: "Group by contributor", firstLine: "Group by", secondLine: "contributor", sequence: [0, 0, 1, 1] },
            { mode: "alternating", label: "Alternate contributors", firstLine: "Alternate", secondLine: "contributors", sequence: [0, 1, 0, 1] },
          ] as const).map(({ mode, label, firstLine, secondLine, sequence }) => (
            <button
              key={mode}
              type="button"
              aria-label={label}
              disabled={busy}
              onClick={() => setOrder(current => arrangeTranscript(project, current, mode))}
              className="flex min-h-[104px] min-w-0 flex-col items-center justify-center gap-2.5 rounded-2xl border border-[#51493F] bg-gradient-to-br from-[#39342F] to-[#24211E] px-2 py-3 text-center text-[12px] font-medium leading-[1.35] text-[#FFFDF9] shadow-[0_3px_9px_rgba(48,39,31,0.16)] transition-[background,box-shadow,transform] hover:from-[#494137] hover:to-[#332B24] hover:shadow-[0_5px_13px_rgba(48,39,31,0.22)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8B7157] active:scale-[0.98] disabled:opacity-50 disabled:shadow-none motion-reduce:transition-none motion-reduce:active:scale-100 sm:text-[13px]"
            >
              <span aria-hidden="true" className="flex h-9 w-11 items-center justify-center rounded-lg border border-white/15 bg-white/[0.06]">
                <svg width="22" height="24" viewBox="0 0 22 24" fill="none">
                  {sequence.map((speaker, index) => (
                    <g key={index} stroke={speaker === 0 ? "#E3CBAB" : "#B5B0AA"} strokeWidth="1.6" strokeLinecap="round">
                      <circle cx="4" cy={3 + index * 6} r="1" fill={speaker === 0 ? "#E3CBAB" : "#B5B0AA"} />
                      <path d={`M 9 ${3 + index * 6} H 19`} />
                    </g>
                  ))}
                </svg>
              </span>
              <span className="block">
                <span className="block">{firstLine}</span>
                <span className="block">{secondLine}</span>
              </span>
            </button>
          ))}
        </div>}
        <ol aria-label="Speaking order" className="space-y-2">
          {order.map((index, position) => {
            const part = parts[index];
            if (!part) return null;
            return <li key={index} className="flex items-center gap-3 rounded-xl border border-[#E6DCD0] bg-[#FAF7F2] p-3">
              <div className="grid size-7 shrink-0 place-items-center rounded-full bg-[#EDE4D8] text-xs font-medium text-[#594735]">{position + 1}</div>
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-semibold">{collaborative ? speakerName(part.speaker) : "Paragraph " + (position + 1)}</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-[#6A5849]">{part.text.trim() || "Empty paragraph"}</p>
              </div>
              <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
                <button type="button" className={controlClass} disabled={busy || position === 0} aria-label={`Move paragraph ${position + 1} up`} onClick={() => setOrder(current => moveTranscriptPart(current, position, position - 1))}><ArrowUp size={18} aria-hidden="true"/></button>
                <button type="button" className={controlClass} disabled={busy || position === order.length - 1} aria-label={`Move paragraph ${position + 1} down`} onClick={() => setOrder(current => moveTranscriptPart(current, position, position + 1))}><ArrowDown size={18} aria-hidden="true"/></button>
              </div>
            </li>;
          })}
        </ol>
        {error && <p role="alert" className="text-xs leading-5 text-[#9A4339]">{error}</p>}
        <button type="button" disabled={busy || !changed || locked} onClick={() => void apply()} className="keep-message-actions__primary w-full"><span>{busy ? "Checking order…" : "Apply paragraph order"}</span><Check size={19} aria-hidden="true"/></button>
        <p className="text-center text-xs leading-5 text-muted-foreground">Review and approve the full message after applying your order.</p>
      </DialogContent>
    </Dialog>
  </section>;
}
