import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Loader2, RefreshCw } from "lucide-react";
import { KeepPublishedExperience } from "./keep-published-experience";
import { viewFinishedCollaboration, type FinishedCollaboration } from "@/lib/keep-remote";

/** The original contributor capability opens the saved snapshot, not an
 * editor or a recipient viewing token. Always request fresh signed media. */
export function KeepFinishedContributor({token, name, onBack}: {token:string; name:string; onBack?:(()=>void)|undefined}) {
  const [finished,setFinished]=useState<FinishedCollaboration|null>(null);
  const [error,setError]=useState("");
  const [attempt,setAttempt]=useState(0);
  const request=useRef(0);
  useEffect(()=>{
    const id=++request.current;
    setFinished(null);setError("");
    void viewFinishedCollaboration(token).then(value=>{if(id===request.current)setFinished(value);}).catch(cause=>{
      if(id===request.current)setError(cause instanceof Error?cause.message:"Couldn't open the finished Keep. Please try again.");
    });
    return()=>{request.current++;};
  },[token,attempt]);
  return <>
    {onBack&&<div className="sticky top-0 z-[70] flex justify-center border-b border-[#D8D0C7] bg-[#F7F5F2] px-4 py-2"><button type="button" onClick={onBack} className="flex min-h-10 items-center gap-2 text-xs font-medium text-[#6E5946]"><ArrowLeft size={16}/> Back to collaboration</button></div>}
    {finished ? <KeepPublishedExperience project={finished.project} experienceKey="collaboration" contributor={{name,cardVariant:finished.cardVariant}} onRefreshMedia={()=>setAttempt(value=>value+1)}/> :
      <main className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-[#F7F5F2] px-6 text-center text-[#30271F]">
        <span className="keep-wordmark">Keep</span>
        {error?<><h1 className="font-display text-3xl">Your Keep couldn't open.</h1><p role="alert" className="max-w-sm text-sm leading-6">{error}</p><button type="button" className="keep-message-actions__secondary" onClick={()=>setAttempt(value=>value+1)}><RefreshCw size={16}/> Try again</button></>:<p role="status" className="flex items-center gap-2 text-sm"><Loader2 size={17} className="animate-spin"/> Opening your finished Keep…</p>}
      </main>}
  </>;
}
