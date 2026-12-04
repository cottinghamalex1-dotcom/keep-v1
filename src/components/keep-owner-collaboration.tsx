import { useCallback, useEffect, useRef, useState } from "react";
import { Users, ArrowRight, ChevronRight } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { KeepCollaborationProgress } from "./keep-collaboration-space";
import { fetchOwnerCollaboration, type CollaborationProgress } from "@/lib/keep-remote";

export function KeepOwnerCollaboration({keepId,recipientName,compact=false,variant="default"}:{keepId:string;recipientName:string;compact?:boolean;variant?:"default"|"library"}) {
  const [open,setOpen]=useState(false);
  const [progress,setProgress]=useState<CollaborationProgress|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const generation=useRef(0);
  const refresh=useCallback(async()=>{
    const ticket=++generation.current;
    setLoading(true);
    try{
      const result=await fetchOwnerCollaboration(keepId);
      if(ticket===generation.current){setProgress(result.collaboration);setError("");}
    }catch(issue){if(ticket===generation.current)setError(issue instanceof Error?issue.message:"Couldn't refresh group progress. Please try again.");}
    finally{if(ticket===generation.current)setLoading(false);}
  },[keepId]);
  useEffect(()=>{
    if(!open)return;
    void refresh();
    const poll=()=>{if(document.visibilityState!=="hidden")void refresh();};
    const timer=window.setInterval(poll,15000);
    window.addEventListener("focus",poll);
    return()=>{generation.current++;window.clearInterval(timer);window.removeEventListener("focus",poll);};
  },[open,refresh]);
  return <>
    <button type="button" aria-label="Contributor status" onClick={()=>{setProgress(null);setError("");setOpen(true);}}
      className={variant==="library"?"keep-library-more-option":compact?"grid size-10 shrink-0 place-items-center rounded-full border border-[#D8C9B8] bg-[#F5F0E8] text-[#77614C]":"flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-[#D8C9B8] bg-[#FFFDF9] px-4 text-sm font-medium text-[#65503F]"}>
      {variant==="library"?<><span className="keep-library-more-icon" aria-hidden="true"><Users className="size-4" strokeWidth={1.7}/></span><span className="keep-library-more-label">Contributor status</span><ChevronRight className="keep-library-more-arrow" aria-hidden="true"/></>:compact?<Users size={18}/>:<><span className="flex min-w-0 items-center gap-2"><Users size={17}/> Contributor status</span><ArrowRight size={16}/></>}
    </button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="flex max-h-[90dvh] w-[calc(100%_-_1.5rem)] max-w-xl flex-col gap-0 overflow-hidden rounded-[24px] border-[#DCD1C4] bg-[#F7F5F2] p-0 text-[#30271F] [&>button:last-child]:right-4 [&>button:last-child]:top-4">
        <header className="shrink-0 border-b border-[#E1D7CB] px-5 pb-4 pt-5">
          <p className="eyebrow break-words pr-8">A KEEP FOR {recipientName}</p>
          <DialogTitle className="mt-1 pr-8 font-display text-[32px] leading-tight">Contributor status</DialogTitle>
          <DialogDescription className="mt-1.5 text-xs leading-5 text-[#786553]">See each person’s contribution and the film’s progress.</DialogDescription>
        </header>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 sm:p-5">
        {error&&<p role="alert" className="rounded-xl bg-[#FFF3ED] p-3 text-xs text-[#90513E]">{error}</p>}
        {progress?<KeepCollaborationProgress progress={progress} onRefresh={()=>void refresh()} refreshing={loading}/>:<section className="rounded-xl border border-[#DCD1C4] bg-[#FFFDF9] p-5 text-sm leading-6 text-[#776554]">
          <p>{loading?"Checking everyone’s progress…":"Group progress will appear once your collaborative draft has been saved."}</p>
          {!loading&&<button type="button" className="mt-3 keep-message-actions__secondary w-full" onClick={()=>void refresh()}>Refresh group progress</button>}
        </section>}
        </div>
        <footer className="shrink-0 border-t border-[#E1D7CB] bg-[#F7F5F2] px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 sm:px-5">
          <button type="button" className="keep-message-actions__primary w-full" onClick={()=>setOpen(false)}><span>Back to my Keep</span><ArrowRight size={17}/></button>
        </footer>
      </DialogContent>
    </Dialog>
  </>;
}
