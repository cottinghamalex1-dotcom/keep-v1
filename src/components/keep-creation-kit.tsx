import {useEffect,useRef,useState} from "react";
import type { KeepSession } from "@/lib/keep-cloud";

const sandbox="https://fypbcagmxsxghsuurpeg.supabase.co";
const origin="https://keep-v1-git-keep-launch-qa-app-keep23.vercel.app";
const key="sb_publishable_G8YT9GP-7dNJ_md8WVwTKg_QJwJqOPF";

export function kitUiEnabled(){
 return typeof window!=="undefined" && window.location.origin===origin &&
   import.meta.env.VITE_KEEP_QA_CREATION_KIT_UI==="true";
}

function kitRequest(session:KeepSession,body:object,signal:AbortSignal){
 if(!kitUiEnabled())throw Error("Creation Kit unavailable.");
 let issuer="";
 try{const encoded=session.access_token.split(".")[1];issuer=JSON.parse(atob(encoded.replace(/-/g,"+").replace(/_/g,"/"))).iss;}catch{/* Refuse non-sandbox sessions. */}
 if(issuer!==sandbox+"/auth/v1")throw Error("Sign into the sandbox to open your Creation Kit.");
 return fetch(sandbox+"/functions/v1/keep-qa-creation-kit",{method:"POST",redirect:"error",cache:"no-store",signal,
  headers:{apikey:key,Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify(body)});
}

export async function kitAvailable(session:KeepSession,sessionId?:string,signal=AbortSignal.timeout(4500)){
 if(!kitUiEnabled())return false;
 try{
   const r=await kitRequest(session,{action:"availability",...(sessionId?{sessionId}:{})},signal);
   return r.ok&&(await r.json()).available===true;
 }catch{return false;}
}

export function KeepCreationKit({session,sessionId,confirmed=false}:{session:KeepSession;sessionId?:string;confirmed?:boolean}){
 const [available,setAvailable]=useState(confirmed);
 const [pending,setPending]=useState(false);
 const [error,setError]=useState("");
 const eventId=useRef<string|null>(null);
 const section=useRef<HTMLElement|null>(null);
 useEffect(()=>{
   if(confirmed){setAvailable(true);return;}
   setAvailable(false);
   const controller=new AbortController();
   const timeout=setTimeout(()=>controller.abort(),5000);
   void kitAvailable(session,sessionId,controller.signal).then(result=>{
     if(!controller.signal.aborted)setAvailable(result);
   }).finally(()=>clearTimeout(timeout));
   return ()=>{controller.abort();clearTimeout(timeout);};
 },[session.access_token,sessionId,confirmed]);
 useEffect(()=>{
   if(available&&window.location.hash==="#creation-kit")section.current?.scrollIntoView({block:"nearest"});
 },[available]);
 if(!available||!kitUiEnabled())return null;
 const download=async()=>{
   if(pending)return;
   setPending(true);setError("");
   try{
      const id=eventId.current??(eventId.current=crypto.randomUUID());
      const r=await kitRequest(session,{action:"download",eventId:id,...(sessionId?{sessionId}:{})},AbortSignal.timeout(15000));
      if(!r.ok||r.headers.get("Content-Type")?.split(";")[0]!=="application/pdf")throw Error("The kit couldn’t be opened. Your Keep is still available.");
      const file=await r.blob();
      const objectUrl=URL.createObjectURL(file);
      const link=document.createElement("a");
      link.href=objectUrl;link.download="The Keep Creation Kit.pdf";
      document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(objectUrl),30000);
      eventId.current=null;
   }catch(cause){setError(cause instanceof Error?cause.message:"The kit couldn’t be opened.");}
   finally{setPending(false);}
 };
 return <section ref={section} id="creation-kit" aria-labelledby="creation-kit-title"
   className="rounded-[18px] border border-[#ded5c9] bg-[#fffdf9] p-5 text-[#302821]">
    <p className="text-xs uppercase tracking-wider text-[#705a44]">Optional · Included with your Keep</p>
    <h2 id="creation-kit-title" className="mt-1 font-display text-2xl">The Keep Creation Kit</h2>
    <p className="mt-2 text-sm leading-6 text-[#6e6256]">Memory prompts, questions, ideas for revealing your Keep, and a final-review checklist. Use it now or come back for it anytime.</p>
    <button type="button" onClick={()=>void download()} disabled={pending} className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">{pending?"Opening your kit…":"Download the Creation Kit (PDF)"}</button>
    {error&&<p role="alert" className="mt-1 text-sm text-[#8c443a]">{error}</p>}
 </section>;
}
