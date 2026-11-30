import { KeepCreativeHelp } from "@/components/keep-creative-help";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Check, Download, Loader2, PenLine, RotateCcw } from "lucide-react";
import { KeepPurchase } from "@/components/keep-purchase";
import { publicationRequest } from "@/lib/keep-publish";
import { ViewingLink } from "@/components/keep-publish-panel";
import { loadCheckoutKeep, type CheckoutKeep } from "@/lib/keep-checkout";
import { keepFinalTouchesPath } from "@/lib/keep-entry-intent";

export const Route = createFileRoute("/checkout")({
  head: () => ({ meta: [{ title: "Keep — Finish your Keep" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: CheckoutRoute,
});

/** The same saved Keep ID survives a refresh; no upload or render is needed. */
function CheckoutRoute() {
  const [keep, setKeep] = useState<CheckoutKeep | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    void loadCheckoutKeep(new URLSearchParams(window.location.search).get("keep") ?? "", controller.signal)
      .then(result => { if (!controller.signal.aborted) setKeep(result); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Couldn't load your Keep."); });
    return () => controller.abort();
  }, [attempt]);
  return <main className="min-h-dvh bg-background text-foreground">
    <div className="mx-auto w-full max-w-xl px-6 pb-12 pt-9">
      <header className="mb-8 flex items-center justify-between border-b border-border/60 pb-6"><span className="keep-wordmark">Keep</span><KeepCreativeHelp stage="checkout" issue={error?"Saving":undefined} onRetry={error?()=>setAttempt(a=>a+1):undefined}/></header>
      {keep ? <KeepSaveAndPurchase key={keep.id} keep={keep} /> : error ? <div role="alert" className="space-y-4 rounded-2xl border border-border p-6 text-center">
        <p>{error}</p>
        <button type="button" onClick={() => setAttempt(a => a + 1)} className="keep-premium-action flex min-h-12 w-full items-center justify-center gap-2 px-4 text-sm"><RotateCcw className="size-4" /> Try again</button>
        <a href="/app" className="block text-sm underline">Back to My Keeps</a>
      </div> : <div className="flex min-h-[40dvh] flex-col items-center justify-center gap-4" role="status"><Loader2 className="size-7 animate-spin text-[#887360]" /><p className="text-sm text-muted-foreground">Opening your Keep…</p></div>}
    </div>
  </main>;
}

export function KeepSaveAndPurchase({ keep }: { keep: CheckoutKeep }) {
  return <div className="space-y-6">
    <div className="flex items-center gap-2 text-xs font-medium text-[#47715B]" role="status"><Check className="size-4" /> Your finished Keep is saved.</div>
    <a href={keepFinalTouchesPath(keep.id)} className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-[#D8CCBE] bg-[#FFFCF8] px-4 py-3 text-sm text-[#594A3B]">
      <PenLine className="size-5 shrink-0" aria-hidden="true" />
      <span><strong className="block font-medium">Edit opening, closing &amp; card</strong><small className="mt-1 block text-xs text-muted-foreground">Review your final words and engraving before checkout</small></span>
    </a>
    <KeepPurchase keep={keep} />
    <SavedKeepLinks keep={keep} />
    <div className="flex justify-center gap-5 text-xs text-muted-foreground">
      <a href={`/?edit=${encodeURIComponent(keep.id)}`} className="underline">Back to editor</a>
      <a href="/app" className="underline">My Keeps</a>
    </div>
  </div>;
}


// An existing MP4 is an optional archive, never a purchase prerequisite.
function SavedKeepLinks({keep}: {keep: CheckoutKeep}) {
  const [open, setOpen] = useState(false);
  const [archive, setArchive] = useState<string>();
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!open || loaded) return;
    let cancelled = false;
    void publicationRequest({action:"resolve",token:keep.recipient_token})
      .then(result => { if (!cancelled) {setArchive(result?.project?.renderedVideoUrl);setLoaded(true);} })
      .catch(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, [open, loaded, keep.recipient_token]);
  return <details className="rounded-xl border border-border p-4" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer text-sm">Experience your Keep &amp; share its link</summary>
    <a href={`/recipient?keep=${encodeURIComponent(keep.recipient_token)}&preview=true`} target="_blank" rel="noreferrer" className="my-4 flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border text-sm font-medium">Experience your Keep</a>
    <ViewingLink token={keep.recipient_token} />
    {archive && <a href={archive} target="_blank" rel="noreferrer" className="mt-4 flex min-h-11 items-center justify-center gap-2 text-sm"><Download className="size-4" /> Download previously saved film</a>}
  </details>;
}
