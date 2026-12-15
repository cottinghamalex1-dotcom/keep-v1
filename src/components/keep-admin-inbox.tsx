import { useEffect, useRef, useState } from "react";
import { Archive, Inbox, Mail, MailOpen, Paperclip, RefreshCw, Search, Send, X } from "lucide-react";
import { keepCommerceRequest } from "@/lib/keep-commerce-client";
import type { KeepSession } from "@/lib/keep-cloud";
import "./keep-admin-inbox.css";

const categories = ["General","Suppliers","Customer support","Partnerships"] as const;
type Summary = {id:string;sender:string;subject:string;preview:string;received_at:string;read_at:string|null;archived_at:string|null;category:string;attachment_count:number};
type Message = Omit<Summary,"preview"|"attachment_count"> & {body:string;reply_address:string|null;recipients:string[];attachments:{id:string;filename:string;size:number|null;saved:boolean}[]};
type Reply = {id:string;recipient:string;body:string;status:string;created_at:string};
type RowResult = {rows:Summary[];unread:number};
type Status = {configured:boolean;replyEnabled:boolean;replyAttachmentsEnabled?:boolean;hasReceived:boolean};
type Session = ()=>Promise<KeepSession>;
const maxReplyBytes=15*1024*1024;
const maxReplyFiles=20;
const fileSize=(size:number)=>size>=1024*1024?(size/(1024*1024)).toFixed(1)+" MB":(size===0?0:Math.max(1,Math.round(size/1024)))+" KB";
const encodeFile=(file:File)=>new Promise<{filename:string;content:string}>((resolve,reject)=>{
  const reader=new FileReader();
  reader.onerror=()=>reject(new Error("Could not read "+file.name+". Please select the file again."));
  reader.onabort=()=>reject(new Error("File reading was interrupted."));
  reader.onload=()=>{const result=reader.result;if(typeof result!=="string"||!result.includes(",")){reject(new Error("Could not encode "+file.name));return;}resolve({filename:file.name,content:result.slice(result.indexOf(",")+1)});};
  reader.readAsDataURL(file);
});
const date = (value:string)=>new Date(value).toLocaleString();
const rpc = (session:KeepSession,args:Record<string,unknown>)=>keepCommerceRequest<RowResult>("/rest/v1/rpc/keep_inbox_list",session,{method:"POST",body:JSON.stringify(args)});
const action = <T,>(session:KeepSession,body:Record<string,unknown>)=>keepCommerceRequest<T>("/functions/v1/keep-inbox",session,{method:"POST",body:JSON.stringify(body)});
export const inboxUnread = async (session:KeepSession) => (await keepCommerceRequest<RowResult>("/rest/v1/rpc/keep_inbox_list?p_filter=unread",session,{cache:"no-store"})).unread;

export function KeepAdminInbox({verifiedSession,onUnread,refresh}:{verifiedSession:Session;onUnread:(count:number)=>void;refresh:number}){
  const [filter,setFilter]=useState("inbox"),[category,setCategory]=useState(""),[search,setSearch]=useState(""),[page,setPage]=useState(0);
  const [rows,setRows]=useState<Summary[]>([]),[selected,setSelected]=useState<Message|null>(null),[replies,setReplies]=useState<Reply[]>([]);
  const [status,setStatus]=useState<Status|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[sentNotice,setSentNotice]=useState("");
  const [draft,setDraft]=useState(""),[next,setNext]=useState(false),[reload,setReload]=useState(0);
  const [files,setFiles]=useState<File[]>([]);
  const fileInput=useRef<HTMLInputElement>(null);
  const fileBytes=files.reduce((sum,file)=>sum+file.size,0);
  const addFiles=(incoming:FileList|File[])=>{
    const nextFiles=[...files,...Array.from(incoming)];
    if(nextFiles.length>maxReplyFiles){setError("Attach up to 20 files per reply.");return;}
    if(nextFiles.some(file=>!file.size||!file.name.trim()||file.name.length>255||/[\\/\x00-\x1f\x7f]/.test(file.name))){setError("Select non-empty files with valid filenames.");return;}
    if(nextFiles.reduce((sum,file)=>sum+file.size,0)>maxReplyBytes){setError("Attachments must total 15 MB or less.");return;}
    setFiles(nextFiles);setError("");
  };
  const sessionRef=useRef(verifiedSession), unreadRef=useRef(onUnread);
  sessionRef.current=verifiedSession;unreadRef.current=onUnread;
  const selectionVersion=useRef(0);
  const fetchRows=async ()=>{
    const s=await sessionRef.current();
    return rpc(s,{p_filter:filter,p_category:category,p_search:search.trim(),p_offset:page*50});
  };
  const refreshRows=()=>setReload(n=>n+1);
  useEffect(()=>{
    let active=true;let sequence=0;
    const fetchPage=async(showLoading:boolean)=>{
      const seq=++sequence;
      if(showLoading)setLoading(true);
      try{
        const result=await fetchRows();
        if(active&&seq===sequence){if(result.rows.length)setStatus(previous=>previous?{...previous,hasReceived:true}:previous);setRows(result.rows.slice(0,50));setNext(result.rows.length>50);unreadRef.current(result.unread);}
      }catch(e){if(active&&seq===sequence)setError(e instanceof Error?e.message:"Could not load email.");}
      finally{if(active&&seq===sequence)setLoading(false);}
    };
    const delay=window.setTimeout(()=>void fetchPage(true),search?250:0);
    const timer=window.setInterval(()=>{if(document.visibilityState==="visible")void fetchPage(false);},15000);
    return()=>{active=false;window.clearTimeout(delay);window.clearInterval(timer);};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[filter,category,search,page,reload,refresh]);
  useEffect(()=>{
    let active=true;
    void (async()=>{try{const result=await action<Status>(await sessionRef.current(),{action:"status"});if(active)setStatus(result);}catch{if(active)setStatus(null);}})();
    return()=>{active=false;};
  },[refresh,reload]);
  const fetchReplies=(s:KeepSession,id:string)=>keepCommerceRequest<Reply[]>("/rest/v1/keep_inbox_replies?select=id,recipient,body,status,created_at&message_id=eq."+id+"&order=created_at.asc",s);
  const update=async (s:KeepSession,id:string,changes:Partial<Pick<Message,"read_at"|"archived_at"|"category">>)=>{
    const [result]=await keepCommerceRequest<Message[]>("/rest/v1/keep_inbox_messages?id=eq."+id+"&select=*",s,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify(changes)});
    if(!result)throw new Error("Email could not be updated.");
    return result;
  };
  const open=async(row:Pick<Summary,"id">)=>{
    if(busy)return;
    if((draft.trim()||files.length)&&selected?.id!==row.id&&!window.confirm("Discard your unsent reply and attachments?"))return;
    const version=++selectionVersion.current;setBusy(true);setError("");setSentNotice("");if(selected?.id!==row.id){setDraft("");setFiles([]);}
    try{
      const s=await sessionRef.current();
      const [messages,history]=await Promise.all([keepCommerceRequest<Message[]>("/rest/v1/keep_inbox_messages?select=*&id=eq."+row.id,s),fetchReplies(s,row.id)]);
      let message=messages[0];if(!message)throw new Error("Email not found.");
      if(!message.read_at){message=await update(s,row.id,{read_at:new Date().toISOString()});refreshRows();}
      if(version===selectionVersion.current){setSelected(message);setReplies(history);}
    }catch(e){setError(e instanceof Error?e.message:"Could not open email.");}
    finally{setBusy(false);}
  };
  const patch=async(changes:Partial<Pick<Message,"read_at"|"archived_at"|"category">>)=>{
    if(!selected||busy)return;setBusy(true);setError("");
    try{setSelected(await update(await sessionRef.current(),selected.id,changes));refreshRows();}
    catch(e){setError(e instanceof Error?e.message:"Could not update email.");}finally{setBusy(false);}
  };
  const send=async()=>{
    if(!selected||busy||(!draft.trim()&&!files.length)||!selected.reply_address||!status?.replyEnabled||(files.length&&!status.replyAttachmentsEnabled))return;
    // Explicit recipient confirmation prevents accidental replies to forwarded/spam messages.
    if(!window.confirm("Send this reply from support@mykeepcard.com to "+selected.reply_address+(files.length?" with "+files.length+" attachment(s)":"")+"?"))return;
    const requestId=crypto.randomUUID();setBusy(true);setError("");setSentNotice("");
    let attachments:{filename:string;content:string}[];
    try{attachments=await Promise.all(files.map(encodeFile));}
    catch(e){setError(e instanceof Error?e.message:"Could not read attachments.");setBusy(false);return;}
    try{
      const s=await sessionRef.current();
      const result=await action<{status:string}>(s,{action:"reply",messageId:selected.id,requestId,body:draft,attachments});
      setReplies(await fetchReplies(s,selected.id));
      if(result.status==="sent"){setDraft("");setFiles([]);setSentNotice("Reply accepted for delivery.");}
      else if(result.status==="failed")setError("The provider rejected this reply. Review the status before trying again.");
      else{setDraft("");setFiles([]);setError("Delivery could not be confirmed. Check sent email in Resend before sending again.");}
    }catch{setError("Delivery could not be confirmed. Refresh this message and check sent email before retrying.");setDraft("");setFiles([]);}
    finally{setBusy(false);}
  };
  const download=async(item:Message["attachments"][number])=>{
    if(!selected||busy)return;setBusy(true);setError("");
    try{const result=await action<{url:string}>(await sessionRef.current(),{action:"attachment",messageId:selected.id,attachmentId:item.id});const link=document.createElement("a");link.href=result.url;link.rel="noreferrer";link.download=item.filename;link.click();}
    catch(e){setError(e instanceof Error?e.message:"Could not retrieve attachment.");}finally{setBusy(false);}
  };
  return <section className="keep-admin-section" aria-labelledby="mail-inbox-heading">
    <div className="keep-admin-section-heading"><span className="keep-admin-icon"><Inbox size={22}/></span><div><h2 id="mail-inbox-heading">Inbox</h2><p>Incoming email to support@mykeepcard.com</p></div></div>
    <div className="keep-inbox-status"><span>{status?.configured?(status.hasReceived?"Incoming email has been received in Admin.":"Receiving credentials configured · awaiting first incoming delivery"):"Incoming routing is not verified. Your existing mailbox remains the source of truth."}</span><button className="keep-admin-button" disabled={loading||busy} onClick={()=>{setError("");refreshRows();if(selected)void open(selected);}}><RefreshCw size={15}/> Refresh</button></div>
    {error&&<p className="keep-admin-error" role="alert">{error}</p>}
    <div className="keep-inbox-filters">
      {["inbox","unread","archived"].map(value=><button className="keep-admin-filter" aria-pressed={filter===value} key={value} onClick={()=>{setFilter(value);setPage(0);}}>{value.charAt(0).toUpperCase()+value.slice(1)}</button>)}
      <label className="keep-inbox-category"><span className="sr-only">Category</span><select className="keep-admin-field" value={category} onChange={e=>{setCategory(e.target.value);setPage(0);}}><option value="">All categories</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
    </div>
    <label className="keep-admin-search"><Search size={18}/><span className="sr-only">Search email</span><input className="keep-admin-field" placeholder="Search sender, subject or message…" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/></label>
    <div className="keep-inbox-layout">
      <div className="keep-admin-panel keep-inbox-list" aria-label="Messages">
        {loading?<p className="keep-inbox-empty">Loading inbox…</p>:rows.length===0?<div className="keep-inbox-empty"><Mail size={25}/><strong>No messages {filter==="archived"?"archived":search?"match your search":"here yet"}</strong><p>Incoming messages will appear after routing is connected.</p></div>:rows.map(row=><button type="button" className={"keep-inbox-row "+(!row.read_at?"unread ":"")+(selected?.id===row.id?"selected":"")} key={row.id} disabled={busy} onClick={()=>void open(row)} aria-pressed={selected?.id===row.id}>
          <div><span className="keep-inbox-sender">{!row.read_at&&<span className="keep-inbox-dot" aria-label="Unread"/>}{row.sender}</span><small>{new Date(row.received_at).toLocaleDateString()}</small></div><strong>{row.subject||"(No subject)"}</strong><p>{row.preview||"No text preview"}</p><small>{row.category}{row.attachment_count>0&&<><Paperclip size={13}/> {row.attachment_count}</>}</small>
        </button>)}
        {(page>0||next)&&<div className="keep-inbox-pagination"><button className="keep-admin-button" disabled={!page||loading} onClick={()=>setPage(p=>p-1)}>Previous</button><span>Page {page+1}</span><button className="keep-admin-button" disabled={!next||loading} onClick={()=>setPage(p=>p+1)}>Next</button></div>}
      </div>
      <div className="keep-admin-panel keep-inbox-detail">
        {!selected?<div className="keep-inbox-empty"><MailOpen size={28}/><strong>Select an email to read it</strong><p>Supplier quotes, partnership messages and customer emails stay organized here.</p></div>:<>
          <div className="keep-inbox-header"><h3>{selected.subject||"(No subject)"}</h3><p><strong>From:</strong> {selected.sender}</p><p><strong>Received:</strong> {date(selected.received_at)}</p><p><strong>Reply to:</strong> {selected.reply_address||"No valid reply address"}</p></div>
          <div className="keep-inbox-tools"><button className="keep-admin-button" disabled={busy} onClick={()=>void patch({read_at:selected.read_at?null:new Date().toISOString()})}><Mail size={14}/>{selected.read_at?"Mark unread":"Mark read"}</button><button className="keep-admin-button" disabled={busy} onClick={()=>void patch({archived_at:selected.archived_at?null:new Date().toISOString()})}><Archive size={14}/>{selected.archived_at?"Restore":"Archive"}</button><label className="keep-inbox-category"><span className="sr-only">Message category</span><select className="keep-admin-field" value={selected.category} disabled={busy} onChange={e=>void patch({category:e.target.value})}>{categories.map(c=><option key={c}>{c}</option>)}</select></label></div>
          <div className="keep-inbox-body">{selected.body||"(No text content)"}</div>
          {!!selected.attachments.length&&<div className="keep-inbox-attachments"><strong>Attachments</strong>{selected.attachments.map(item=><button key={item.id} className="keep-admin-button" disabled={busy||!item.saved} title={item.saved?"Download attachment":"Retrieve from original mailbox"} onClick={()=>void download(item)}><Paperclip size={15}/>{item.filename}{!item.saved?" — original mailbox only":""}</button>)}<small>Attachments are untrusted files. Open only if you trust the sender.</small></div>}
          {replies.map(reply=><div key={reply.id} className="keep-inbox-reply-history"><small>Keep → {reply.recipient} · {date(reply.created_at)} · {reply.status}</small><p>{reply.body}</p></div>)}
          <div className="keep-inbox-compose"><label className="keep-admin-field-label" htmlFor="keep-inbox-reply">Reply from support@mykeepcard.com</label><textarea id="keep-inbox-reply" className="keep-admin-field" rows={5} placeholder="Write your reply…" value={draft} disabled={busy||!status?.replyEnabled||!selected.reply_address} onChange={e=>setDraft(e.target.value)} maxLength={50000}/>
            <input ref={fileInput} type="file" multiple hidden aria-label="Choose email attachments" disabled={busy||!status?.replyEnabled||!status?.replyAttachmentsEnabled||!selected.reply_address} onChange={e=>{if(e.target.files)addFiles(e.target.files);e.target.value="";}}/>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="keep-admin-button" disabled={busy||!status?.replyEnabled||!status?.replyAttachmentsEnabled||!selected.reply_address} onClick={()=>fileInput.current?.click()}><Paperclip size={15}/> Attach files</button>
              <span className="text-xs text-muted-foreground">{status?.replyAttachmentsEnabled?"Up to 15 MB total · "+fileSize(fileBytes)+" selected":"Attachment service unavailable"}</span>
            </div>
            {!!files.length&&<div className="w-full flex flex-col gap-2" aria-label="Selected attachments">{files.map((file,index)=><div key={index} className="flex min-w-0 items-center gap-2 rounded-lg border p-2"><Paperclip size={15} aria-hidden="true"/><span className="min-w-0 flex-1 break-all text-sm">{file.name}</span><small className="shrink-0 text-muted-foreground">{fileSize(file.size)}</small><button type="button" className="keep-admin-button shrink-0" aria-label={"Remove "+file.name} disabled={busy} onClick={()=>setFiles(old=>old.filter((_,i)=>i!==index))}><X size={15}/></button></div>)}</div>}
            <button className="keep-admin-button keep-admin-button--primary" disabled={busy||(!draft.trim()&&!files.length)||!status?.replyEnabled||!selected.reply_address||(!!files.length&&!status.replyAttachmentsEnabled)} onClick={()=>void send()}><Send size={15}/> Send reply</button>{sentNotice&&<p role="status">{sentNotice}</p>}</div>
        </>}
      </div>
    </div>
  </section>;
}
