import { useState } from "react";
import { Check, ChevronRight, Clipboard, Loader2, MessageCircle, Users } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { finishedContributorLink } from "@/lib/keep-remote";
import { publishedCollaborationPeople } from "../../supabase/functions/keep-remote-voices/collaboration";
import { nextStageSmsLink } from "./keep-contributor-next-stage";

type Person = {id: string; name: string};
export function finishedContributorMessage(name:string, recipient:string) {
  return `Hi ${name}! Our Keep for ${recipient || "someone special"} is finished! Thank you for helping make this gift so meaningful. You can watch it, hear it, read it, revisit the memories and see the card using your private contributor link below. It expires 10 minutes after creation, so open it soon. Please keep it a surprise!`;
}

export function KeepShareWithContributors({keepId, recipient, project, prompt=false,variant="completion"}: {
  keepId:string; recipient:string; project:unknown; prompt?:boolean; variant?:"completion"|"library";
}) {
  const people = publishedCollaborationPeople(project).slice(1);
  const [open,setOpen] = useState(prompt);
  const [selected,setSelected] = useState<Person|null>(null);
  const [message,setMessage] = useState("");
  const [url,setUrl] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [feedback,setFeedback] = useState("");
  if (!people.length) return null;
  const reset=()=>{setSelected(null);setUrl("");setMessage("");setError("");setFeedback("");};
  const select=async(person:Person,preserveMessage=false)=>{
    if(busy)return;
    setSelected(person);if(!preserveMessage)setMessage(finishedContributorMessage(person.name,recipient));setUrl("");setError("");setFeedback("");setBusy(true);
    try { const result=await finishedContributorLink(keepId,person.id); setUrl(result.url); }
    catch(cause){setError(cause instanceof Error?cause.message:"Couldn't prepare the private link. Try again.");}
    finally{setBusy(false);}
  };
  const fullMessage=message.trim()+"\n\n"+url;
  return <>
    <button type="button" className={variant==="library"?"keep-library-more-option":"keep-message-actions__secondary w-full"} onClick={()=>{reset();setOpen(true);}}>
      {variant==="library"?<><span className="keep-library-more-icon" aria-hidden="true"><Users className="size-4" strokeWidth={1.7}/></span><span className="keep-library-more-label">Share with contributors</span><ChevronRight className="keep-library-more-arrow" aria-hidden="true"/></>:<><Users size={19}/> Share with contributors</>}
    </button>
    <Dialog open={open} onOpenChange={next=>{if(!busy){setOpen(next);if(!next)reset();}}}>
      <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-[24px] border-[#DDD5CB] bg-[#FFFDF9] p-6 text-[#30271F]">
        <div className="space-y-2 pr-5">
          <p className="eyebrow">MADE TOGETHER</p>
          <DialogTitle className="font-display text-[30px] leading-tight">{selected?`Text ${selected.name}.`:"Let them know it's ready."}</DialogTitle>
          <DialogDescription className="text-sm leading-6">{selected?"Make this message your own. We’ll include a fresh private 10-minute contributor link.":"Everyone helped make this Keep special. Would you like to let your contributors know it’s finished?"}</DialogDescription>
        </div>
        {!selected ? <>
          <div className="space-y-2">{people.map(person=><button type="button" key={person.id} onClick={()=>void select(person)} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-[#D7C8B7] bg-[#FFFDF9] px-4 text-left text-sm font-medium"><span>Text {person.name}</span><MessageCircle size={17}/></button>)}</div>
          <p className="text-xs leading-5 text-[#786858]">Each contributor gets their own fresh 10-minute link. Their original invitation remains available for collaboration progress. No permanent card link or creator controls are shared.</p>
          <button type="button" className="keep-message-actions__secondary w-full" onClick={()=>setOpen(false)}>Maybe later</button>
        </> : <>
          <label className="space-y-2 text-xs font-medium">Your message<textarea className="keep-premium-field block min-h-36 w-full resize-y rounded-xl p-3 text-base leading-6" value={message} onChange={event=>{setMessage(event.target.value);setFeedback("");}}/></label>
          {busy && <p role="status" className="flex items-center gap-2 text-xs"><Loader2 size={16} className="animate-spin"/> Preparing their private link…</p>}
          {error && <div role="alert" className="space-y-2 text-sm text-red-800"><p>{error}</p><button type="button" className="underline" onClick={()=>void select(selected,true)}>Try again</button></div>}
          {url && <><p className="rounded-xl bg-[#F3EEE6] p-3 text-xs leading-5"><Check size={14} className="mr-1 inline"/> Their private contributor link is included automatically. It expires in 10 minutes after creation.</p>
            {message.trim() && <a href={nextStageSmsLink(fullMessage, typeof navigator==="undefined"?"":navigator.userAgent)} className="keep-message-actions__primary w-full"><span>Open text message</span><MessageCircle size={18}/></a>}
            <button type="button" disabled={!message.trim()} className="keep-invite-action w-full" onClick={async()=>{try{await navigator.clipboard.writeText(fullMessage);setFeedback("Message and link copied.");}catch{setFeedback("Copy wasn't available. Open your messaging app instead.");}}}><Clipboard size={16}/> Copy message instead</button>
          </>}
          {url&&<button type="button" className="keep-invite-action w-full" onClick={()=>void select(selected,true)}>Generate a fresh 10-minute link</button>}
          {feedback&&<p role="status" className="text-xs">{feedback}</p>}
          <p className="text-center text-xs leading-5 text-[#786858]">Choose the contact in your messaging app and press Send. Nothing is sent automatically.</p>
          <button type="button" disabled={busy} className="keep-message-actions__secondary w-full" onClick={reset}>Back to contributors</button>
        </>}
      </DialogContent>
    </Dialog>
  </>;
}
