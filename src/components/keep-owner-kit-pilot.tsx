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

export function KeepOwnerKitPilot({session}:{session:KeepSession}){
 const token=session.access_token;
 const [availableFor,setAvailableFor]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 useEffect(()=>{
  const abort=new AbortController();setAvailableFor("");setError("");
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
 useEffect(()=>{
   if(availableFor===token&&window.location.hash==="#creation-kit")document.getElementById("creation-kit")?.scrollIntoView({block:"nearest"});
 },[availableFor,token]);
 if(availableFor!==token || !token)return null;
 const open=async ()=>{
  if(busy)return;
  setBusy(true);setError("");
  try{
   const response=await pilotRequest(token,"download",AbortSignal.timeout(12000));
   if(!response.ok||response.headers.get("content-type")?.split(";")[0]!=="application/pdf")throw Error("This Kit could not be opened. Sign in to your owner account and try again.");
   const url=URL.createObjectURL(await response.blob());
   const link=document.createElement("a");link.href=url;link.download="The Keep Creation Kit.pdf";
   document.body.append(link);link.click();link.remove();
   setTimeout(()=>URL.revokeObjectURL(url),30000);
  }catch(cause){setError(cause instanceof Error?cause.message:"Could not open the Creation Kit.");}
  finally{setBusy(false);}
 };
 return <section id="creation-kit" aria-labelledby="creation-kit-title" className="relative isolate rounded-[22px] border border-[#8B765F] bg-[radial-gradient(ellipse_at_top_right,rgba(179,149,111,.18),transparent_65%),linear-gradient(135deg,#171613,#24201C_65%,#30281F)] p-4 text-[#FFFAF3] shadow-[0_12px_32px_rgba(42,32,22,.15)] before:pointer-events-none before:absolute before:inset-[6px] before:rounded-[16px] before:border before:border-white/15 before:content-[''] sm:p-6">
  <p className="text-[10px] font-medium uppercase tracking-[.15em] text-[#C1AC94]">Private owner test</p>
  <h2 id="creation-kit-title" className="mt-1 font-display text-[29px] font-normal leading-tight tracking-[-.03em]">The Keep Creation Kit</h2>
  <p className="mt-2 text-sm leading-6 text-[#E2D2BF]">Memory prompts, questions, ideas for revealing your Keep, and a final-review checklist. Use this test copy without placing an order.</p>
  <button type="button" onClick={()=>void open()} disabled={busy} className="mt-4 inline-flex min-h-11 max-w-full items-center rounded-full border border-[#D8C5AE] bg-[#F5EADD] px-5 py-2 text-left text-sm font-bold shadow-[0_3px_8px_rgba(0,0,0,.22)] leading-snug text-[#30281F] transition-colors hover:bg-[#FFFAF3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E2D2BF] disabled:opacity-70">Download the Creation Kit (PDF)</button>
  {error&&<p className="mt-2 text-sm text-[#FFC4B3]" role="alert">{error}</p>}
 </section>;
}
