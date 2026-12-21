import { useId } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

const heading = "Final review before delivery from a Keep expert";
const description = "Get a second set of eyes on your finished Keep before it goes out. Your own final review, our standard quality checks, and the Made Right Guarantee are included either way.";
export function KeepExpertReviewCartOption({ available, selected, onChange }: {
  available: boolean; selected: boolean; onChange: (selected:boolean)=>void;
}) {
  const id=useId();
  if (!available)return null;
  return <label className="flex items-start gap-3 rounded-xl border border-[#e0d6ca] p-4 text-sm">
    <input type="checkbox" checked={selected} onChange={e=>onChange(e.target.checked)} aria-describedby={id} className="mt-1.5" />
    <span><strong className="block">{heading} · $4.97</strong><span className="mt-1 block" id={id}>{description}</span></span>
  </label>;
}
export function KeepExpertReviewDialog({open,pending,onBuy,onDecline,onDismiss}:{
  open:boolean;pending:boolean;onBuy:()=>void;onDecline:()=>void;onDismiss:()=>void;
}){
  return <Dialog open={open} onOpenChange={next=>{if(!next&&!pending)onDismiss();}}>
    <DialogContent className="rounded-[22px] bg-[#faf7f1] p-6 text-[#211e1b]">
      <DialogTitle className="font-display text-2xl">{heading}</DialogTitle>
      <DialogDescription className="text-sm leading-6">{description}</DialogDescription>
      <button type="button" disabled={pending} onClick={onBuy} className="min-h-12 rounded-xl bg-[#211e1b] px-4 text-sm font-medium text-white">
        {pending?"Opening secure checkout…":"Add expert review · $4.97"}
      </button>
      <button type="button" disabled={pending} onClick={onDecline} className="min-h-12 rounded-xl border border-[#d9cbb9] px-4 text-sm font-medium">
        Continue without expert review
      </button>
    </DialogContent>
  </Dialog>;
}
