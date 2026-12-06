import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowRight, Camera, Gift, Mic, X } from "lucide-react";
const steps = [
 {title:"Start with someone special",description:"Choose who your Keep is for and the occasion. You can create it yourself or invite others if your package includes more contributors.",Icon:Gift},
 {title:"Tell your story",description:"Add photos and videos, write from the heart or use guided questions, then record your words in your own voice. Your progress is saved as you go.",Icon:Mic},
 {title:"Make it theirs",description:"Watch your finished film, personalize your card if included, and approve your Keep. We’ll take care of making and shipping your gift.",Icon:Camera},
] as const;
export function KeepPurchaseGuide({onClose,createPath}:{onClose:()=>void;createPath:string}) {
 const [step,setStep]=useState(0);
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const d=dialog.current;if(d&&!d.open)d.showModal();return()=>{if(d?.open)d.close();};},[]);
 const current=steps[step];const Icon=current.Icon;
 return <dialog ref={dialog} onCancel={(e)=>{e.preventDefault();onClose()}} aria-labelledby="keep-guide-title" className="m-auto w-[calc(100%_-_2rem)] max-w-md overflow-visible rounded-3xl border border-[#C8B9A9] bg-[#F9F5EF] p-0 text-[#28211C] shadow-2xl backdrop:bg-black/45">
  <div className="relative p-6 text-center sm:p-8">
    <button type="button" aria-label="Close guide" onClick={onClose} className="absolute right-3 top-3 flex size-10 items-center justify-center rounded-full hover:bg-black/5"><X className="size-5"/></button>
    <div className="mb-5 flex justify-center gap-2" aria-label={"Step "+(step+1)+" of 3"}>{steps.map((_,i)=><span key={i} className={"h-1.5 w-9 rounded-full "+(i<=step?"bg-[#83694E]":"bg-[#DBD1C3]")}/>)}</div>
    <p className="text-[11px] font-semibold uppercase tracking-[.18em] text-[#806950]">Your Keep · Step {step+1} of 3</p>
    <span className="mx-auto my-5 flex size-16 items-center justify-center rounded-full border border-[#C9B9A7] bg-[#ECE4D8]"><Icon className="size-7" strokeWidth={1.45}/></span>
    <h2 id="keep-guide-title" className="font-display text-[32px] leading-tight">{current.title}</h2>
    <p className="mt-4 text-[15px] leading-7 text-[#665649]">{current.description}</p>
    <div className="mt-6 grid gap-2">{step<2?<button type="button" className="flex w-full items-center justify-center gap-2 rounded-full bg-[#2C241F] py-3.5 text-sm font-medium text-white" onClick={()=>setStep(i=>i+1)}>Next <ArrowRight className="size-4"/></button>:<a href={createPath} onClick={onClose} className="flex w-full items-center justify-center gap-2 rounded-full bg-[#2C241F] py-3.5 text-sm font-medium text-white">Create my Keep <ArrowDown className="size-4"/></a>}
    <div className="flex items-center justify-between text-sm"><button type="button" className="min-h-11 underline underline-offset-4" onClick={()=>step?setStep(i=>i-1):onClose()}>{step?"Back":"Skip guide"}</button>{step>0&&<button type="button" className="min-h-11 underline underline-offset-4" onClick={onClose}>Close guide</button>}</div></div>
  </div>
 </dialog>;
}
