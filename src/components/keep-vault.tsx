import { useEffect, useState } from "react";
import { ArrowRight, Gift, Heart, LockKeyhole, Share2, Play } from "lucide-react";
import type { KeepSession } from "@/lib/keep-cloud";
import { beginVaultSave, VAULT_PATH, clearVaultCard, listVault, pendingVaultCard, saveVaultCard, vaultViewingLink, type VaultItem } from "@/lib/keep-vault";

export function SaveToKeepVault({token,renew}:{token:string;renew?:()=>Promise<string>}){
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 return <div>
  <button type="button" className="keep-completion-replay keep-completion-replay--secondary !w-full" disabled={busy} onClick={async()=>{setBusy(true);setError("");try{beginVaultSave(renew?await renew():token);}catch{setError("We couldn’t open your vault. Tap your card again and try again.");}finally{setBusy(false);}}}>
   <span className="keep-completion-replay__mark" aria-hidden="true"><LockKeyhole size={18} strokeWidth={1.5}/></span>
   <span className="keep-completion-replay__label">Add to my private vault</span>
   <ArrowRight size={18} strokeWidth={1.5} aria-hidden="true"/>
  </button>
  {error&&<p role="alert" className="mt-2 text-center text-xs text-[#786553]">{error}</p>}
 </div>;
}

export function ReturnToKeepVault(){
 return <a href={VAULT_PATH} className="keep-completion-replay keep-completion-replay--secondary !w-full"><span className="keep-completion-replay__mark"><LockKeyhole size={18} strokeWidth={1.5}/></span><span className="keep-completion-replay__label">Back to my Keeps</span><ArrowRight size={18}/></a>;
}
export function KeepRecipientVault({session,onSignOut,embedded=false}:{session:KeepSession;onSignOut:()=>void;embedded?:boolean}){
 const [items,setItems]=useState<VaultItem[]>([]);
 const [offset,setOffset]=useState<number|null>(null);
 const [pending,setPending]=useState<string|null>(()=>pendingVaultCard());
 const [revision,setRevision]=useState(0);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [share,setShare]=useState<{id:string;url:string}|null>(null);
 useEffect(()=>{
  let current=true;
  setLoading(true);setError("");setItems([]);setOffset(null);setShare(null);
  void listVault(session).then(page=>{if(current){setItems(page.items);setOffset(page.nextOffset);}}).catch(e=>{if(current)setError(e.message);}).finally(()=>{if(current)setLoading(false);});
  return()=>{current=false;};
 },[session.user.id,revision]);
 async function save(){
  if(!pending||busy)return;
  setBusy("save");setError("");setNotice("");
  try{await saveVaultCard(pending,session);setPending(null);setNotice("Your Keep has been saved to your private vault.");setRevision(i=>i+1);}
  catch(e){setError(e instanceof Error?e.message:"Your Keep could not be saved.");}
  finally{setBusy("");}
 }
 async function loadMore(){
  if(offset===null||busy)return;setBusy("more");setError("");
  try{const page=await listVault(session,offset);setItems(old=>[...old,...page.items.filter(item=>!old.some(i=>i.id===item.id))]);setOffset(page.nextOffset);}
  catch(e){setError(e instanceof Error?e.message:"Your vault could not load.");}
  finally{setBusy("");}
 }
 async function open(item:VaultItem,action:"open"|"share"){
  if(busy)return;setBusy(item.id);setError("");setNotice("");setShare(null);
  try{
   const request=vaultViewingLink(item.id,session,action);
   void request.catch(()=>{});
   if(action==="open"){window.location.assign(await request);return;}
   let copied=false;
   if(typeof ClipboardItem!=="undefined"&&typeof navigator.clipboard?.write==="function"){
    try{await navigator.clipboard.write([new ClipboardItem({"text/plain":request.then(url=>new Blob([url],{type:"text/plain"}))})]);copied=true;}catch{/* manual fallback */}
   }
   const url=await request;
   if(!copied)try{await navigator.clipboard.writeText(url);copied=true;}catch{/* manual fallback */}
   if(copied)setNotice("Copied. This viewing link expires in 10 minutes.");
   else setShare({id:item.id,url});
  }catch(e){setError(e instanceof Error?e.message:"Your Keep could not open.");}
  finally{setBusy("");}
 }
 return <section aria-label="Keeps received" className="mx-auto max-w-[850px] space-y-6 pb-8">
  {!embedded&&<div className="keep-creations-frame relative isolate overflow-hidden rounded-[24px] p-6 text-[#FCF7EF] sm:p-8">
   <div className="relative z-10 flex items-center justify-between">
    <p className="text-[10px] font-medium uppercase tracking-[.2em] text-[#CFB99E]">Your personal collection</p>
    <LockKeyhole size={20} strokeWidth={1.4} className="text-[#E2CEB6]" aria-hidden="true"/>
   </div>
   <h1 id="keep-vault-heading" className="relative z-10 mt-6 font-display text-[clamp(39px,9vw,53px)] leading-[1.08] tracking-[-.045em]">Your private <span className="italic text-[#E4D1BA]">vault.</span></h1>
   <p className="relative z-10 mt-4 max-w-sm text-[14px] leading-6 text-[#D2C6B9]">Every Keep you've received, saved in one place. Return to the voices and moments that mean the most.</p>
   <p className="relative z-10 mt-6 border-t border-[#CBB59A]/25 pt-4 text-xs text-[#CFB99E]">Only available through your signed-in account.</p>
  </div>}
  {pending&&<div className="rounded-[18px] border border-[#C6B29A] bg-[#FFFDF9] p-5">
   <h2 className="font-display text-2xl">Save this Keep?</h2>
   <p className="mt-2 break-words text-sm leading-6 text-[#6E6256]">Save the gift you just opened to {session.user.email||"your account"}. Only save a Keep intended for you. If you confirmed your account in another browser or your save window ends, tap your physical card again. You won’t need to register again.</p>
   <button disabled={!!busy} className="mt-4 flex min-h-12 w-full items-center justify-between rounded-xl bg-[#29241F] px-4 text-sm font-medium text-[#FFF8EB]" onClick={()=>void save()}>{busy==="save"?"Saving…":"Save to my vault"} <LockKeyhole size={17}/></button>
   <button type="button" disabled={!!busy} className="mt-2 min-h-11 w-full text-center text-xs underline" onClick={()=>{clearVaultCard();setPending(null);setError("");}}>Not now</button>
  </div>}
  {notice&&<p role="status" className="rounded-xl bg-[#EEE7DC] px-4 py-3 text-sm">{notice}</p>}
  {error&&<div role="alert" className="rounded-xl border border-[#D8C4B0] px-4 py-3 text-sm leading-6">{error}<button type="button" className="ml-3 underline" onClick={()=>setRevision(i=>i+1)}>Refresh vault</button></div>}
  <h2 className="font-display text-[30px] tracking-tight">Keeps you've received</h2>
  {loading?<p role="status" className="text-sm text-muted-foreground">Opening your private vault…</p>:!items.length&&!error?<div className="rounded-[20px] border border-[#E0D4C7] bg-[#FFFCF8] p-7 text-center">
   <Heart size={28} strokeWidth={1.4} className="mx-auto mb-3 text-[#92765C]"/>
   <h3 className="font-display text-2xl">Room for everything that matters.</h3>
   <p className="mt-3 text-sm leading-6 text-muted-foreground">Tap a physical Keep card, then choose Add to my private vault to save it here.</p>
  </div>:<div className="space-y-3">
   {items.map(item=><article key={item.id} className="overflow-hidden rounded-[18px] border border-[#DFD7CD] bg-[#FFFDF9] shadow-sm">
    {item.unavailable?<p className="p-5 text-sm text-muted-foreground">This Keep is no longer available. Contact the creator or Keep support.</p>:<>
     <div className="flex gap-4 p-4 sm:p-5">
      <div className="relative grid h-28 w-[84px] shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-[#E8E0D5]">
       <Gift size={25} className="absolute text-[#92765C]"/>
       {item.coverUrl?<img src={item.coverUrl} alt="" referrerPolicy="no-referrer" className="relative h-full w-full object-cover" onError={e=>{e.currentTarget.style.display="none";}}/>:null}
      </div>
      <div className="min-w-0 pt-2"><h3 className="break-words font-display text-[27px] leading-tight">A Keep for {item.recipientName||"you"}</h3>
       {item.senderName&&<p className="mt-1 break-words text-sm text-[#796957]">From {item.senderName}</p>}
       {item.occasion&&<p className="mt-1 text-xs text-[#796957]">{item.occasion}</p>}
       <p className="mt-2 text-[11px] text-muted-foreground">Saved {new Date(item.savedAt).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"})}</p>
      </div>
     </div>
     <div className="grid gap-2 px-4 pb-4 sm:grid-cols-2">
      <button type="button" disabled={!!busy} onClick={()=>void open(item,"open")} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#29241F] px-3 text-sm text-[#FFF8EB]"><Play size={15}/> Experience Keep</button>
      <button type="button" disabled={!!busy} onClick={()=>void open(item,"share")} className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#D8C9B7] px-3 text-xs"><Share2 size={15}/> Share for 10 minutes</button>
      {share?.id===item.id&&<label className="text-xs sm:col-span-2">Copy this temporary link (expires in 10 minutes)<input readOnly onFocus={e=>e.target.select()} value={share.url} className="mt-2 w-full rounded-lg border border-border p-2"/></label>}
     </div>
    </>}
   </article>)}
  </div>}
  {offset!==null&&<button type="button" disabled={!!busy} className="min-h-11 w-full rounded-xl border border-border text-sm" onClick={()=>void loadMore()}>Load more Keeps</button>}
  {!embedded&&<><div className="rounded-[20px] border border-[#E0D4C7] bg-[#F5EFE7] p-6 text-center">
   <h2 className="font-display text-2xl">Want to create a Keep for someone else?</h2>
   <a href="/shop" className="mt-4 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#29241F] px-4 text-sm font-medium text-[#FFF8EB]">Create a Keep <ArrowRight size={17}/></a>
  </div>
  <button type="button" className="min-h-11 w-full text-xs underline" onClick={()=>{clearVaultCard();onSignOut();}}>Sign out</button></>}
 </section>;
}
