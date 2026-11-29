import { useEffect, useState } from "react";
import { Captions, Loader2, RotateCcw, Wrench, X } from "lucide-react";
import type { CaptionRecoveryStatus } from "@/lib/keep-caption-recovery";

const descriptions: Record<CaptionRecoveryStatus, string> = {
  missing: "Your captions aren't ready yet. We'll rebuild them from your saved voice.",
  timing: "Some caption timing may not match your voice. Let's align it to your recording.",
  failed: "We couldn't sync your captions. Your voice is safely saved. Troubleshooting uses a different alignment method for the difficult parts.",
  ready: "If captions appear too early or too late, you can align them to your saved voice again.",
  syncing: "We're aligning the captions to your recorded words. This may take a moment.",
};

/** Creator-only, non-blocking recovery: no need to find the Captions panel. */
export function KeepCaptionRecovery({ status, onResync, onTroubleshoot, progress, errorMessage, troubleshooting = false, showManual = false }: {
  status: CaptionRecoveryStatus;
  onResync: () => void;
  onTroubleshoot?: () => void;
  troubleshooting?: boolean;
  errorMessage?: string;
  progress?: { completed: number; total: number } | null;
  showManual?: boolean;
}) {
  const [expanded, setExpanded] = useState(status !== "ready");
  useEffect(() => { setExpanded(status !== "ready"); }, [status]);
  const syncing = status === "syncing";
  const offerTroubleshoot = !!onTroubleshoot && status !== "missing";
  const preferTroubleshoot = offerTroubleshoot && (status === "failed" || status === "timing");

  if (!expanded && status === "ready" && !showManual) return null;
  return (
    <div className="pointer-events-none fixed inset-x-3 top-[calc(max(14px,env(safe-area-inset-top))+62px)] z-[95] mx-auto flex max-w-[400px] justify-end">
      {!expanded ? (
        <button type="button" onClick={() => setExpanded(true)}
          className="pointer-events-auto flex min-h-11 items-center gap-2 rounded-full border border-[#8E7C69] bg-[#24201D] px-4 text-xs font-medium text-[#F7EEE5] shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C7AB88]">
          <Captions className="size-4" aria-hidden="true" />
          {status === "ready" ? "Captions not matching?" : syncing ? "Syncing captions…" : "Caption sync needs attention"}
        </button>
      ) : (
        <section aria-label="Caption recovery" className="pointer-events-auto w-full rounded-[20px] border border-[#A58B70] bg-[#25211D] p-4 text-[#F8F0E7] shadow-[0_12px_40px_rgba(0,0,0,.35)]">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#8A735C] bg-[#3B3128] text-[#E4CAAA]">
              {syncing ? <Loader2 aria-hidden="true" className="size-5 animate-spin" /> : <Captions aria-hidden="true" className="size-5" />}
            </span>
            <div className="min-w-0 flex-1" role={syncing || status === "ready" ? "status" : "alert"}>
              <p className="font-display text-xl leading-tight">{syncing ? troubleshooting ? "Troubleshooting captions…" : "Syncing your captions…" : status === "ready" ? "Captions not matching?" : "Let's sync your captions."}</p>
              <p className="mt-1.5 text-xs leading-5 text-[#D9CBBA]">{descriptions[status]}</p>
              {status === "failed" && errorMessage && <p className="mt-1.5 text-[11px] leading-4 text-[#E5BFAE]">{errorMessage.split(". ")[0]}.</p>}
              {syncing && progress && progress.total > 0 && <p className="mt-2 text-xs tabular-nums text-[#E4CAAA]">Section {progress.completed} of {progress.total} completed</p>}
            </div>
            <button type="button" aria-label="Minimize caption reminder" onClick={() => setExpanded(false)} className="flex size-9 shrink-0 items-center justify-center rounded-full text-[#D9CBBA] hover:bg-white/10 focus-visible:outline-2"><X className="size-4" /></button>
          </div>
          {!syncing && <>
            <p className="mt-3 text-[11px] leading-4 text-[#D9CBBA]">This replaces the caption text and timing only. Your voice, memories and other edits stay safe.</p>
            {preferTroubleshoot && <button type="button" onClick={onTroubleshoot} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#F2E5D4] px-4 text-sm font-semibold text-[#30251C] focus-visible:outline-2"><Wrench aria-hidden="true" className="size-4" /> Troubleshoot captions</button>}
            <button type="button" onClick={onResync} className={`mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 ${preferTroubleshoot ? "border-[#8E7C69] text-[#F2E5D4]" : "border-[#F2E5D4] bg-[#F2E5D4] text-[#30251C] hover:bg-[#FFF5E7]"}`}><RotateCcw aria-hidden="true" className="size-4" /> Re-sync captions</button>
            {offerTroubleshoot && !preferTroubleshoot && <button type="button" onClick={onTroubleshoot} className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#8E7C69] px-3 text-xs font-semibold text-[#F2E5D4]"><Wrench aria-hidden="true" className="size-4" /> Troubleshoot captions</button>}
          </>}
        </section>
      )}
    </div>
  );
}
