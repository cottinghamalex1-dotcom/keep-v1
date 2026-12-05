import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import { clean, reference, textBody, verified, header, messageIds, internalSender, address as supportAddress } from './support-parse.ts';
import { address, uuid, recipientMatches, plainBody, replySubject, safeAttachmentUrl, verifyWebhook } from './protocol.ts';
const env = (name:string) => Deno.env.get(name) || '';
const cors = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const response = (body:unknown,status=200) => new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
const secret = () => env('KEEP_INBOUND_WEBHOOK_SECRET');
const inboundKey = () => env('KEEP_INBOUND_RESEND_API_KEY');
const alias = () => env('KEEP_INBOUND_RECIPIENT');
const configured = () => !!(secret() && inboundKey() && address(alias()));
const bucket = 'keep-inbox-attachments';
const service = () => createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false}});
type Db = ReturnType<typeof service>;
const getResend = async (path:string) => {
  const res=await fetch('https://api.resend.com/'+path,{headers:{Authorization:'Bearer '+inboundKey()},signal:AbortSignal.timeout(15000)});
  if(!res.ok) throw new Error('Receiving API unavailable');
  return res.json();
};
const getReceived = (path:string) => getResend("emails/receiving/"+path);
type Attachment = { id:string; filename:string; size:number|null; saved:boolean; content_type:string };
const maxAttachment = 20*1024*1024;
async function saveAttachment(db:Db, emailId:string, entry:Record<string,unknown>):Promise<Attachment|null> {
  if(!uuid(entry.id)) return null;
  const item:Attachment={id:entry.id,filename:String(entry.filename||'Attachment').slice(0,255),size:typeof entry.size==='number'?entry.size:null,content_type:String(entry.content_type||'application/octet-stream'),saved:false};
  if(item.size!==null && item.size>maxAttachment) return item;
  try {
    const meta=await getReceived(emailId+'/attachments/'+item.id);
    if (!safeAttachmentUrl(meta.download_url) || (typeof meta.size==='number' && meta.size>maxAttachment)) return item;
    const file=await fetch(meta.download_url,{signal:AbortSignal.timeout(20000),redirect:'error'});
    if(!file.ok || Number(file.headers.get('content-length')||0)>maxAttachment || !file.body) return item;
    const reader=file.body.getReader(),chunks:Uint8Array[]=[];let length=0;
    for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>maxAttachment){await reader.cancel();return item;}chunks.push(value);}
    const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
    const {error}=await db.storage.from(bucket).upload(emailId+'/'+item.id,bytes,{contentType:'application/octet-stream',upsert:true});
    if(!error){item.saved=true;item.size=length;}
  }catch{ /* Keep the email and let staff retrieve the original attachment from the mailbox. */ }
  return item;
}
async function receive(req:Request) {
  if(!configured()) return response({error:'Inbound routing is not configured'},503);
  // Provider submits only metadata in the event; reject oversized or unsigned bodies.
  if(Number(req.headers.get('content-length')||0)>1024*1024)return response({error:'Event too large'},413);
  const raw=await req.text();
  if(raw.length>1024*1024 || !await verifyWebhook(raw,req.headers,secret())) return response({error:'Invalid webhook'},401);
  let event;try{event=JSON.parse(raw);}catch{return response({error:'Invalid event'},400);}
  if(event.type!=='inbox.email.received' && event.type!=='email.received')return response({ignored:true});
  const id=event.data?.email_id;if(!uuid(id))return response({error:'Invalid email id'},400);
  const db=service();
  const existing=await db.from('keep_inbox_messages').select('id').eq('provider_id',id).maybeSingle();
  if(existing.error)return response({error:'Inbox unavailable'},503);
  // A previously stored inbox email may still need its Support import; the RPC is idempotent.
  let mail, inboxId:string|null=null, threadId:string|null=null;
  if(event.type==='inbox.email.received'){
    if(!uuid(event.data?.inbox_id)||!uuid(event.data?.thread_id))return response({error:'Invalid inbox event'},400);
    inboxId=event.data.inbox_id;threadId=event.data.thread_id;
    const inbox=await getResend('inboxes/'+inboxId);
    if(inbox.id!==inboxId||address(inbox.email_address)?.toLowerCase()!==alias().toLowerCase())return response({ignored:true});
    mail=await getResend('inboxes/'+inboxId+'/threads/'+threadId+'/emails/'+id);
    if(mail.direction!=='inbound')return response({ignored:true});
  }else{
    mail=await getReceived(id);
    if(!recipientMatches(mail.received_for,mail.to,alias())) return response({ignored:true});
  }
  if(mail.id!==id)return response({error:'Invalid receiving response'},502);
  const sender=String(mail.from||'Unknown sender');
  const reply=Array.isArray(mail.reply_to)&&mail.reply_to.length ? (mail.reply_to.length===1?address(mail.reply_to[0]):null) : address(sender);
  const attachments:Attachment[]=[];
  // Save attachments before acknowledging ingestion. Missing/oversized files remain listed.
  if(!existing.data) for(const entry of Array.isArray(mail.attachments)?mail.attachments:[]){
    const item=await saveAttachment(db,id,entry);
    if(item)attachments.push(item);
  }
  const created=Date.parse(mail.received_at||mail.created_at);
  if(!existing.data){
  const {error}=await db.from('keep_inbox_messages').upsert({
    provider_id:id,provider_inbox_id:inboxId,provider_thread_id:threadId,sender,reply_address:reply,recipients:Array.isArray(mail.to)?mail.to:[],
    subject:String(mail.subject||''),body:plainBody(mail.text,mail.html),
    internet_message_id:typeof mail.message_id==='string'?mail.message_id:null,
    received_at:Number.isFinite(created)?new Date(created).toISOString():new Date().toISOString(),attachments
  },{onConflict:'provider_id',ignoreDuplicates:true});
  if(error)return response({error:'Inbox unavailable'},503);
  }
  // Keep the existing native Inbox and Support in sync without a second webhook.
  const support=supportAddress(env('KEEP_SUPPORT_EMAIL')),staff=supportAddress(env('KEEP_EMAIL_STAFF_FROM'));
  const from=supportAddress(mail.from);
  if(support && supportAddress(alias())===support && from && !internalSender(from,support,staff)){
    let authenticated=false, headers:unknown=mail.headers;
    if(event.type==='email.received') authenticated=verified(mail.authentication);
    else {
      // Native inbox ordinarily has no authentication data. If the Receiving API
      // recognizes the same ID, use its provider-computed authentication result.
      try {
        const direct=await getReceived(id+'?html_format=cid');
        if(direct.id===id && supportAddress(direct.from)===from && recipientMatches(direct.received_for,direct.to,support)){
          authenticated=verified(direct.authentication);headers=direct.headers;
        }
      } catch { /* Native inbox mail remains staff-only and unverified. */ }
    }
    const subject=clean(mail.subject,160)||'Email inquiry';
    const name=clean(mail.from,500).match(/^(.*?)\s*<[^<>]+>\s*$/)?.[1]?.replace(/^"|"$/g,'')||from;
    const {error:importError}=await db.rpc('keep_email_import_inbound',{
      p_email_id:id,p_message_id:clean(mail.message_id||event.data?.email?.message_id,500),
      p_sender:from,p_name:clean(name,100),p_subject:subject,
      p_body:textBody(mail.text,mail.html,mail.attachments),p_reference:reference(subject),
      p_verified:authenticated,p_references:messageIds(header(headers,'in-reply-to')+' '+header(headers,'references')),
      p_thread_id:threadId
    });
    if(importError)return response({error:'Support inbox unavailable'},503);
  }
  return response({received:true,duplicate:!!existing.data});
}
async function admin(req:Request) {
  const token=req.headers.get('Authorization')||'';
  if(!token.startsWith('Bearer '))return response({error:'Unauthorized'},401);
  const db=service();
  const auth=await db.auth.getUser(token.slice(7));
  if(auth.error || !auth.data.user)return response({error:'Unauthorized'},401);
  const client=createClient(env('SUPABASE_URL'),env('SUPABASE_ANON_KEY'),{global:{headers:{Authorization:token}},auth:{persistSession:false}});
  const userCheck=await client.rpc('keep_is_admin');
  if(userCheck.error || userCheck.data!==true)return response({error:'Forbidden'},403);
  const payload=await req.json();
  if(payload.action==='status'){
    const {count,error}=await db.from('keep_inbox_messages').select('id',{count:'exact',head:true});
    if(error)return response({error:'Inbox unavailable'},503);
    return response({configured:configured(),hasReceived:(count||0)>0,replyEnabled:!!inboundKey()&&address(alias())?.toLowerCase()==='support@mykeepcard.com'});
  }
  if(!uuid(payload.messageId))return response({error:'Invalid message'},400);
  const {data:message,error}=await db.from('keep_inbox_messages').select('*').eq('id',payload.messageId).maybeSingle();
  if(error || !message)return response({error:'Message not found'},404);
  if(payload.action==='attachment'){
    if(!uuid(payload.attachmentId))return response({error:'Invalid attachment'},400);
    const item=(message.attachments as Attachment[]).find(a=>a.id===payload.attachmentId);
    if(!item)return response({error:'Attachment not found'},404);
    if(!item.saved)return response({error:'This attachment was not copied. Please download it from the original mailbox.'},409);
    const signed=await db.storage.from(bucket).createSignedUrl(message.provider_id+'/'+item.id,60,{download:item.filename});
    if(signed.error||!signed.data)return response({error:'Attachment unavailable'},503);
    return response({url:signed.data.signedUrl});
  }
  if(payload.action!=='reply')return response({error:'Unknown action'},400);
  const to=address(message.reply_address),from=address(alias());
  const native=uuid(message.provider_inbox_id)&&uuid(message.provider_thread_id);
  if(!to)return response({error:'No valid reply address'},422);
  if(from?.toLowerCase()!=='support@mykeepcard.com'||(native?!inboundKey():!env('RESEND_API_KEY')))return response({error:'Reply sending is not configured'},503);
  const body=typeof payload.body==='string'?payload.body.trim():'';
  if(!uuid(payload.requestId)||!body||body.length>50000)return response({error:'Invalid reply'},400);
  // A unique request ID is claimed before calling the sender; never retry an ambiguous send blindly.
  const claim=await db.from('keep_inbox_replies').insert({id:payload.requestId,message_id:message.id,author_id:auth.data.user.id,recipient:to,body,status:'sending'});
  if(claim.error){
    if(claim.error.code!=='23505')return response({error:'Could not save reply'},503);
    const previous=await db.from('keep_inbox_replies').select('status').eq('id',payload.requestId).eq('message_id',message.id).eq('author_id',auth.data.user.id).maybeSingle();
    return previous.data?response({status:previous.data.status}):response({error:'Reply request conflicts'},409);
  }
  let status='unknown',providerId:string|null=null;
  try {
    const mid=message.internet_message_id;
    const headers=typeof mid==='string'&&/^<[^<>\r\n ]+>$/.test(mid)?{'In-Reply-To':mid,References:mid}:{};
    const path=native?'inboxes/'+message.provider_inbox_id+'/threads/'+message.provider_thread_id+'/emails/'+message.provider_id+'/reply':'emails';
    const requestBody=native?{text:body}:{from:'Keep <'+from+'>',to:[to],reply_to:from,subject:replySubject(message.subject),text:body,headers};
    const sent=await fetch('https://api.resend.com/'+path,{method:'POST',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+(native?inboundKey():env('RESEND_API_KEY')),'Content-Type':'application/json','Idempotency-Key':'keep-inbox/'+payload.requestId},body:JSON.stringify(requestBody)});
    if(sent.ok){status='sent';try{providerId=(await sent.json()).id||null;}catch{/* accepted */}}
    else if(sent.status>=400&&sent.status<500&&sent.status!==408&&sent.status!==409&&sent.status!==429) status='failed';
  }catch{/* Delivery may have occurred; do not resend automatically. */}
  const update=await db.from('keep_inbox_replies').update({status,provider_id:providerId}).eq('id',payload.requestId);
  if(update.error)return response({status:'unknown'});
  return response({status});
}
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response(null,{headers:cors});
  if(req.method!=='POST')return response({error:'Method not allowed'},405);
  try{
    return req.headers.has('svix-id')?await receive(req):await admin(req);
  }catch{ return response({error:'Inbox request could not be completed'},503); }
});

