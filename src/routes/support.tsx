import {createFileRoute, Link} from "@tanstack/react-router";
import {useEffect,useState,type FormEvent} from "react";
import {ArrowLeft,Headphones,Send,RefreshCw} from "lucide-react";
import {currentKeepUser,keepCommerceRequest,type SupportTicket} from "@/lib/keep-commerce-client";
import {supportThread,startGuest,readGuest,rememberGuest,sortTickets,type GuestAccess,type Source,type Thread} from "@/lib/keep-support";
import {KeepSupportThread} from "@/components/keep-support-thread";
import type {KeepSession} from "@/lib/keep-cloud";
import "@/components/keep-support.css";
export const Route=createFileRoute("/support")({head:()=>({meta:[{title:"Keep — Support"},{name:"robots",content:"noindex,nofollow"},{name:"referrer",content:"no-referrer"}]}),component:KeepSupport});
type KeepOption={id:string;recipient_name:string;occasion:string|null};
function KeepSupport(){
 const [session,setSession]=useState<KeepSession|null>(null),[ready,setReady]=useState(false),[source,setSource]=useState<Source>("app");
 const [name,setName]=useState(""),[email,setEmail]=useState(""),[subject,setSubject]=useState(""),[body,setBody]=useState(""),[keepId,setKeepId]=useState("");
 const [keeps,setKeeps]=useState<KeepOption[]>([]),[tickets,setTickets]=useState<SupportTicket[]>([]),[guest,setGuest]=useState<GuestAccess[]>([]);
 const [selected,setSelected]=useState<string|null>(null),[thread,setThread]=useState<Thread|null>(null),[reply,setReply]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[showNew,setShowNew]=useState(true);
 useEffect(()=>{let active=true;void(async()=>{try{
 const params=new URLSearchParams(window.location.search);setSource(params.get("source")==="website"?"website":"app");
 const current=await currentKeepUser(),access=readGuest();if(!active)return;setSession(current);setGuest(access);
 const results=await Promise.allSettled(access.map(g=>supportThread(g.id,null,g.guest_key)));
 const guestRows=results.flatMap(r=>r.status==="fulfilled"?[r.value.ticket]:[]);
 if(current){const [owned,options]=await Promise.all([
 keepCommerceRequest<SupportTicket[]>("/rest/v1/keep_support_tickets?select=*&owner_id=eq."+encodeURIComponent(current.user.id)+"&order=created_at.desc&limit=100",current),
 keepCommerceRequest<KeepOption[]>("/rest/v1/keeps?select=id,recipient_name,occasion&owner_id=eq."+encodeURIComponent(current.user.id)+"&order=updated_at.desc&limit=100",current)]);
 if(active){const id=params.get("keep");setKeeps(options);if(options.some(k=>k.id===id))setKeepId(id!);setTickets(sortTickets([...owned,...guestRows]));setShowNew(!!id||owned.length+guestRows.length===0);}
 }else if(active){setTickets(sortTickets(guestRows));setShowNew(guestRows.length===0);}
 }catch(e){if(active)setError(e instanceof Error?e.message:"Could not load support.");}finally{if(active)setReady(true);}})();return()=>{active=false;};},[]);
 const account=async()=>{if(!session)return null;const s=await currentKeepUser();if(!s||s.user.id!==session.user.id)throw Error("Please sign in again.");return s;};
 const update=(data:Thread)=>{setThread(data);setTickets(old=>sortTickets([data.ticket,...old.filter(t=>t.id!==data.ticket.id)]));};
 const load=async(id:string,message?:string)=>{const g=guest.find(a=>a.id===id);return supportThread(id,g?null:await account(),g?.guest_key,message);};
 const run=async(action:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError("");try{await action();}catch(e){setError(e instanceof Error?e.message:"Could not complete the request.");}finally{setBusy(false);}};
 const open=(id:string)=>run(async()=>{setSelected(id);setShowNew(false);setReply("");setThread(null);update(await load(id));});
 const start=(e:FormEvent)=>{e.preventDefault();void run(async()=>{let data:Thread;if(session){const s=await account();const [ticket]=await keepCommerceRequest<SupportTicket[]>("/rest/v1/keep_support_tickets?select=*",s!,{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({owner_id:s!.user.id,subject:subject.trim(),description:body.trim(),source,keep_id:keepId||null,contact_email:s!.user.email||"",contact_name:(s!.user.user_metadata?.display_name||s!.user.user_metadata?.name||"").slice(0,100)})});if(!ticket)throw Error("Could not start your conversation.");data={ticket,messages:[]};}
 else{const g=await startGuest(name,email,subject,body,source);const persisted=rememberGuest(g);setGuest(old=>[g,...old]);data=await supportThread(g.id,null,g.guest_key);if(!persisted)setNotice("Your message was sent. Look for our reply in your email. Your browser couldn't save access to the web conversation.");}
 update(data);setSelected(data.ticket.id);setShowNew(false);setSubject("");setBody("");});};
 const send=(e:FormEvent)=>{e.preventDefault();void run(async()=>{if(!selected||!reply.trim())return;update(await load(selected,reply));setReply("");});};
 useEffect(()=>{if(!selected||showNew||busy)return;let active=true;const timer=window.setInterval(()=>{if(document.visibilityState==="visible")void load(selected).then(data=>{if(active)update(data);}).catch(()=>{});},12000);return()=>{active=false;window.clearInterval(timer);};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[selected,showNew,busy,session,guest]);
 const linked=keeps.find(k=>k.id===keepId);
 return <main className="min-h-dvh bg-[#F7F5F2] px-5 pb-16 pt-8 text-[#28231F]"><div className="mx-auto max-w-xl">
 <header className="flex items-center justify-between border-b border-[#D9D0C6] pb-6"><Link to="/app" className="font-display text-4xl">Keep</Link>{source==="website"?<a href="https://mykeepcard.com" className="inline-flex gap-2 text-xs"><ArrowLeft size={15}/> Back to website</a>:<Link to="/app" className="inline-flex gap-2 text-xs"><ArrowLeft size={15}/> Back to account</Link>}</header>
 <div className="mt-9"><Headphones className="size-8 text-[#89735D]"/><h1 className="mt-4 font-display text-4xl">How can we help?</h1><p className="mt-3 text-sm leading-7 text-[#706357]">We're here to help you make something meaningful. Send us a message and we'll get back to you by email as soon as we can. You can also follow your conversation here.</p></div>
 {!ready?<p className="mt-6 text-sm">Loading support…</p>:<>
 {tickets.length>0&&<section className="mt-7"><div className="flex items-center justify-between"><h2 className="font-display text-2xl">Your conversations</h2><button type="button" disabled={busy} onClick={()=>{setShowNew(true);setKeepId("");setSelected(null);setThread(null);setError("");setNotice("");}} className="rounded-lg border border-[#D9D0C6] px-3 py-2 text-xs font-semibold">New message</button></div><div className="mt-3 space-y-2">{tickets.map(t=><button type="button" disabled={busy} key={t.id} onClick={()=>void open(t.id)} className={"block w-full rounded-xl border p-3 text-left "+(selected===t.id?"border-[#89735D] bg-[#EEE7DD]":"border-[#DFD5C9] bg-white")}><strong className="text-sm">{t.subject}</strong><span className="mt-1 block text-xs text-[#736757]">{t.status==="resolved"?"Resolved":t.last_sender==="support"?"Reply from Keep":"Waiting for Keep"} · {new Date(t.last_message_at||t.created_at).toLocaleDateString()}</span></button>)}</div></section>}
 {showNew&&<form onSubmit={start} className="mt-7 space-y-4 rounded-2xl border border-[#DFD5C9] bg-white p-5">
 {linked&&<p className="rounded-lg bg-[#F0ECE6] p-3 text-sm">Help with your Keep for <strong>{linked.recipient_name}</strong>.</p>}
 {!session?<><label className="block text-sm font-medium">Your name<input className="support-field" required maxLength={100} value={name} onChange={e=>setName(e.target.value)} autoComplete="name"/></label><label className="block text-sm font-medium">Email address<input className="support-field" required type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email"/></label><p className="text-xs text-[#736757]">No account needed. We'll reply to this email address, so you don't need to leave this page open. You can also return on this browser to view the web conversation.</p></>:<label className="block text-sm font-medium">Which Keep is this about?<select className="support-field" value={keepId} onChange={e=>setKeepId(e.target.value)}><option value="">General question</option>{keeps.map(k=><option key={k.id} value={k.id}>For {k.recipient_name}{k.occasion?" · "+k.occasion:""}</option>)}</select></label>}
 <label className="block text-sm font-medium">What can we help with?<input className="support-field" required minLength={5} maxLength={160} value={subject} onChange={e=>setSubject(e.target.value)} placeholder="For example, help with my order"/></label>
 <label className="block text-sm font-medium">Your message<textarea className="support-field" rows={5} required minLength={10} maxLength={5000} value={body} onChange={e=>setBody(e.target.value)} placeholder="Tell us a bit about what you need…"/></label>
 <button className="support-send w-full" disabled={busy}>{busy?"Sending…":"Send message"}</button></form>}
 {!showNew&&selected&&<section className="mt-6 overflow-hidden rounded-2xl border border-[#DFD5C9] bg-white"><div className="flex items-center justify-between gap-3 border-b border-[#DFD5C9] p-4"><div><h2 className="font-display text-2xl">{thread?.ticket.subject||"Your conversation"}</h2>{thread&&<p className="text-xs text-[#736757]">{thread.ticket.status==="resolved"?"Resolved":thread.ticket.last_sender==="support"?"Reply from Keep":"Waiting for Keep"}</p>}</div><button type="button" className="p-2" aria-label="Refresh conversation" disabled={busy} onClick={()=>void run(async()=>update(await load(selected)))}><RefreshCw size={17}/></button></div>
 {thread?<><KeepSupportThread thread={thread}/>{!thread.ticket.owner_id&&thread.ticket.email_handoff_at?<p className="border-t border-[#DFD5C9] p-4 text-sm text-[#706357]">Your conversation is continuing by email. Reply to your Keep support email to send another message.</p>:<form onSubmit={send} className="border-t border-[#DFD5C9] p-4"><label className="text-sm font-medium">Your reply<textarea rows={3} className="support-field" required maxLength={5000} value={reply} onChange={e=>setReply(e.target.value)} placeholder="Write a message…"/></label><button className="support-send mt-3 inline-flex items-center gap-2" disabled={busy||!reply.trim()}><Send size={16}/> Send reply</button></form>}</>:<p className="p-4 text-sm">{busy?"Loading conversation…":"Refresh to load your conversation."}</p>}</section>}
 </>}
 {notice&&<p role="status" className="mt-4 text-sm">{notice}</p>}{error&&<p role="alert" className="mt-4 text-sm text-[#973B30]">{error}</p>}
 <p className="mt-6 text-xs leading-6 text-[#736757]">Your conversation is private between you and Keep support. Please don't include passwords or payment details.</p></div></main>;
}
