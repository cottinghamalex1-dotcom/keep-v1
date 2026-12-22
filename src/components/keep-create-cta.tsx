import { ArrowUpRight } from "lucide-react";

/** The singular primary action on the signed-in Keep home page. */
export function KeepCreateCTA({newPurchase=false,requirePayment=false,internalTest=false}:{newPurchase?:boolean;requirePayment?:boolean;internalTest?:boolean}={}) {
  const purchase= requirePayment&&!internalTest;
  return (
    <a href={newPurchase?"/shop":purchase?"https://mykeepcard.com/shop":"/?create=1"} className="keep-home-create-cta group relative z-10 mx-auto flex w-full items-center justify-between gap-4 overflow-hidden rounded-[18px] px-5 py-5 text-left text-[#FAF6F0] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#AD9275] sm:px-6" aria-label={newPurchase?"Buy a new Keep":purchase?"Buy a Keep":internalTest?"Create an internal test Keep":"Create a Keep — start your story"}>
      <span className="relative z-10 block min-w-0 flex-1">
        <span className="mb-2 block text-[10px] font-medium uppercase tracking-[.19em] text-[#C1AC94]">Something worth keeping</span>
        <strong className="block font-display text-[clamp(27px,7vw,36px)] font-normal leading-[1.08] tracking-[-.035em] text-[#FFFAF3]">{newPurchase?"Buy a new Keep":purchase?"Buy a Keep":internalTest?"Create a test Keep":"Create a Keep"}</strong>
        <span className="mt-2 block text-[12px] leading-5 text-[#D0C4B6]">{newPurchase?"Another story begins here.":internalTest?"Internal only · no payment or fulfillment.":"Your story begins here."}</span>
      </span>
      <span className={`relative z-10 flex size-[44px] shrink-0 items-center justify-center rounded-full border transition-colors ${newPurchase ? "border-[#D8C5AE] bg-[#F5EADD] text-[#30281F] shadow-[0_3px_8px_rgba(0,0,0,.22)] group-hover:bg-[#FFFAF3]" : "keep-home-create-cta__arrow border-[#8B765F] bg-white/[.07] text-[#F7EDE1] group-hover:border-[#CAB49D] group-hover:bg-white/[.13]"}`} aria-hidden="true">
        <ArrowUpRight className="size-5" strokeWidth={newPurchase ? 2 : 1.5} />
      </span>
    </a>
  );
}
