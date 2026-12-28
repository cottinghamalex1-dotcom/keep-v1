import { Gift, Heart, ArrowRight } from "lucide-react";

export type CollectionKind = "received" | "given";
export function KeepCollectionSwitch({selected,onSelect}:{selected?:CollectionKind;onSelect?:(kind:CollectionKind)=>void}) {
  return <nav aria-label="My Keeps collections" className="grid grid-cols-2 gap-3">
    {([{kind:"received",label:"Keeps received",detail:"Gifts from loved ones",Icon:Heart},{kind:"given",label:"Keeps given",detail:"Stories made by you",Icon:Gift}] as const).map(({kind,label,detail,Icon})=>{
      const active=selected===kind;
      const styles="flex min-w-0 flex-col items-start gap-2 rounded-[18px] border p-4 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#AA8D70] "+(active?"border-[#8B765F] bg-[#29241F] text-[#FFF8EB]":"border-[#D8C9B7] bg-[#FFFDF9] text-[#29241F]");
      const contents=<><span className="flex w-full items-center justify-between"><Icon size={21} strokeWidth={1.5} aria-hidden="true"/>{!selected&&<ArrowRight size={16} aria-hidden="true"/>}</span><span className="font-medium text-sm leading-5">{label}</span><span className={"text-[11px] leading-4 "+(active?"text-[#D2C6B9]":"text-[#796957]")}>{detail}</span></>;
      return onSelect?<button key={kind} type="button" aria-pressed={active} onClick={()=>onSelect(kind)} className={styles}>{contents}</button>:<a key={kind} href={"/my-keeps#"+kind} className={styles}>{contents}</a>;
    })}
  </nav>;
}
