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
    <button type="button" aria-label="Collaboration space" onClick={()=>{setProgress(null);setError("");setOpen(true);}}
      className={variant==="library"?"keep-library-more-option":compact?"grid size-10 shrink-0 place-items-center rounded-full border border-[#D8C9B8] bg-[#F5F0E8] text-[#77614C]":"flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-[#D8C9B8] bg-[#FFFDF9] px-4 text-sm font-medium text-[#65503F]"}>
      {variant==="library"?<><span className="keep-library-more-icon" aria-hidden="true"><Users className="size-4" strokeWidth={1.7}/></span><span className="keep-library-more-label">Collaboration space</span><ChevronRight className="keep-library-more-arrow" aria-hidden="true"/></>:compact?<Users size={18}/>:<><span className="flex min-w-0 items-center gap-2"><Users size={17}/> Collaboration space</span><ArrowRight size={16}/></>}
    </button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%_-_1.5rem)] max-w-xl overflow-y-auto rounded-[24px] border-[#DCD1C4] bg-[#F7F5F2] p-4 text-[#30271F] sm:p-6">
        <div className="keep-creations-frame rounded-[18px] p-5 text-[#F9F2E8]">
          <p className="text-[10px] font-medium uppercase tracking-[.2em] text-[#D3BEA4]">Creating together</p>
          <DialogTitle className="mt-4 break-words pr-5 font-display text-[34px] leading-tight">A Keep for {recipientName}.</DialogTitle>
          <DialogDescription className="mt-2 text-sm text-[#DBCDBD]">This is the shared progress your contributors see, too.</DialogDescription>
        </div>
        {error&&<p role="alert" className="rounded-xl bg-[#FFF3ED] p-3 text-xs text-[#90513E]">{error}</p>}
        {progress?<KeepCollaborationProgress progress={progress} onRefresh={()=>void refresh()} refreshing={loading}/>:<section className="rounded-xl border border-[#DCD1C4] bg-[#FFFDF9] p-5 text-sm leading-6 text-[#776554]">
          <p>{loading?"Checking everyone’s progress…":"Group progress will appear once your collaborative draft has been saved."}</p>
          {!loading&&<button type="button" className="mt-3 keep-message-actions__secondary w-full" onClick={()=>void refresh()}>Refresh group progress</button>}
        </section>}
        <button type="button" className="keep-message-actions__primary w-full" onClick={()=>setOpen(false)}><span>Back to my Keep</span><ArrowRight size={17}/></button>
      </DialogContent>
    </Dialog>
  </>;
}
