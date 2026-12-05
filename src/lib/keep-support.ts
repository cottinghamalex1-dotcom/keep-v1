import { keepCommerceRequest, type SupportTicket } from "@/lib/keep-commerce-client";
import type { KeepSession } from "@/lib/keep-cloud";
const endpoint="https://lwkzhpwugtosbidxvdcr.supabase.co";
const key="sb_publishable_K8_SWJByLhV78h7gY4NySw_4sgjEVTi";
export type SupportMessage={id:string;sender:"customer"|"support";body:string;created_at:string;channel?:"web"|"email";email_verified?:boolean|null};
export type Thread={ticket:SupportTicket;messages:SupportMessage[]};
export type GuestAccess={id:string;guest_key:string};
export type Source="app"|"website";
async function rpc<T>(name:string,body:object,session?:KeepSession|null):Promise<T>{
 const path="/rest/v1/rpc/"+name;
 if(session)return keepCommerceRequest<T>(path,session,{method:"POST",body:JSON.stringify(body)});
 const res=await fetch(endpoint+path,{method:"POST",headers:{apikey:key,"Content-Type":"application/json"},body:JSON.stringify(body)});
 if(!res.ok){const e=await res.json().catch(()=>null);throw Error(e?.message||"Could not reach support.");}return res.json() as Promise<T>;
}
export const supportThread=(id:string,session?:KeepSession|null,guestKey?:string,body?:string,admin=false)=>rpc<Thread>("keep_support_thread",{p_id:id,p_guest_key:guestKey??null,p_body:body??null,p_as_support:admin},session);
export const startGuest=(name:string,email:string,subject:string,body:string,source:Source)=>rpc<GuestAccess>("keep_support_guest_start",{p_name:name,p_email:email,p_subject:subject,p_body:body,p_source:source});
export const sortTickets=(tickets:SupportTicket[])=>[...tickets].sort((a,b)=>(b.last_message_at||b.created_at).localeCompare(a.last_message_at||a.created_at));
export const sourceLabel=(t:SupportTicket)=>t.source==="email"?"Email · Direct inquiry":(t.source==="website"?"Website":t.keep_id?"Keep app · Linked Keep":"Keep app")+(t.email_handoff_at?" · Email":"");
export const needsReply=(t:SupportTicket)=>t.status!=="resolved"&&t.last_sender!=="support";
export const statusLabel=(t:SupportTicket)=>t.status==="resolved"?"Resolved":t.last_sender==="support"?"Awaiting customer":t.status==="in_progress"?"In progress":"Needs reply";
export function readGuest():GuestAccess[]{try{const x=JSON.parse(localStorage.getItem("keep-support-access-v1")||"[]");return Array.isArray(x)?x.filter(a=>typeof a?.id==="string"&&typeof a?.guest_key==="string").slice(0,30):[];}catch{return [];}}
export function rememberGuest(a:GuestAccess){try{localStorage.setItem("keep-support-access-v1",JSON.stringify([a,...readGuest().filter(x=>x.id!==a.id)].slice(0,30)));return true;}catch{return false;}}
