import {useEffect,useState} from "react";
import type {KeepSession} from "@/lib/keep-cloud";

const appOrigin="https://app.mykeepcard.com";
const api="https://lwkzhpwugtosbidxvdcr.supabase.co";
const publicKey="sb_publishable_K8_SWJByLhV78h7gY4NySw_4sgjEVTi";
function pilotRequest(token:string,action:"availability"|"download",signal:AbortSignal){
 if(typeof window==="undefined"||window.location.origin!==appOrigin)throw Error("Kit not available.");
 let issuer:string|undefined;
 try{
   const value=token.split(".")[1];
   if(value)issuer=JSON.parse(atob(value.replace(/-/g,"+").replace(/_/g,"/"))).iss;
 }catch{/* Never forward an unrecognized session. */}
 if(issuer!==api+"/auth/v1")throw Error("Kit not available.");
 return fetch(api+"/functions/v1/keep-owner-kit-pilot",{method:"POST",redirect:"error",cache:"no-store",signal,
   headers:{apikey:publicKey,Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({action})});
}
const sections=[{name:"Memory prompts",page:2},{name:"Questions and ideas",page:3},{name:"Make the reveal yours",page:4},{name:"Final-review checklist",page:5}] as const;

export function KeepOwnerKitPilot({session}:{session:KeepSession}){
 const token=session.access_token;
 const [availableFor,setAvailableFor]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [preview,setPreview]=useState<{url:string;page:number;title:string}|null>(null);
 useEffect(()=>{
  const abort=new AbortController();setAvailableFor("");setPreview(null);setError("");
  const timer=setTimeout(()=>abort.abort(),9000);
  void (async()=>{
   try{
    const response=await pilotRequest(token,"availability",abort.signal);
    if(response.ok&&(await response.json()).available===true&&!abort.signal.aborted)setAvailableFor(token);
   }catch{/* Hide pilot for unavailable, signed-out, or non-owner accounts. */}
   finally{clearTimeout(timer);}
  })();
  return()=>{abort.abort();clearTimeout(timer);};
 },[token]);
 useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.url);},[preview?.url]);
 useEffect(()=>{
   if(availableFor===token&&window.location.hash==="#creation-kit")document.getElementById("creation-kit")?.scrollIntoView({block:"nearest"});
 },[availableFor,token]);
 if(availableFor!==token || !token)return null;
 const open=async (section?:typeof sections[number])=>{
  if(busy)return;
  setBusy(true);setError("");
  try{
   const response=await pilotRequest(token,"download",AbortSignal.timeout(12000));
   if(!response.ok||response.headers.get("content-type")?.split(";")[0]!=="application/pdf")throw Error("This Kit could not be opened. Sign in to your owner account and try again.");
   const url=URL.createObjectURL(await response.blob());
   if(section)setPreview({url,page:section.page,title:section.name});
   else {
    const link=document.createElement("a");link.href=url;link.download="The Keep Creation Kit.pdf";
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
   }
  }catch(cause){setError(cause instanceof Error?cause.message:"Could not open the Creation Kit.");}
  finally{setBusy(false);}
 };
 return <section id="creation-kit" aria-labelledby="creation-kit-title" className="rounded-[18px] border border-[#ded5c9] bg-[#fffdf9] p-5 text-[#302821]">
  <p className="text-xs uppercase tracking-wider text-[#705a44]">Private owner test</p>
  <h2 id="creation-kit-title" className="mt-1 font-display text-2xl">The Keep Creation Kit</h2>
  <p className="mt-2 text-sm leading-6 text-[#6e6256]">Memory prompts, questions, ideas for revealing your Keep, and a final-review checklist. Use this test copy without placing an order.</p>
  <button type="button" onClick={()=>void open()} disabled={busy} className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">Download the Creation Kit (PDF)</button>
  <details className="mt-2 text-sm"><summary className="cursor-pointer">Go to a section in the PDF</summary>
   <ul className="flex flex-wrap gap-x-4">{sections.map(section=><li key={section.page}><button type="button" className="min-h-11 underline" disabled={busy} onClick={()=>void open(section)}>{section.name}</button></li>)}</ul>
  </details>
  {preview&&<div className="mt-3"><p className="text-sm font-semibold">{preview.title}</p><button type="button" className="min-h-11 text-sm underline" onClick={()=>setPreview(null)}>Close preview</button>
    <p className="mb-2 text-xs">If your viewer opens on the cover, go to page {preview.page}.</p>
    <iframe className="h-[55dvh] w-full rounded border" title={preview.title+" in The Keep Creation Kit PDF"} src={preview.url+"#page="+preview.page}/>
  </div>}
  {error&&<p className="mt-2 text-sm text-[#8c443a]" role="alert">{error}</p>}
 </section>;
}
