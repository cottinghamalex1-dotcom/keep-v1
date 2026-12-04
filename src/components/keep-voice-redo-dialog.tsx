import { useEffect, useState } from "react";
import { Check, Clipboard, MessageCircle, RefreshCw } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { redoMessage, redoStatus, type RedoStatus } from "@/lib/keep-voice-redo";

export function KeepVoiceRedoDialog({ keepId, recipient, applied, onClose, onRequest, onRefresh }:{
  keepId:string; recipient:string; applied:Record<string,string>; onClose:()=>void;
  onRequest:(id:string)=>Promise<{url:string;id:string}>; onRefresh:()=>Promise<void>;
}) {
  const [status,setStatus]=useState<RedoStatus|null>(null);
  const [links,setLinks]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  useEffect(()=>{
    let alive=true;
    const refresh=()=>void redoStatus(keepId).then(r=>{if(alive)setStatus(r);}).catch(e=>{if(alive)setError(e.message);});
    refresh();
    const timer=window.setInterval(refresh,12000);
    window.addEventListener("focus",refresh);
    return()=>{alive=false;window.clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[keepId]);
  const request=async(id:string)=>{
    setBusy(id);setError("");setNotice("");
    try {
      const link=await onRequest(id);
      setLinks(old=>({...old,[id]:link.url}));
      setStatus(await redoStatus(keepId));
    } catch(e){setError(e instanceof Error?e.message:"Couldn't prepare the link.");}
    finally{setBusy("");}
  };
  const refresh=async()=>{
    setBusy("refresh");setError("");
    try { await onRefresh();setStatus(await redoStatus(keepId)); }
    catch(e){setError(e instanceof Error?e.message:"Couldn't check the recordings.");}
    finally{setBusy("");}
  };
  return <Dialog open onOpenChange={open=>{if(!open&&!busy)onClose();}}>
    <DialogContent className="max-h-[90dvh] w-[92vw] max-w-md overflow-y-auto rounded-2xl border-[#51463E] bg-[#26231F] p-5 text-[#F8F3EC]">
      <DialogTitle className="pr-6 font-display text-2xl font-normal">Check remote recordings</DialogTitle>
      <DialogDescription className="text-xs leading-relaxed text-[#C8BDB2]">Not quite right? Send a contributor a private link to record their existing words again. Their photos and everyone else's recordings stay safe.</DialogDescription>
      {!status&&!error&&<p role="status" className="text-xs">Checking recordings…</p>}
      {status?.people.length===0&&<p className="text-xs text-[#C8BDB2]">No saved remote contributor recordings are available yet.</p>}
      {status?.people.map(person=>{
        const row=status.requests.find(r=>r.contributorId===person.id);
        const imported=row&&applied[person.id]===row.id;
        const pending=row&&!row.completed&&Date.parse(row.expiresAt)>Date.now();
        const message=links[person.id] ? redoMessage(person.name,recipient,links[person.id]!) : "";
        return <div key={person.id} className="space-y-2 rounded-xl border border-[#51463E] p-3">
          <div className="flex items-center justify-between gap-2"><strong className="text-sm">{person.name}</strong>
            <span className="text-[11px] text-[#C8BDB2]">{imported?<span className="flex items-center gap-1"><Check className="size-3"/> Updated</span>:row?.completed?"New recording ready":pending?`Awaiting recording · ${row.count}/${row.total}`:row?"Link expired":"Original saved"}</span>
          </div>
          {message && !row?.completed ? <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={()=>{window.location.href="sms:&body="+encodeURIComponent(message);}} className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-[#E8DFD2] px-2 text-xs font-semibold text-[#231D17]"><MessageCircle className="size-4"/> Text link</button>
            <button type="button" onClick={()=>void navigator.clipboard.writeText(message).then(()=>setNotice("Message and private link copied.")).catch(()=>setError("Could not copy. Use Text link."))} className="keep-studio-secondary-action justify-center"><Clipboard className="size-4"/> Copy</button>
          </div> : <button type="button" disabled={!!busy} onClick={()=>void request(person.id)} className="keep-studio-secondary-action w-full justify-center disabled:opacity-40">
            {busy===person.id?"Preparing private link…":pending?"Create a new text link":row?.completed&&!imported?"Request a different recording":"Request new recording"}
          </button>}
          {pending&&!message&&<p className="text-[10px] text-[#BDB3AA]">Creating a new link replaces the previous link.</p>}
        </div>;
      })}
      {error&&<p role="alert" className="text-xs text-[#F2B9A5]">{error}</p>}{notice&&<p role="status" className="text-xs text-[#C8BDB2]">{notice}</p>}
      <button type="button" disabled={!!busy} onClick={()=>void refresh()} className="keep-studio-secondary-action w-full justify-center"><RefreshCw className="size-4"/> {busy==="refresh"?"Checking…":"Refresh recordings"}</button>
      <p className="text-[11px] leading-relaxed text-[#BDB3AA]">Their original recordings remain in the Keep until the new ones have all saved. Keep will automatically import the replacement when the editor is open or reopened, and re-sync captions.</p>
    </DialogContent>
  </Dialog>;
}
