import { ArrowRight, PackageCheck, Play } from "lucide-react";
import { keepProductionPath } from "@/lib/keep-checkout";
import { ownerViewingPath } from "@/lib/keep-publish";

export function KeepProductionLibraryActions({keepId}:{keepId:string}){
  return <div className="space-y-2 border-t border-[#e6dcd2] px-4 pb-4 pt-3 sm:px-5">
    <a href={keepProductionPath(keepId)} className="flex min-h-[54px] items-center justify-between gap-3 rounded-xl bg-[#211e1b] px-4 text-sm font-medium text-[#faf7f1] hover:bg-[#39322b] focus-visible:outline-2 focus-visible:outline-offset-2"><span className="flex items-center gap-2"><PackageCheck className="size-[18px]" aria-hidden="true"/> Send to production</span><ArrowRight className="size-4" aria-hidden="true"/></a>
    <a href={ownerViewingPath(keepId)} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#d8cfc3] text-sm font-medium"><Play className="size-3.5 fill-current" aria-hidden="true"/> Preview Keep</a>
    <p className="text-center text-[11px] leading-5 text-[#796957]">Your Keep is saved until you’re ready to approve.</p>
  </div>;
}
