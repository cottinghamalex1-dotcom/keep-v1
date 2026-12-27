import { useEffect, useState } from "react";
import { LockKeyhole, Clock3, Check, PenLine } from "lucide-react";
import { editWindowActive, editWindowTime, ownerEditStatus, recipientEditAction, requestRecipientEdit, type EditStatus } from "@/lib/keep-recipient-edit";

const button="min-h-12 w-full rounded-xl border border-[#d8cfc3] px-4 py-2 text-sm font-medium disabled:opacity-50";
const primary=button+" bg-[#211e1b] text-[#faf7f1]";
export function KeepRecipientEditControl({keepId}:{keepId:string}){
  const [status,setStatus]=useState<EditStatus|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[reason,setReason]=useState(""),[open,setOpen]=useState(false);
  useEffect(()=>{
    let active=true;
    const refresh=()=>void ownerEditStatus(keepId).then(s=>{if(active){setStatus(s);setError("");}}).catch(()=>{if(active){setStatus(null);setError("Could not check edit permission. Refresh to try again.");}});
    refresh();window.addEventListener("focus",refresh);const timer=window.setInterval(refresh,30000);
    return()=>{active=false;window.removeEventListener("focus",refresh);clearInterval(timer);};
  },[keepId]);
  async function request(){
    setBusy(true);setError("");
    try{setStatus(await requestRecipientEdit(keepId,reason.trim()));setOpen(false);setReason("");}
    catch(e){setError(e instanceof Error?e.message:"Unable to send the request.");}
    finally{setBusy(false);}
  }
  return <section className="space-y-3 rounded-2xl border border-[#ded4c9] bg-[#f7f3ed] p-4 text-[#392f26]">
    <div className="flex items-center gap-2 text-sm font-medium"><LockKeyhole size={17}/> Recipient-controlled edits</div>
    {editWindowActive(status)?<>
      <p className="text-xs leading-5"><Check className="mr-1 inline size-4"/> Approved until {editWindowTime(status?.expiresAt)}. Save your digital changes before the deadline.</p>
      <a className={primary+" flex items-center justify-center gap-2"} href={"/?edit="+encodeURIComponent(keepId)+"&recipientEdit=1"}><PenLine size={16}/> Edit Keep</a>
    </>:status?.status==="pending"?<p role="status" className="text-xs leading-5"><Clock3 className="mr-1 inline size-4"/> Waiting for recipient approval. Your Keep remains unchanged. Refresh after they approve.</p>:status?.status==="needs_recipient"?<p className="text-xs leading-5">The recipient needs to verify their email from their physical Keep card first. Ask them to tap their card, then choose <strong>Protect your Keep</strong> after watching. They control future edit requests.</p>:status?.status==="production"?<p className="text-xs leading-5">Your Keep is in production. Recipient-approved edits become available after shipment.</p>:status?.status==="locked"||status?.status==="unlocked"?<>
      <p className="text-xs leading-5">Your gift is protected. Ask the recipient for a free 24-hour editing window. Their card and current Keep stay unchanged until you save.</p>
      {open?<form className="space-y-2" onSubmit={e=>{e.preventDefault();void request();}}>
        <label className="block text-xs font-medium" htmlFor={"reason-"+keepId}>What would you like to change?</label>
        <textarea id={"reason-"+keepId} required maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} placeholder="For example, replace one photo." className="min-h-24 w-full rounded-lg border border-[#d8cfc3] bg-white p-3 text-sm"/>
        <button className={primary} disabled={busy||!reason.trim()}>{busy?"Requesting…":"Request recipient approval"}</button>
        <button className={button} type="button" disabled={busy} onClick={()=>setOpen(false)}>Cancel</button>
      </form>:<button className={primary} onClick={()=>setOpen(true)}>Request an edit</button>}
    </>:status===null&&!error?<p className="text-xs">Checking permission…</p>:null}
    {error&&<p role="alert" className="text-xs leading-5 text-[#9b3529]">{error}</p>}
  </section>;
}

export function ProtectYourKeep({token,renew}:{token:string;renew?:()=>Promise<string>}){
  const [state,setState]=useState("loading"),[email,setEmail]=useState(""),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{let active=true;void (renew?renew():Promise.resolve(token)).then(fresh=>recipientEditAction(fresh,"recipient-edit-contact")).then(d=>{if(active)setState(d.status);}).catch(()=>{if(active)setState("unavailable");});return()=>{active=false;};},[token,renew]);
  if(!["needs_email","sent","verified"].includes(state))return null;
  if(state==="verified")return <p className="mt-4 text-center text-xs text-[#796957]"><LockKeyhole className="mr-1 inline size-3.5"/> You control future edits to your Keep.</p>;
  if(state==="sent")return <p role="status" className="mt-4 text-center text-xs leading-5 text-[#796957]">Check your inbox to confirm your email. Your Keep stays protected.</p>;
  return <section className="mt-4 rounded-xl border border-[#ded4c9] p-4 text-[#392f26]">
    <button type="button" className="flex w-full items-center justify-center gap-2 text-sm font-medium" onClick={()=>setOpen(!open)}><LockKeyhole size={16}/> Protect your Keep</button>
    {open&&<form className="mt-3 space-y-3" onSubmit={async e=>{e.preventDefault();setBusy(true);setError("");try{setState((await recipientEditAction(renew?await renew():token,"recipient-edit-contact",{email})).status);}catch(e){setError(e instanceof Error?e.message:"Please try again.");}finally{setBusy(false);}}}>
      <p className="text-xs leading-5">Your Keep is yours. Verify your email so you can approve or decline any future edits. We won't change your gift without your approval.</p>
      <label className="block text-xs" htmlFor="recipient-protection-email">Your email address</label>
      <input id="recipient-protection-email" type="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} className="w-full rounded-lg border border-[#d8cfc3] bg-white p-3 text-sm" autoComplete="email"/>
      <button disabled={busy} className={primary}>{busy?"Sending…":"Send verification email"}</button>
      {error&&<p role="alert" className="text-xs text-[#9b3529]">{error}</p>}
    </form>}
  </section>;
}

export function RecipientEditDecision({mode}:{mode:"verify"|"request"}){
  const [token,setToken]=useState(""),[result,setResult]=useState<{status:string;reason?:string;recipient?:string;expiresAt?:string}>({status:"loading"}),[busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{
    const secret=window.location.hash.slice(1);
    if(!/^[a-f0-9]{64}$/.test(secret)){setResult({status:"invalid"});return;}
    setToken(secret);
    if(mode==="verify"){setResult({status:"verify"});return;}
    let active=true;void recipientEditAction(secret,"recipient-edit-decision",{decision:"review"}).then(r=>{if(active)setResult(r);}).catch(()=>{if(active)setResult({status:"failed"});});
    return()=>{active=false;};
  },[mode]);
  async function decide(decision:string){
    setBusy(true);setError("");
    try{const r=await recipientEditAction(token,"recipient-edit-decision",{decision});setResult(r);if(r.status!=="invalid")window.history.replaceState(null,"",window.location.pathname+window.location.search);}
    catch(e){setError(e instanceof Error?e.message:"Try again.");}finally{setBusy(false);}
  }
  const heading=result.status==="review"?"A request to update your Keep":result.status==="verify"?"Your Keep. Your choice.":result.status==="approved"?"Editing approved":result.status==="declined"?"Request declined":result.status==="verified"?"Your Keep is protected":result.status==="loading"?"Opening your request…":"This link is no longer available";
  return <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-5 px-7 py-12 text-[#302821]">
    <span className="keep-wordmark">Keep</span><LockKeyhole size={32} strokeWidth={1.3}/><h1 className="font-display text-4xl">{heading}</h1>
    {result.status==="review"&&<><p className="text-sm leading-6">The creator would like to update your Keep{result.recipient?" for "+result.recipient:""}. You decide whether to give them 24 hours to save digital changes.</p><div className="rounded-xl border border-[#ded4c9] bg-[#f7f3ed] p-4 text-sm"><span className="block text-xs font-medium">Requested change</span><p className="mt-2 whitespace-pre-wrap break-words">{result.reason}</p></div><p className="text-xs leading-5">No change to your physical card. If you decline, the original Keep stays exactly as it is.</p><button disabled={busy} className={primary} onClick={()=>void decide("approve")}>Approve 24-hour editing window</button><button disabled={busy} className={button} onClick={()=>void decide("decline")}>Decline request</button></>}
    {result.status==="verify"&&<><p className="text-sm leading-6">Confirm your email so you can decide whether to allow future edits. This does not give the creator permission to change anything.</p><button disabled={busy} className={primary} onClick={()=>void decide("verify")}>Confirm my email</button></>}
    {result.status==="approved"&&<p className="text-sm leading-6">The creator can save changes until {editWindowTime(result.expiresAt)}. You’ll get an email when a new version is saved. Your existing card still works.</p>}
    {result.status==="declined"&&<p className="text-sm leading-6">Your Keep stays exactly as it is.</p>}
    {result.status==="verified"&&<p className="text-sm leading-6">You’ll receive a private email whenever the creator requests edits.</p>}
    {["invalid","failed"].includes(result.status)&&<p className="text-sm leading-6">This link may have expired or already been used. Ask for a fresh request, or tap your card to set up your email again.</p>}
    {error&&<p role="alert" className="text-sm text-[#9b3529]">{error}</p>}
    <p className="mt-4 text-xs text-[#796957]">Some things are worth keeping.</p>
  </main>;
}
