import { KeepShareWithContributors } from "@/components/keep-share-with-contributors";
import { KeepCreativeHelp } from "@/components/keep-creative-help";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, Check, ChevronRight, Download, Loader2, PenLine, Play, RotateCcw, SlidersHorizontal } from "lucide-react";
import { ownerPublicationRequest, ownerViewingPath } from "@/lib/keep-publish";
import { ViewingLink } from "@/components/keep-publish-panel";
import { loadCheckoutKeep, productionRequest, type CheckoutKeep, type ProductionPreview } from "@/lib/keep-checkout";
import { keepFinalTouchesPath } from "@/lib/keep-entry-intent";

export const Route = createFileRoute("/checkout")({
  head: () => ({ meta: [{ title: "Keep — Your Keep is ready" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: CheckoutRoute,
});

/** The same saved Keep ID survives a refresh; no upload or render is needed. */
function CheckoutRoute() {
  const [keep, setKeep] = useState<CheckoutKeep | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [promptContributors] = useState(()=>typeof window!=="undefined"&&new URLSearchParams(window.location.search).get("contributors")==="1");
  useEffect(()=>{
    if(!keep||!promptContributors)return;
    const url=new URL(window.location.href);url.searchParams.delete("contributors");
    window.history.replaceState(window.history.state,"",url);
  },[keep,promptContributors]);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    void loadCheckoutKeep(new URLSearchParams(window.location.search).get("keep") ?? "", controller.signal)
      .then(result => { if (!controller.signal.aborted) setKeep(result); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Couldn't load your Keep."); });
    return () => controller.abort();
  }, [attempt]);
  return <main className="min-h-dvh bg-background text-foreground">
    <div className="mx-auto w-full max-w-xl px-5 pb-[max(32px,env(safe-area-inset-bottom))] pt-7 sm:px-8">
      <header className="mb-8 flex items-center justify-between sm:mb-10"><span className="keep-wordmark">Keep</span><KeepCreativeHelp stage="checkout" issue={error?"Saving":undefined} onRetry={error?()=>setAttempt(a=>a+1):undefined}/></header>
      {keep ? <KeepSaveAndPurchase key={keep.id} keep={keep} promptContributors={promptContributors} /> : error ? <div role="alert" className="space-y-4 rounded-2xl border border-border p-6 text-center">
        <p>{error}</p>
        <button type="button" onClick={() => setAttempt(a => a + 1)} className="keep-premium-action flex min-h-12 w-full items-center justify-center gap-2 px-4 text-sm"><RotateCcw className="size-4" /> Try again</button>
        <a href="/app" className="block text-sm underline">Back to My Keeps</a>
      </div> : <div className="flex min-h-[40dvh] flex-col items-center justify-center gap-4" role="status"><Loader2 className="size-7 animate-spin text-[#887360]" /><p className="text-sm text-muted-foreground">Opening your Keep…</p></div>}
    </div>
  </main>;
}

export function KeepSaveAndPurchase({ keep, promptContributors=false }: { keep: CheckoutKeep; promptContributors?:boolean }) {
  const name = keep.recipient_name?.trim();
  const [production,setProduction]=useState(keep.production);
  const [consent,setConsent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const approve=async()=>{
    if(!consent||!production||busy)return;
    setBusy(true);setError("");
    try{setProduction(await productionRequest(keep.id,"approve",production));}
    catch(e){setError(e instanceof Error?e.message:"Could not approve production.");}
    finally{setBusy(false);}
  };
  return <section aria-labelledby="keep-completion-heading" className="space-y-7">
    <header className="mx-auto max-w-md text-center">
      <div role="status" className="mb-4 inline-flex items-center gap-2 text-[10px] font-medium uppercase tracking-[.21em] text-[#625c51]">
        <span className="flex size-6 items-center justify-center rounded-full border border-[#c9bfb1]"><Check className="size-3.5" aria-hidden="true" /></span>
        Saved to your account
      </div>
      <h1 id="keep-completion-heading" className="font-display text-[clamp(38px,10vw,60px)] leading-[1.02] tracking-[-.045em] [text-wrap:balance]">Your Keep is ready.</h1>
      <p className="mx-auto mt-3 max-w-[31ch] text-sm leading-relaxed text-muted-foreground">You’ve created something only you could give.</p>
    </header>

    <div className="relative isolate flex min-h-[270px] flex-col justify-end overflow-hidden rounded-[22px] bg-[#24211e] p-5 text-[#faf7f1] shadow-[0_12px_32px_-16px_rgba(28,23,18,.48)] sm:min-h-[330px] sm:p-7">
      {keep.completionCoverUrl && <img src={keep.completionCoverUrl} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover" onError={event=>{event.currentTarget.style.display="none";}} />}
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-b from-black/10 via-black/35 to-black/90" />
      <div className="mb-6">
        <p className="text-[10px] font-medium uppercase tracking-[.24em] text-[#f4ede2]/85">{name ? "A Keep for" : "Made with love"}</p>
        <p className="mt-2 break-words font-display text-[clamp(34px,9vw,54px)] leading-[1.05] tracking-[-.025em]">{name || "Someone special"}</p>
      </div>
      <a href={ownerViewingPath(keep.id)} target="_blank" rel="noreferrer"
        className="flex min-h-[56px] w-full items-center justify-between gap-3 rounded-xl bg-[#faf7f1] px-5 py-3.5 text-left text-[14px] font-medium text-[#171513] transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
        <span className="flex items-center gap-3"><Play className="size-4 fill-current" aria-hidden="true" /> Experience your Keep</span><ArrowRight className="size-4 shrink-0" aria-hidden="true" />
      </a>
    </div>

    {production?.classification==="published_customer" && <div className="space-y-4 rounded-2xl border border-border p-5">
      <p className="text-xs uppercase tracking-widest text-muted-foreground">Final review</p>
      <h2 className="font-display text-3xl">Approve your card and film</h2>
      <p className="text-sm">Watch your film above and check each engraving below. Once approved, your Keep is locked for manufacturing. Contact support if you need a change.</p>
      {production.artworks?.map(a=><div key={a.design.variant} className="space-y-2"><img className="w-full rounded-xl bg-[#26231f]" src={"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(a.artwork.svg.replace('fill="#000000"','fill="#e8e2d8"'))} alt={a.design.variant+" exact engraving preview"} /><p className="text-sm">{a.quantity} × {a.design.variant==="basic"?"Classic card":"Personalized card"}</p>{a.artwork.warnings.map(w=><p key={w} role="status" className="text-xs text-[#8c443a]">{w}</p>)}</div>)}
      {production.shipping&&<div className="rounded-xl bg-muted p-4 text-sm"><strong>Shipping to</strong><p>{production.shipping.name}</p><p>{production.shipping.address1} {production.shipping.address2}</p><p>{production.shipping.city}, {production.shipping.region} {production.shipping.postalCode}</p><p>{production.shipping.country}</p><p className="mt-2 text-xs">Contact support if anything needs correcting.</p></div>}
      <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} className="mt-1"/>I have reviewed the film, exact card text, quantities and shipping address and approve this Keep for production.</label>
      {error&&<p role="alert" className="text-sm text-[#8c443a]">{error}</p>}
      <button type="button" className="keep-premium-action w-full min-h-12 text-sm disabled:opacity-50" disabled={!consent||busy} onClick={()=>void approve()}>{busy?"Saving approval…":"Approve & send to production"}</button>
    </div>}
    {production?.approved&&<div className="rounded-2xl border border-border p-5" role="status"><h2 className="font-display text-2xl">Sent to production</h2><p className="mt-2 text-sm">Your approved artwork has been saved. We’ll email you when your physical Keep ships.</p></div>}
    {production?.classification==="internal_test"&&<p className="rounded-xl border border-border p-3 text-xs">Internal / preview Keep — not a purchased production order.</p>}
    <KeepShareWithContributors keepId={keep.id} recipient={name||""} project={keep.published_project} prompt={promptContributors} />
    <SavedKeepLinks keep={keep} />

    <nav aria-label="Manage your finished Keep" className="border-t border-border/70 pt-3">
      <p className="mb-2 text-[10px] font-medium uppercase tracking-[.2em] text-muted-foreground">Make it yours</p>
      {!production?.approved&&<><a href={keepFinalTouchesPath(keep.id)} className="flex min-h-14 items-center gap-3 border-b border-border/60 py-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2">
        <PenLine className="size-[18px] shrink-0 text-[#706456]" aria-hidden="true" />
        <span className="min-w-0 flex-1">Edit opening, closing &amp; card</span><ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </a>
      <a href={`/?edit=${encodeURIComponent(keep.id)}`} className="flex min-h-14 items-center gap-3 py-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2">
        <SlidersHorizontal className="size-[18px] shrink-0 text-[#706456]" aria-hidden="true" /><span className="min-w-0 flex-1">Back to editor</span><ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </a>
      </>}
      <a href="/app" className="mt-4 flex min-h-12 items-center justify-center rounded-xl border border-border text-sm font-medium transition-colors hover:bg-white/50 focus-visible:outline-2 focus-visible:outline-offset-2">My Keeps</a>
    </nav>
    <p className="text-center font-display text-lg italic text-muted-foreground">Some things are worth keeping.</p>
  </section>;
}


// An existing MP4 is an optional archive, never a purchase prerequisite.
function SavedKeepLinks({keep}: {keep: CheckoutKeep}) {
  const [open, setOpen] = useState(false);
  const [archive, setArchive] = useState<string>();
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!open || loaded) return;
    let cancelled = false;
    void ownerPublicationRequest(keep.id)
      .then(result => { if (!cancelled) {setArchive(result?.project?.renderedVideoUrl);setLoaded(true);} })
      .catch(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, [open, loaded, keep.recipient_token]);
  return <div className="space-y-3">
    <ViewingLink keepId={keep.id} />
    <details onToggle={e=>setOpen(e.currentTarget.open)} className="text-xs text-muted-foreground">
      <summary className="cursor-pointer py-2">Previously saved film</summary>
      {!loaded ? <p className="py-2" role="status">Checking for an archive…</p> : archive ? <a href={archive} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-2 text-sm"><Download className="size-4" aria-hidden="true" /> Download previously saved film</a> : <p className="py-2">No downloadable archive is available. Your Keep can still be viewed and shared.</p>}
    </details>
  </div>;
}
