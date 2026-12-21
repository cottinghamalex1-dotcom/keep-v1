import { KeepNfcAdminEntry } from "@/components/keep-nfc-admin-entry";
import { KeepShareWithContributors } from "@/components/keep-share-with-contributors";
import { KeepCreativeHelp } from "@/components/keep-creative-help";
import { KeepProductionFilmPreview } from "@/components/keep-production-film-preview";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronRight, Download, Loader2, PackageCheck, PenLine, Play, RotateCcw, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { ownerPublicationRequest, ownerViewingPath } from "@/lib/keep-publish";
import { ViewingLink } from "@/components/keep-publish-panel";
import { KeepExactArtifactPreview } from "@/components/keep-exact-artifact-preview";
import { exactFilmRange, sandboxExactReviewEnabled, sandboxExpertFilmProof } from "@/lib/keep-exact-artifact-qa";
import { KeepExpertReviewDialog } from "@/components/keep-expert-review-offer";
import { CheckoutLoadError, loadCheckoutKeep, productionRequest, productionCardCheckout, sandboxExpertReviewCheckout, type CheckoutKeep, type ProductionPreview } from "@/lib/keep-checkout";
import { KeepProductionChanges, premiumReviewAction, reviewOutlineAction } from "@/components/keep-production-changes";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { keepFinalTouchesPath } from "@/lib/keep-entry-intent";

export const Route = createFileRoute("/checkout")({
  head: () => ({ meta: [{ title: "Keep — Your Keep is ready" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: CheckoutRoute,
});

/** The same saved Keep ID survives a refresh; no upload or render is needed. */
function CheckoutRoute() {
  const [keep, setKeep] = useState<CheckoutKeep | null>(null);
  const [error, setError] = useState<CheckoutLoadError["kind"] | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [keepId] = useState(()=>typeof window!=="undefined"?new URLSearchParams(window.location.search).get("keep")??"":"");
  const retry = () => setAttempt(a => a + 1);
  const [promptReview] = useState(()=>typeof window!=="undefined"&&new URLSearchParams(window.location.search).get("production")==="1");
  const [promptContributors] = useState(()=>typeof window!=="undefined"&&new URLSearchParams(window.location.search).get("contributors")==="1");
  useEffect(()=>{
    if(!keep||!promptContributors)return;
    const url=new URL(window.location.href);url.searchParams.delete("contributors");
    window.history.replaceState(window.history.state,"",url);
  },[keep,promptContributors]);
  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    void loadCheckoutKeep(keepId, controller.signal)
      .then(result => { if (!controller.signal.aborted) setKeep(result); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof CheckoutLoadError ? cause.kind : "connection"); });
    return () => controller.abort();
  }, [attempt, keepId]);
  return <main className="min-h-dvh bg-[#f7f4ef] text-[#231f1b]">
    <div className="mx-auto w-full max-w-xl px-5 pb-[max(40px,env(safe-area-inset-bottom))] pt-6 sm:px-8">
      <header className="mb-9 flex items-center justify-between sm:mb-12"><span className="keep-wordmark">Keep</span><KeepCreativeHelp stage="checkout" keepId={keepId || undefined} issue={error?"Saving":undefined} onRetry={error?retry:undefined}/></header>
      {keep ? <KeepSaveAndPurchase key={keep.id} keep={keep} promptContributors={promptContributors} promptReview={promptReview} /> : error ? <KeepCompletionRecovery kind={error} keepId={keepId} retry={retry}/> : <div className="flex min-h-[55dvh] flex-col items-center justify-center gap-5 text-center" role="status">
        <div className="grid size-20 place-items-center rounded-full border border-[#d9cfc1] bg-[#fffdf9]"><Loader2 className="size-7 animate-spin text-[#887360]" aria-hidden="true" /></div>
        <p className="text-[10px] font-medium uppercase tracking-[.27em] text-[#817263]">The final details</p>
        <h1 className="font-display text-4xl tracking-tight">Opening your Keep.</h1>
        <p className="max-w-[28ch] text-sm leading-relaxed text-[#686057]">We’re checking your saved film and getting everything ready for you.</p>
      </div>}
    </div>
  </main>;
}

const completionCopy = {
  "connection": {title:"Let’s try that again.", detail:"We couldn’t reconnect to your Keep account. This doesn’t mean your film was lost. Try opening it again, or return to your Keeps."},
  "not-saved": {title:"Let’s find your Keep.", detail:"We couldn’t find a completed Keep in this account. Return to My Keeps to find your draft or saved film."},
  "sign-in": {title:"Welcome back.", detail:"For your privacy, sign in to your Keep account again to open this film."},
  "media": {title:"Your Keep is saved.", detail:"We found your saved film, but couldn’t verify all its media just now. You can try again without re-uploading or return to your editor."},
} as const;

export function KeepCompletionRecovery({kind,keepId,retry}:{kind:CheckoutLoadError["kind"];keepId:string;retry:()=>void}) {
  const copy = completionCopy[kind];
  return <section className="overflow-hidden rounded-[28px] border border-[#ded5c9] bg-[#fffdf9] shadow-[0_18px_55px_-36px_#625547]">
    <div className="relative flex min-h-[200px] flex-col items-center justify-center overflow-hidden bg-[#201d1a] px-6 py-8 text-[#f6efe5]">
      <div aria-hidden="true" className="pointer-events-none absolute size-60 rounded-full border border-[#f4e5cf]/10" />
      <div aria-hidden="true" className="pointer-events-none absolute size-44 rounded-full border border-[#f4e5cf]/15" />
      <div className="relative grid size-[70px] place-items-center rounded-full border border-[#d8c3a6]/50 bg-[#302a24]">{kind==="media"?<ShieldCheck className="size-7" aria-hidden="true"/>:<RotateCcw className="size-7" aria-hidden="true"/>}</div>
      <p className="relative mt-5 text-[10px] uppercase tracking-[.25em] text-[#d8c3a6]">{kind==="media"?"Saved to your account":"Here to help"}</p>
    </div>
    <div className="space-y-6 px-6 py-8 text-center sm:px-9">
      <div role="alert"><h1 className="font-display text-[clamp(34px,9vw,48px)] leading-[1.05] tracking-[-.035em]">{copy.title}</h1><p className="mx-auto mt-4 max-w-[34ch] text-sm leading-6 text-[#6d6256]">{copy.detail}</p></div>
      <div className="space-y-3">
        {kind==="sign-in"?<a href="/app" className="flex min-h-14 items-center justify-center gap-2 rounded-xl bg-[#211e1b] px-4 text-sm font-medium text-[#faf6ef]">Sign in to My Keeps <ArrowRight className="size-4"/></a>:<button type="button" onClick={retry} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#211e1b] px-4 text-sm font-medium text-[#faf6ef] transition-colors hover:bg-[#39322b] focus-visible:outline-2 focus-visible:outline-offset-2"><RotateCcw className="size-4" aria-hidden="true"/> Try again</button>}
        {kind==="media"&&/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(keepId)&&<a href={keepFinalTouchesPath(keepId)} className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#d8cfc3] text-sm font-medium"><PenLine className="size-4" aria-hidden="true"/> Return to final touches</a>}
        {kind!=="sign-in"&&<a href="/app" className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#d8cfc3] text-sm font-medium"><ArrowLeft className="size-4" aria-hidden="true"/> Back to My Keeps</a>}
      </div>
      <p className="font-display text-lg italic text-[#867767]">Some things are worth keeping.</p>
    </div>
  </section>;
}

export function KeepSaveAndPurchase({ keep, promptContributors=false, promptReview=false }: { keep: CheckoutKeep; promptContributors?:boolean; promptReview?:boolean }) {
  const name = keep.recipient_name?.trim();
  const [production,setProduction]=useState(keep.production);
  const [productionAttempt,setProductionAttempt]=useState(0);
  const [reviewStatus,setReviewStatus]=useState<"loading"|"ready"|"unavailable">(keep.published_at&&!keep.production?"loading":"ready");
  const [reviewOpen,setReviewOpen]=useState(promptReview);
  const [filmPreviewOpen,setFilmPreviewOpen]=useState(false);
  const filmPreviewTrigger=useRef<HTMLButtonElement|null>(null);
  const openFilmPreview=(button:HTMLButtonElement)=>{filmPreviewTrigger.current=button;setFilmPreviewOpen(true);};
  const [consent,setConsent]=useState(false);
  const [expertConsent,setExpertConsent]=useState(false);
  const [expertProof,setExpertProof]=useState<{id:string;revision:string}|null>(null);
  const [expertProofBusy,setExpertProofBusy]=useState(false);
  const [expertDialog,setExpertDialog]=useState(false);
  const [expertPending,setExpertPending]=useState(false);
  const returningReview=useRef(typeof window!=="undefined"?new URLSearchParams(window.location.search).get("expert_review"):null);
  const [busy,setBusy]=useState(false);
  const [changesBusy,setChangesBusy]=useState(false);
  const [changesEditing,setChangesEditing]=useState(false);
  const returningCards=useRef(typeof window!=="undefined"?new URLSearchParams(window.location.search).get("cards"):null);
  const [error,setError]=useState("");
  useEffect(()=>{
    if(!keep.published_at||keep.production)return;
    const controller=new AbortController();
    let active=true;
    setReviewStatus("loading");
    const timeout=setTimeout(()=>{controller.abort();if(active)setReviewStatus("unavailable");},30000);
    void (async()=>{
      const reviewReturn=returningReview.current;
      if(reviewReturn){
        returningReview.current=null;
        const url=new URL(window.location.href);url.searchParams.delete("expert_review");window.history.replaceState(window.history.state,"",url);
        try{await sandboxExpertReviewCheckout(keep.id,"expert-review-status",reviewReturn==="cancelled");}
        catch{/* The production preview still displays the authoritative outstanding state. */}
      }
      const returned=returningCards.current;
      if(returned){
        returningCards.current=null;
        const url=new URL(window.location.href);url.searchParams.delete("cards");window.history.replaceState(window.history.state,"",url);
        try{await productionCardCheckout(keep.id,"card-addition-status",returned==="cancelled"?{cancel:true}:{});}catch{/* Authoritative preview still shows pending payment. */}
      }
      return productionRequest(keep.id,"preview",undefined,controller.signal);
    })().then(result=>{
      if(!active||controller.signal.aborted)return;
      if(!result||!["internal_test","simulated_order","published_customer","production_approved","simulated_approved"].includes(result.classification))throw new Error("Invalid review");
      setProduction(result);setReviewStatus("ready");
    }).catch(()=>{if(active&&!controller.signal.aborted)setReviewStatus("unavailable");}).finally(()=>clearTimeout(timeout));
    return ()=>{active=false;clearTimeout(timeout);controller.abort();};
  },[keep.id,keep.published_at,keep.production,productionAttempt]);
  const refreshProduction=async()=>{
    setConsent(false);setExpertConsent(false);setExpertProof(null);
    try{const result=await productionRequest(keep.id,"preview",undefined,AbortSignal.timeout(30000));setProduction(result);setReviewStatus("ready");}
    catch(e){setProduction(undefined);setReviewStatus("unavailable");setReviewOpen(false);setChangesEditing(false);throw e;}
  };
  const eligible=!!production && ["published_customer","simulated_order"].includes(production.classification) && !production.approved;
  const simulated=production?.classification==="simulated_order"||production?.classification==="simulated_approved";
  const canApprove=eligible&&!["pending","refund_pending"].includes(production?.expertReview?.state??"")&&(production?.expertReview?.state!=="paid"||(expertConsent&&!!expertProof&&expertProof.revision===production?.revision))&&!production?.pendingAddition&&!changesEditing&&!changesBusy&&!!production?.digest&&!!production.revision&&!!production.artworks?.length&&!!production.shipping?.name&&!!production.shipping.address1&&!!production.shipping.city&&!!production.shipping.region&&!!production.shipping.postalCode&&!!production.shipping.country;
  const approve=async()=>{
    if(!consent||!canApprove||!production||busy)return;
    setBusy(true);setError("");
    try{
      const result=await productionRequest(keep.id,"approve",production,AbortSignal.timeout(45000),expertConsent,expertProof?.id);
      if(!result?.approved)throw new Error("Approval could not be confirmed. Recheck your order before trying again.");
      setProduction(result);setReviewOpen(false);setConsent(false);
    }
    catch(e){setError(e instanceof Error?e.message:"Could not approve production.");}
    finally{setBusy(false);}
  };
  const buyExpertReview=async()=>{
    if(expertPending)return;
    setExpertPending(true);setError("");
    try{
      const r=await sandboxExpertReviewCheckout(keep.id,"expert-review-start");
      if(!r.sessionId?.startsWith("cs_test_")||!r.url?.startsWith("https://checkout.stripe.com/"))throw Error("A safe sandbox Checkout link was not returned.");
      window.location.assign(r.url);
    }catch(e){setError(e instanceof Error?e.message:"Expert review was not opened. Your draft is safe.");setExpertPending(false);setExpertDialog(false);}
  };
  const continueApproval=()=>{
    if(simulated&&production?.expertReview?.available&&production.expertReview.state==="none")setExpertDialog(true);
    else void approve();
  };
  return <section aria-labelledby="keep-completion-heading" className="space-y-7">
    <header className="mx-auto max-w-md text-center">
      <div role="status" className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#ddd3c5] bg-[#fffdf9] px-3 py-1.5 text-[10px] font-medium uppercase tracking-[.18em] text-[#5f554b]">
        <span className="flex size-5 items-center justify-center rounded-full bg-[#e9e0d3] text-[#5b5145]"><Check className="size-3.5" aria-hidden="true" /></span>
        Saved to your account
      </div>
      <h1 id="keep-completion-heading" className="font-display text-[clamp(38px,10vw,60px)] leading-[1.02] tracking-[-.045em] [text-wrap:balance]">Your Keep is ready.</h1>
      <p className="mx-auto mt-3 max-w-[31ch] text-sm leading-relaxed text-muted-foreground">You’ve created something only you could give.</p>
    </header>

    {eligible&&<section className="rounded-[22px] border border-[#d8cbb9] bg-[#fffdf9] p-5 shadow-[0_12px_32px_-22px_#725c46] sm:p-6">
      <div className="mb-3 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.18em] text-[#80684f]"><PackageCheck className="size-4" aria-hidden="true"/> Next step · your physical Keep</div>
      <h2 className="font-display text-[29px] leading-tight tracking-tight">Ready to make it real?</h2>
      <p className="mt-2 text-sm leading-6 text-[#6d6256]">Review your card, film and shipping details, then approve your Keep for production. Not ready today? Your Keep will be waiting in My Keeps.</p>
      <button type="button" onClick={()=>{setConsent(false);setError("");setChangesEditing(false);setReviewOpen(true);}} className="mt-5 flex min-h-[60px] w-full items-center justify-between gap-3 rounded-xl bg-[#211e1b] px-5 text-[15px] font-medium text-[#faf7f1] hover:bg-[#39322b] focus-visible:outline-2 focus-visible:outline-offset-2"><span className="flex items-center gap-3"><PackageCheck className="size-5" aria-hidden="true"/> Send to production</span><ArrowRight className="size-5" aria-hidden="true"/></button>
      {simulated&&<p className="mt-3 text-xs leading-5 text-[#805f3d]">Launch testing only · no real cards, charges or production emails.</p>}
    </section>}
    {production?.approved&&<section className="rounded-[22px] border border-[#d5d9cb] bg-[#f5f7f0] p-6" role="status"><div className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-[#52634d]"><Check className="size-5" aria-hidden="true"/> Approval received</div><h2 className="font-display text-3xl">{simulated?"Sent to simulated production":"Sent to production"}</h2><p className="mt-2 text-sm leading-6 text-[#52634d]">{simulated?"Your exact artwork is locked in the sandbox. No physical order or real email will be sent.":"Your approved card artwork is locked and your order is in our production queue. We’ll send a confirmation email and let you know when your Keep ships."}</p></section>}
    <div className="relative isolate flex min-h-[340px] flex-col justify-end overflow-hidden rounded-[28px] border border-[#302a24] bg-[#24211e] p-6 text-[#faf7f1] shadow-[0_22px_55px_-24px_rgba(28,23,18,.54)] sm:min-h-[400px] sm:p-8">
      {keep.completionCoverUrl && <img src={keep.completionCoverUrl} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover" onError={event=>{event.currentTarget.style.display="none";}} />}
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-b from-black/10 via-black/35 to-black/90" />
      <div className="mb-7">
        <p className="text-[10px] font-medium uppercase tracking-[.24em] text-[#f4ede2]/85">{name ? "A Keep for" : "Made with love"}</p>
        <p className="mt-2 break-words font-display text-[clamp(34px,9vw,54px)] leading-[1.05] tracking-[-.025em]">{name || "Someone special"}</p>
      </div>
      {eligible ? <button type="button" onClick={event=>openFilmPreview(event.currentTarget)}
        className="flex min-h-[56px] w-full items-center justify-between gap-3 rounded-xl bg-[#faf7f1] px-5 py-3.5 text-left text-[14px] font-medium text-[#171513] transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
        <span className="flex items-center gap-3"><Play className="size-4 fill-current" aria-hidden="true" /> Preview Keep</span><ArrowRight className="size-4 shrink-0" aria-hidden="true" />
      </button> : <a href={ownerViewingPath(keep.id)} target="_blank" rel="noreferrer"
        className="flex min-h-[56px] w-full items-center justify-between gap-3 rounded-xl bg-[#faf7f1] px-5 py-3.5 text-left text-[14px] font-medium text-[#171513] transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
        <span className="flex items-center gap-3"><Play className="size-4 fill-current" aria-hidden="true" /> Preview Keep</span><ArrowRight className="size-4 shrink-0" aria-hidden="true" />
      </a>}
    </div>

    {reviewStatus==="loading"&&<div role="status" className="flex items-center gap-3 rounded-2xl border border-[#ded5c9] bg-[#fffdf9] p-4 text-sm text-[#6b6257]"><Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true"/> Getting your card details ready…</div>}
    {reviewStatus==="unavailable"&&<section aria-label="Card review" className="rounded-2xl border border-[#ded5c9] bg-[#fffdf9] p-5">
      <p className="mb-1 text-[10px] font-medium uppercase tracking-[.18em] text-[#817263]">Card review</p>
      <h2 className="font-display text-2xl">Your film is saved.</h2>
      <p className="mt-2 text-sm leading-6 text-[#6d6256]">We couldn’t load the card and order details just now. You can still watch your film. Retry to review your card before sending it to production.</p>
      <button type="button" onClick={()=>setProductionAttempt(a=>a+1)} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#d8cfc3] text-sm font-medium"><RotateCcw className="size-4" aria-hidden="true"/> Retry card review</button>
    </section>}
    {eligible&&<Dialog open={reviewOpen} onOpenChange={open=>{if(!busy&&!changesBusy){setReviewOpen(open);setChangesEditing(false);if(!open){setConsent(false);setError("");}}}}>
      <DialogContent className="max-h-[86dvh] max-w-[min(94vw,520px)] overflow-y-auto overscroll-contain rounded-[22px] bg-[#fffdf9] p-5 text-[#231f1b] sm:p-6" onEscapeKeyDown={e=>{if(busy||changesBusy)e.preventDefault();}} onPointerDownOutside={e=>{if(busy||changesBusy)e.preventDefault();}}>
        <DialogTitle className="pr-6 font-display text-3xl font-normal leading-tight">One final look.</DialogTitle>
        <DialogDescription className="text-sm leading-6 text-[#6d6256]">Confirm your finished film, exact engraving, card quantities and shipping address. You can add cards or edit delivery below before sending this version to production.</DialogDescription>
        {simulated&&<p className="rounded-lg border border-[#e0d3c2] bg-[#f7f1e7] p-3 text-xs">Sandbox approval only. No real manufacturing or email delivery.</p>}
        <button type="button" onClick={event=>openFilmPreview(event.currentTarget)} className={premiumReviewAction}><Play className="size-4 fill-current" aria-hidden="true"/> Preview Keep <ArrowRight className="size-4" aria-hidden="true"/></button>
        {production.artworks?.map(a=><div key={a.design.variant} className="space-y-2"><img className="w-full rounded-xl bg-[#26231f]" src={"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(a.artwork.svg.replace('fill="#000000"','fill="#e8e2d8"'))} alt={a.design.variant+" exact engraving preview"} /><p className="flex items-center justify-between gap-2 text-sm font-medium">{a.quantity} × {a.design.variant==="basic"?"Classic card":"Personalized card"} <span className="inline-flex items-center gap-1 rounded-full border border-[#e0d6ca] bg-[#f7f3ec] px-2 py-1 text-[10px] text-[#71634e]"><Check className="size-3"/> Purchased</span></p>{a.artwork.warnings.map(w=><p key={w} role="status" className="text-xs text-[#8c443a]">{w}</p>)}</div>)}
        <KeepProductionChanges key={keep.id} keepId={keep.id} production={production} disabled={busy} onRefresh={refreshProduction} onEditing={editing=>{setChangesEditing(editing);setConsent(false);}} onBusy={setChangesBusy} onInvalidate={()=>setConsent(false)}/>
        {production.pendingAddition&&<p role="status" className="text-xs leading-5 text-[#805f3d]">Complete or cancel the additional-card checkout before final approval.</p>}
        {production.expertReview?.state==="pending"&&<div role="status" className="text-sm">
          Expert review payment is unresolved.{" "}
          <button type="button" className="underline" onClick={()=>{void sandboxExpertReviewCheckout(keep.id,"expert-review-status",true).then(refreshProduction).catch(e=>setError(e instanceof Error?e.message:"Couldn't resolve review."));}}>Cancel or verify payment</button>
        </div>}
        {production.expertReview?.state==="refund_pending"&&<div role="status" className="text-sm">Expert review refund pending. Your draft is safe.{" "}<button type="button" className="underline" onClick={()=>{void sandboxExpertReviewCheckout(keep.id,"expert-review-status").then(refreshProduction).catch(e=>setError(e instanceof Error?e.message:"Couldn't confirm refund."));}}>Check refund status</button></div>}
        {production.expertReview?.state==="paid"&&(production.expertReview.source==="production"||production.expertReview.source==="cart")&&<button type="button" className="self-start text-sm underline disabled:opacity-50"
          disabled={busy||expertPending} onClick={()=>{
            setExpertPending(true);setError("");
            void sandboxExpertReviewCheckout(keep.id,"expert-review-refund").then(refreshProduction)
              .catch(e=>setError(e instanceof Error?e.message:"Couldn't request refund."))
              .finally(()=>setExpertPending(false));
          }}>Remove expert review and refund $4.97 (sandbox)</button>}
        {production.expertReview?.state==="paid"&&<div className="space-y-3 rounded-xl border p-4">
          {!sandboxExactReviewEnabled()?<p role="status">The exact private expert preview is unavailable. Your draft is safe.</p>:expertProof?<KeepExactArtifactPreview enabled role="creator" id={expertProof.id} request={exactFilmRange} onApproveProof={async(proofId)=>{
            if(proofId!==expertProof.id||expertProof.revision!==production.revision)throw Error("The private proof changed.");
            setExpertConsent(true);
          }}/>:<button type="button" className="text-sm underline" disabled={expertProofBusy} onClick={()=>{
            setExpertConsent(false);setExpertProofBusy(true);setError("");
            void sandboxExpertFilmProof(keep.id).then(proof=>{
              if(proof.revision!==production.revision)throw Error("Your preview has changed. Refresh the approval page.");
              setExpertProof({id:proof.expertProofId,revision:proof.revision});
            }).catch(e=>setError(e instanceof Error?e.message:"The exact film preview is not ready.")).finally(()=>setExpertProofBusy(false));
          }}>{expertProofBusy?"Preparing private preview…":"Open the exact film for expert review"}</button>}
        </div>}
        {!canApprove&&!changesEditing&&!changesBusy&&!production.pendingAddition&&production.expertReview?.state!=="pending"&&production.expertReview?.state!=="paid"&&<p role="alert" className="text-sm text-[#8c443a]">Your complete card and shipping details are required before approval.</p>}
        <label className="flex items-start gap-3 text-sm leading-6"><input type="checkbox" checked={consent} disabled={!canApprove||busy} onChange={e=>setConsent(e.target.checked)} className="mt-1.5"/>I have reviewed the film, exact card text, quantities and shipping address and approve this Keep for production.</label>
        {error&&<p role="alert" className="text-sm text-[#8c443a]">{error} <button type="button" className="underline" onClick={()=>{setReviewOpen(false);setProduction(undefined);setConsent(false);setProductionAttempt(a=>a+1);}}>Recheck order</button></p>}
        <button type="button" className={premiumReviewAction} disabled={!canApprove||!consent||busy} onClick={continueApproval}><PackageCheck className="size-5 shrink-0" aria-hidden="true"/>{busy?"Saving approval…":"Confirm & send to production"}<ArrowRight className="size-4 shrink-0" aria-hidden="true"/></button>
        <button type="button" disabled={busy||changesBusy} onClick={()=>{setReviewOpen(false);setChangesEditing(false);setConsent(false);setError("");}} className={reviewOutlineAction}>Not yet — save for later</button>
      </DialogContent>
    </Dialog>}
    {filmPreviewOpen && <KeepProductionFilmPreview keepId={keep.id} onClose={()=>setFilmPreviewOpen(false)} restoreFocus={()=>filmPreviewTrigger.current?.focus({preventScroll:true})} />}
    <KeepExpertReviewDialog open={expertDialog} pending={expertPending} onBuy={()=>void buyExpertReview()} onDecline={()=>{setExpertDialog(false);void approve();}} onDismiss={()=>setExpertDialog(false)}/>
    {production?.classification==="internal_test"&&<p className="rounded-xl border border-border p-3 text-xs">Internal / preview Keep — not a purchased production order.</p>}
    <KeepShareWithContributors keepId={keep.id} recipient={name||""} project={keep.published_project} prompt={promptContributors} />
    <SavedKeepLinks keep={keep} />
    <KeepNfcAdminEntry keepId={keep.id} />

    <nav aria-label="Manage your finished Keep" className="rounded-2xl border border-[#ded5c9] bg-[#fffdf9] p-5">
      <p className="mb-2 text-[10px] font-medium uppercase tracking-[.2em] text-muted-foreground">Make it yours</p>
      {!production?.approved&&reviewStatus==="ready"&&<><a href={keepFinalTouchesPath(keep.id)} className="flex min-h-14 items-center gap-3 border-b border-border/60 py-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2">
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
  }, [open, loaded, keep.published_at]);
  return <div className="space-y-3">
    <ViewingLink keepId={keep.id} />
    <details onToggle={e=>setOpen(e.currentTarget.open)} className="text-xs text-muted-foreground">
      <summary className="cursor-pointer py-2">Previously saved film</summary>
      {!loaded ? <p className="py-2" role="status">Checking for an archive…</p> : archive ? <a href={archive} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-2 text-sm"><Download className="size-4" aria-hidden="true" /> Download previously saved film</a> : <p className="py-2">No downloadable archive is available. Your Keep can still be viewed and shared.</p>}
    </details>
  </div>;
}
