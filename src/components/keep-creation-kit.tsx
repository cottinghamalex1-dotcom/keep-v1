import {useEffect,useRef,useState} from "react";
import type { KeepSession } from "@/lib/keep-cloud";

const sandbox="https://fypbcagmxsxghsuurpeg.supabase.co";
const origin="https://keep-v1-git-keep-launch-qa-app-keep23.vercel.app";
const key="sb_publishable_G8YT9GP-7dNJ_md8WVwTKg_QJwJqOPF";
const sections=[
 {key:"memories",title:"Memory prompts",page:2},
 {key:"ingredients",title:"Questions and ideas",page:3},
 {key:"reveal",title:"Make the reveal yours",page:4},
 {key:"review",title:"Final-review checklist",page:5},
] as const;
type KitSection=typeof sections[number];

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
 const eventIds=useRef<Record<string,string>>({});
 const [sectionPreview,setSectionPreview]=useState<{url:string;title:string;page:number}|null>(null);
 useEffect(()=>{
   if(!sectionPreview)return;
   return()=>URL.revokeObjectURL(sectionPreview.url);
 },[sectionPreview?.url]);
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
 const download=async(selected?:KitSection)=>{
   if(pending)return;
   setPending(true);setError("");
   try{
      const metricKey=selected?.key??"download";
      const id=eventIds.current[metricKey]??(eventIds.current[metricKey]=crypto.randomUUID());
      const r=await kitRequest(session,{action:"download",eventId:id,...(selected?{section:selected.key}:{}),...(sessionId?{sessionId}:{})},AbortSignal.timeout(15000));
      if(!r.ok||r.headers.get("Content-Type")?.split(";")[0]!=="application/pdf")throw Error("The kit couldn’t be opened. Your Keep is still available.");
      const file=await r.blob();
      const objectUrl=URL.createObjectURL(file);
      if(selected)setSectionPreview({url:objectUrl,title:selected.title,page:selected.page});
      else {
        const link=document.createElement("a");
        link.href=objectUrl;link.download="The Keep Creation Kit.pdf";
        document.body.append(link);link.click();link.remove();
        setTimeout(()=>URL.revokeObjectURL(objectUrl),30000);
      }
      delete eventIds.current[metricKey];
   }catch(cause){setError(cause instanceof Error?cause.message:"The kit couldn’t be opened.");}
   finally{setPending(false);}
 };
 return <section ref={section} id="creation-kit" aria-labelledby="creation-kit-title"
   className="rounded-[18px] border border-[#ded5c9] bg-[#fffdf9] p-5 text-[#302821]">
    <p className="text-xs uppercase tracking-wider text-[#705a44]">Optional · Included with your Keep</p>
    <h2 id="creation-kit-title" className="mt-1 font-display text-2xl">The Keep Creation Kit</h2>
    <p className="mt-2 text-sm leading-6 text-[#6e6256]">Memory prompts, questions, ideas for revealing your Keep, and a final-review checklist. Use it now or come back for it anytime.</p>
    <button type="button" onClick={()=>void download()} disabled={pending} className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">{pending?"Opening your kit…":"Download the Creation Kit (PDF)"}</button>
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer">Go to a section in the PDF</summary>
      <ul className="mt-1 flex flex-wrap gap-x-4">
        {sections.map(item=><li key={item.key}><button type="button" disabled={pending} onClick={()=>void download(item)} className="min-h-11 underline underline-offset-4">{item.title}</button></li>)}
      </ul>
    </details>
    {sectionPreview&&<div className="mt-3">
      <div className="flex items-center justify-between gap-2"><p className="text-sm font-semibold">{sectionPreview.title}</p><button type="button" className="min-h-11 text-sm underline" onClick={()=>setSectionPreview(null)}>Close preview</button></div>
      <p className="mb-2 text-xs">If your PDF viewer opens on the cover, go to page {sectionPreview.page}.</p>
      <iframe title={sectionPreview.title+" in The Keep Creation Kit PDF"} className="h-[55dvh] w-full rounded border" src={sectionPreview.url+"#page="+sectionPreview.page}/>
    </div>}
    {error&&<p role="alert" className="mt-1 text-sm text-[#8c443a]">{error}</p>}
 </section>;
}
