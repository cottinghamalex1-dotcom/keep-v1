import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import { compose, validEmail, type Event } from './messages.ts';
const env = (name:string) => Deno.env.get(name) || '';
const reply = (body:unknown,status=200) => new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const configured = () => !!(env('RESEND_API_KEY') && env('KEEP_EMAIL_FROM') && validEmail(env('KEEP_SUPPORT_EMAIL')));
const send = (message:ReturnType<typeof compose>,idempotencyKey:string) => fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+env('RESEND_API_KEY'),'Content-Type':'application/json','Idempotency-Key':idempotencyKey},body:JSON.stringify(message)});

Deno.serve(async req => {
  if(req.method !== 'POST') return reply({error:'Method not allowed'},405);
  const token=req.headers.get('x-keep-email-worker')||'';
  if(!/^[a-f0-9]{64}$/.test(token)) return reply({error:'Unauthorized'},401);
  const db=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false}});
  const {data:authorized,error:authError}=await db.rpc('keep_email_verify_worker',{p_token:token});
  if(authError || authorized!==true) return reply({error:'Unauthorized'},401);
  // QA is entirely simulated, regardless of its email configuration.
  if(new URL(env('SUPABASE_URL')).hostname!=='lwkzhpwugtosbidxvdcr.supabase.co')return reply({configured:false,simulated:true,processed:0});
  if(!configured()) return reply({configured:false,processed:0});
  if(env('KEEP_EMAIL_ENABLED')!=='true') return reply({configured:true,enabled:false,processed:0});
  const {data,error}=await db.rpc('keep_email_claim',{p_limit:10});
  if(error)return reply({error:'Unable to claim email jobs'},503);
  const events=(data||[]) as Event[];
  for(const event of events){
    let creationKit=false;
    if(event.kind==='purchase'&&env('KEEP_CREATION_KIT_RECEIPT_ENABLED')==='true'&&event.recipient&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(event.reference)){
      // Official production RPC is deliberately not installed by this candidate.
      // If the protected download or paid tier cannot be verified, use the existing receipt.
      try{
        const {data}=await db.rpc('keep_creation_kit_live_receipt_eligible',{p_purchase_id:event.reference,p_recipient:event.recipient});
        creationKit=data===true;
      }catch{/* Do not block the existing receipt. */}
    }
    const message=compose(event,env('KEEP_EMAIL_FROM'),env('KEEP_SUPPORT_EMAIL'),env('KEEP_EMAIL_STAFF_FROM')||env('KEEP_EMAIL_FROM'),env('KEEP_ORDER_ALERT_EMAIL'),{creationKit});
    let state='skipped';
    if(message){
      try{
        const sent=await send(message,'keep-email/'+event.id);
        state=sent.ok?'sent':sent.status===429?'retry':sent.status>=500||sent.status===409?'unknown':'failed';
      }catch{state='unknown';}
    }
    const {error:failure}=await db.rpc('keep_email_complete',{p_id:event.id,p_state:state});
    if(failure)console.error('Keep email job could not be finalized');
  }
  return reply({configured:true,processed:events.length});
});
