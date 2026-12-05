import type {Thread,SupportMessage} from "@/lib/keep-support";
import {useEffect,useRef} from "react";
import "./keep-support.css";
export function KeepSupportThread({thread,admin=false}:{thread:Thread;admin?:boolean}){
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{ref.current?.scrollIntoView?.({block:"nearest"});},[thread.ticket.id,thread.messages.length]);
 const t=thread.ticket;
 const rows:SupportMessage[]=[{id:t.id,sender:"customer",body:t.description,created_at:t.created_at,channel:t.source==="email"?"email":"web",email_verified:t.source==="email"?false:null},...(t.admin_notes?[{id:"legacy-note",sender:"support",body:t.admin_notes,created_at:t.created_at}]:[]),...thread.messages];
 return <div className="support-thread" role="log" aria-label="Conversation history">{rows.map(m=><div key={m.id} className={"support-bubble "+((admin?m.sender==="support":m.sender==="customer")?"own":"")}><span>{m.sender==="support"?"Keep support":admin?"Customer":"You"} · {admin&&m.channel==="email"?(m.email_verified===true?"Email · ":"Email · Sender unverified · "):""}{new Date(m.created_at).toLocaleString([], {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})}</span><p>{m.body}</p></div>)}<div ref={ref}/></div>;
}
