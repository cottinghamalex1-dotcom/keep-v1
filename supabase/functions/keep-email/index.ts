import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import { compose, validEmail, type Event } from './messages.ts';
const env = (name:string) => Deno.env.get(name) || '';
const reply = (body:unknown,status=200) => new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const configured = () => !!(env('KEEP_EMAIL_ENABLED') === 'true' && env('RESEND_API_KEY') && env('KEEP_EMAIL_FROM') && validEmail(env('KEEP_SUPPORT_EMAIL')));
Deno.serve(async req => {
  if(req.method !== 'POST') return reply({error:'Method not allowed'},405);
  const token=env('KEEP_EMAIL_WORKER_TOKEN');
  if(!token || req.headers.get('x-keep-email-worker')!==token) return reply({error:'Unauthorized'},401);
  if(!configured()) return reply({configured:false,processed:0});
  const db=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false}});
  const {data,error}=await db.rpc('keep_email_claim',{p_limit:10});
  if(error)return reply({error:'Unable to claim email jobs'},503);
  const events=(data||[]) as Event[];
  for(const event of events){
    const message=compose(event,env('KEEP_EMAIL_FROM'),env('KEEP_SUPPORT_EMAIL'));
    let state='skipped';
    if(message){
      try{
        const sent=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+env('RESEND_API_KEY'),'Content-Type':'application/json','Idempotency-Key':'keep-email/'+event.id},body:JSON.stringify(message)});
        state=sent.ok?'sent':sent.status===429?'retry':sent.status>=500||sent.status===409?'unknown':'failed';
      }catch{state='unknown';}
    }
    const {error:failure}=await db.rpc('keep_email_complete',{p_id:event.id,p_state:state});
    if(failure)console.error('Keep email job could not be finalized');
  }
  return reply({configured:true,processed:events.length});
});
