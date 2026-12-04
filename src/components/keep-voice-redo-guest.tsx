import { useEffect, useRef, useState } from "react";
import { Check, Mic, Pause, RefreshCw, Square } from "lucide-react";
import { KeepTeleprompter } from "@/components/keep-teleprompter";
import { useRecorder } from "@/hooks/use-recorder";
import { clearRemoteTakeDraft, restoreRemoteTakeDraft, saveRemoteTakeDraft } from "@/lib/keep-remote-take-draft";
import { resolveRedo, uploadRedo, type RedoDetails } from "@/lib/keep-voice-redo";

export function KeepVoiceRedoGuest({token}:{token:string}) {
  const [details,setDetails]=useState<RedoDetails|null>(null);
  const [error,setError]=useState("");
  const [sending,setSending]=useState(false);
  const [retry,setRetry]=useState<{blob:Blob;duration:number}|null>(null);
  const [nonce,setNonce]=useState(0);
  const lock=useRef(false);
  const recorder=useRecorder();
  useEffect(()=>{
    let live=true;
    void resolveRedo(token).then(async result=>{
      if(!live)return;
      setDetails(result);
      const recovered=await restoreRemoteTakeDraft(token,result.parts);
      if(live&&recovered?.voice&&!result.finished)setRetry(recovered.voice);
    }).catch(e=>{if(live)setError(e.message);});
    return()=>{live=false;};
  },[token]);
  const part=details?.parts.find(p=>!p.completed);
  const recording=recorder.status==="recording"||recorder.status==="paused";
  const preparing=recorder.status==="requesting"||recorder.status==="countdown";
  const start=async()=>{
    setError("");
    if(!await recorder.start({selfie:false,countdown:true}))setError("Allow microphone access to record your voice.");
  };
  const submit=async(blob:Blob,duration:number)=>{
    if(!part||lock.current)return;
    lock.current=true;setSending(true);setError("");setRetry({blob,duration});
    try {
      await saveRemoteTakeDraft(token,part.index,part.text,blob,duration);
      let next:RedoDetails;
      try { next=await uploadRedo(token,part.index,blob,duration); }
      catch(e){next=await resolveRedo(token);if(!next.parts.find(p=>p.index===part.index)?.completed)throw e;}
      await clearRemoteTakeDraft(token);
      setDetails(next);setRetry(null);
    } catch(e){setError(e instanceof Error?e.message:"Couldn't save your recording. Retry the upload.");}
    finally{lock.current=false;setSending(false);}
  };
  const finish=async()=>{
    const take=await recorder.stop();
    if(!take||take.durationSec<.25){setError("That recording was too short. Try again.");return;}
    await submit(take.blob,take.durationSec);
  };
  const mainClass="flex min-h-dvh flex-col items-center justify-center bg-[#F7F5F2] px-6 text-center text-[#30271F]";
  if(!details)return <main className={mainClass}><span className="font-display text-4xl">Keep</span><p role={error?"alert":"status"} className="mt-4 text-sm">{error||"Opening your private recording…"}</p>{error&&<button className="mt-3 rounded-lg border p-3 text-xs" onClick={()=>window.location.reload()}>Try again</button>}</main>;
  if(details.finished||!part)return <main className={mainClass}><Check className="size-10 text-[#6B805D]"/><h1 className="mt-4 font-display text-3xl">Your voice is saved.</h1><p className="mt-3 max-w-sm text-sm">Thank you, {details.contributorName}. Your new recording has been securely sent to the Keep for {details.recipientName}. You're all done.</p></main>;
  return <main className="flex h-[100dvh] flex-col overflow-hidden bg-[#F7F5F2] px-3 pb-[max(8px,env(safe-area-inset-bottom))] pt-[max(8px,env(safe-area-inset-top))] text-[#30271F]">
    <header className="mx-auto w-full max-w-[620px] shrink-0 px-2 pb-2"><p className="text-[10px] font-semibold uppercase tracking-[.15em] text-[#8F775E]">Keep · Private voice recording</p><h1 className="font-display text-[22px]">A new take for {details.recipientName}</h1><p className="text-xs text-[#76695E]">Section {details.parts.findIndex(p=>p.index===part.index)+1} of {details.parts.length} · Find a quiet spot and read your words.</p></header>
    <div className="mx-auto flex w-full max-w-[620px] min-h-0 flex-1 flex-col">
      <KeepTeleprompter key={part.index} speaker={details.contributorName} label="YOUR EXACT WORDS" text={part.text} cameraStream={null} isRecording={recording} isPaused={recorder.status==="paused"} elapsed={recorder.elapsed} countdown={recorder.countdown} preparing={preparing} restartNonce={nonce}
        onRestartRecording={()=>{if(!sending){recorder.cancel();setNonce(v=>v+1);void start();}}}/>
    </div>
    <div className="mx-auto w-full max-w-[620px] shrink-0 space-y-2 pt-2">
      {error&&<p role="alert" className="rounded-lg bg-[#FFF1ED] p-2 text-xs text-[#9A4339]">{error}</p>}
      {sending?<p role="status" className="rounded-xl bg-[#E9DFD3] p-4 text-center text-xs">Saving your new recording securely…</p>:retry?<div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={()=>void submit(retry.blob,retry.duration)} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#171512] text-xs text-white"><RefreshCw className="size-4"/>Retry upload</button>
        <button type="button" onClick={()=>{setRetry(null);setError("");void clearRemoteTakeDraft(token);}} className="rounded-xl border border-[#C9B9AA] text-xs">Record again</button>
      </div>:recording?<div className="flex gap-2">
        {recorder.canPause&&<button type="button" className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border" onClick={recorder.status==="paused"?recorder.resume:recorder.pause}><Pause className="size-4"/>{recorder.status==="paused"?"Resume":"Pause"}</button>}
        <button type="button" onClick={()=>void finish()} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#171512] px-2 text-sm text-white"><Square className="size-4" fill="currentColor"/>{details.parts.filter(p=>!p.completed).length===1?"Save recording":"Save & next section"}</button>
      </div>:<button type="button" disabled={preparing||recorder.supported!==true} onClick={()=>void start()} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#171512] text-sm text-white disabled:opacity-40"><Mic className="size-4"/>{preparing?"Getting ready…":"Start recording"}</button>}
    </div>
  </main>;
}
