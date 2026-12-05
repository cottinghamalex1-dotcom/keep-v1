import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
import {Webhook} from 'npm:svix@1.69.0';
import {address,clean,uuid,reference,textBody,verified,header,messageIds,internalSender} from './parse.ts';
const env=(k:string)=>Deno.env.get(k)||'';
const response=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
Deno.serve(async req=>{
 if(req.method!=='POST')return response(405,{error:'Method not allowed'});
 const secret=env('KEEP_RESEND_WEBHOOK_SECRET'), key=env('KEEP_RESEND_INBOUND_KEY');
 if(!secret||!key)return response(503,{error:'Incoming email not configured'});
 // Reject untrusted calls before any provider or database access. Raw signed body.
 if(Number(req.headers.get('content-length')||0)>131072)return response(413,{error:'Event too large'});
 const signature=req.headers.get('svix-signature'),id=req.headers.get('svix-id'),timestamp=req.headers.get('svix-timestamp');
 if(!signature||!id||!timestamp)return response(401,{error:'Invalid signature'});
 let event:any;
 try{const payload=await req.text();if(payload.length>131072)return response(413,{error:'Event too large'});event=new Webhook(secret).verify(payload,{'svix-id':id,'svix-timestamp':timestamp,'svix-signature':signature});}catch{return response(401,{error:'Invalid signature'});}
 if(!['email.received','inbox.email.received'].includes(event?.type))return response(200,{ignored:true});
 const data=event.data||{}, inbox=event.type==='inbox.email.received';
 const incoming=inbox?data.email:data;
 const uid=data.email_id;
 if(!uuid(uid))return response(400,{error:'Invalid email event'});
 const support=address(env('KEEP_SUPPORT_EMAIL')), staff=address(env('KEEP_EMAIL_STAFF_FROM'));
 if(!support)return response(503,{error:'Missing support address'});
 // Never retrieve bodies for other email addresses in the account.
 // Only delivered-to support messages are eligible.
 if(!Array.isArray(incoming?.to)||!incoming.to.some((a:unknown)=>address(a)===support)||internalSender(address(incoming.from),support,staff))return response(200,{ignored:true});
 try{
  const headers={Authorization:'Bearer '+key};
  let result=await fetch('https://api.resend.com/emails/receiving/'+uid+'?html_format=cid',{headers,signal:AbortSignal.timeout(12000)});
  let mail:any;
  let authentication=false, knownHeaders:unknown={};
  if(result.ok){mail=await result.json();authentication=verified(mail.authentication);knownHeaders=mail.headers;}
  else if(inbox&&result.status===404&&uuid(data.inbox_id)&&uuid(data.thread_id)){
   // Inbox events may use a separate ID. This response doesn't expose authentication
   // results: conservatively create an admin-only email case, never attach to a logged-in
   // or guest web conversation based on an unverified email identity.
   result=await fetch('https://api.resend.com/inboxes/'+data.inbox_id+'/threads/'+data.thread_id+'/emails/'+uid,{headers,signal:AbortSignal.timeout(12000)});
   if(!result.ok)return response(503,{error:'Unable to retrieve incoming email'});
   mail=await result.json();
   if(mail.direction!=='inbound')return response(200,{ignored:true});
  }else return response(503,{error:'Unable to retrieve incoming email'});
  const sender=address(mail.from),subject=clean(mail.subject,160)||'Email inquiry';
  if(!sender||internalSender(sender,support,staff)||!Array.isArray(mail.to)||!mail.to.some((a:unknown)=>address(a)===support))return response(200,{ignored:true});
  // Provider-confirmed address and mailbox; never use user-controlled Reply-To as identity.
  const name=clean(header(knownHeaders,'from')||mail.from,500).match(/^(.*?)\s*<[^<>]+>\s*$/)?.[1]?.replace(/^"|"$/g,'')||sender;
  const db=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false}});
  const {error}=await db.rpc('keep_email_import_inbound',{p_email_id:uid,p_message_id:clean(mail.message_id||incoming.message_id,500),p_sender:sender,p_name:clean(name,100),p_subject:subject,p_body:textBody(mail.text,mail.html,mail.attachments),p_reference:reference(subject),p_verified:authentication,p_references:messageIds(header(knownHeaders,'in-reply-to')+' '+header(knownHeaders,'references')),p_thread_id:inbox&&uuid(data.thread_id)?data.thread_id:null});
  if(error){console.error('Keep inbound email persistence failed');return response(503,{error:'Unable to store incoming email'});}
  return response(200,{received:true});
 }catch{console.error('Keep inbound email processing failed');return response(503,{error:'Unable to process incoming email'});}
});
