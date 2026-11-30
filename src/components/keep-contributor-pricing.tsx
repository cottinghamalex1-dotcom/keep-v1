import { Check, LockKeyhole } from "lucide-react";
import { keepMoney } from "@/lib/keep-pricing";
import { contributorUpgradeQuote, type ContributorPaymentStatus } from "@/lib/keep-contributor-commerce";

export function KeepContributorPricing({ status, requested, error, busy, onRetry, onCancel }: {
  status: ContributorPaymentStatus | null; requested: number; error: string; busy: boolean; onRetry: () => void; onCancel: () => void;
}) {
  if (error) return <div role="alert" className="mt-5 rounded-xl border border-[#CBBCAE] bg-[#FFFCF8] p-4 text-sm"><p>{error}</p><button type="button" className="mt-3 min-h-10 font-medium underline" disabled={busy} onClick={onRetry}>Try again</button></div>;
  if (!status || busy) return <p role="status" className="mt-5 text-xs text-muted-foreground">Checking your paid contributor allowance…</p>;
  if (status.review || (status.required && !status.entitlement)) return <div role="alert" className="mt-5 rounded-xl border border-[#CBBCAE] bg-[#FFFCF8] p-4 text-sm">We couldn't verify an active payment for this Keep. Please contact Keep support before continuing.<button type="button" className="mt-3 block min-h-10 font-medium underline" onClick={onRetry}>Check again</button></div>;
  if (!status.entitlement) return requested > 1 ? <div className="mt-5 rounded-xl border border-[#D7C9B9] bg-[#F7F3ED] p-4 text-sm"><p className="font-medium">Signature Keep · $99</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Two contributors included. Each additional contributor is $19.</p>{requested > 2 && <div className="mt-3 flex justify-between gap-3"><span>{requested-2} additional contributor{requested===3?"":"s"}</span><strong>{keepMoney((requested-2)*1900)}</strong></div>}<p className="mt-3 text-xs text-muted-foreground">Pricing preview only. No payment has been made.</p></div> : null;
  const quote = contributorUpgradeQuote(status.entitlement,requested);
  return <section aria-label="Contributor pricing" aria-live="polite" className="mt-5 rounded-xl border border-[#D7C9B9] bg-[#FFFCF8] p-4 text-sm text-[#33291F]">
    <div className="flex flex-wrap items-center justify-between gap-2"><strong>{status.entitlement.tier==="basic"?"Basic":"Signature"} Keep</strong><span className="rounded-full bg-[#ECE4D9] px-2.5 py-1 text-[11px] font-medium">{quote.paidVoices} paid contributor{quote.paidVoices===1?"":"s"}</span></div>
    {status.signaturePending ? <p className="mt-3 text-xs">A Signature upgrade is already pending. Finish or cancel it before purchasing more contributors. <button type="button" className="min-h-10 underline" onClick={onRetry}>Check payment</button></p> : status.pending ? <><p className="mt-3 text-xs leading-5">A {keepMoney(status.pending.subtotalCents)} checkout for {status.pending.targetVoices} contributors is pending. Your paid allowance hasn’t changed yet.</p><button type="button" className="mt-2 min-h-10 text-xs font-medium underline" onClick={onCancel}>Cancel pending checkout</button><button type="button" className="ml-4 min-h-10 text-xs font-medium underline" onClick={onRetry}>Check payment</button></> : quote.totalCents===0 ? <p className="mt-3 flex items-center gap-2 text-xs"><Check className="size-4 text-[#47715B]"/>Your selected contributors are already covered. No additional charge.</p> : <>
      <div className="mt-4 space-y-2 border-t border-[#DED4C8] pt-3">
        {quote.upgrade && <div className="flex justify-between gap-3"><span>Upgrade to Signature <small className="block text-[11px] text-muted-foreground">Includes 2 contributors and engraving</small></span><span>{keepMoney(quote.upgradeCents)}</span></div>}
        {!!quote.additional && <div className="flex justify-between gap-3"><span>{quote.additional} additional contributor{quote.additional===1?"":"s"} × $19</span><span>{keepMoney(quote.additionalCents)}</span></div>}
        <div className="flex justify-between gap-3 border-t border-[#DED4C8] pt-3 font-medium"><span>Additional amount due</span><strong>{keepMoney(quote.totalCents)}</strong></div>
      </div>
      <p className="mt-3 flex items-start gap-2 text-[11px] leading-5 text-muted-foreground"><LockKeyhole className="mt-0.5 size-3.5 shrink-0"/>{quote.upgrade&&!status.canUpgradeTier?"This card has already been approved for production or is not eligible for a tier upgrade. Contact Keep support.":status.available?"Review and confirm your secure payment before continuing. Applicable tax is shown at checkout.":"Secure contributor checkout is not open yet. No payment has been taken."}</p>
    </>}
  </section>;
}
