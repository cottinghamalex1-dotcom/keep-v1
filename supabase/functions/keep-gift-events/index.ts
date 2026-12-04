import { createClient } from "@supabase/supabase-js";
import { canConfirmDelivery, deliveryEmail, emailRetryable, uuid, validDeliveryDate, type DeliveryEvent, type EmailState } from "./policy.ts";

import { parseReadyEmails, readyNotificationLocked, shouldNotifyFirstOpen, readyEmail, firstOpenEmail } from "./notifications.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {auth:{persistSession:false}});
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store"};
const reply = (data:unknown,status=200) => new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
const fail = (error:string,status=400) => reply({error},status);
const ensure = <T>(res:{data:T;error:unknown}): T => { if(res.error) throw new Error("Database request failed"); return res.data; };

async function identity(req:Request) {
  const header=req.headers.get("Authorization");
  if (!header) return null;
  if (!header.startsWith("Bearer ")) return null;
  const client=createClient(url,anonKey,{global:{headers:{Authorization:header}},auth:{persistSession:false}});
  const {data,error}=await client.auth.getUser(header.slice(7));
  return error || !data.user ? null : {user:data.user,client};
}
async function ownerStatus(userId:string,ids:string[]) {
  if (!ids.length) return {activities:{}};
  const keeps=ensure(await admin.from("keeps").select("id").eq("owner_id",userId).eq("status","ready").not("published_at","is",null).in("id",ids)) ?? [];
  const owned=keeps.map(k=>k.id);
  if(!owned.length) return {activities:{}};
  const [firstRes,purchaseRes,deliveryRes] = await Promise.all([
    admin.from("keep_first_experiences").select("keep_id,first_experienced_at").in("keep_id",owned),
    admin.from("keep_purchases").select("id,keep_id,status,shipped_at").eq("owner_id",userId).in("keep_id",owned).not("status","in","(refunded,cancelled)"),
    admin.from("keep_delivery_events").select("purchase_id,keep_id,delivered_at,email_state,email_sent_at").in("keep_id",owned),
  ]);
  const first=ensure(firstRes)??[], purchases=ensure(purchaseRes)??[], delivery=ensure(deliveryRes)??[];
  const purchaseIds=purchases.map(p=>p.id);
  const shipped=purchaseIds.length ? ensure(await admin.from("keep_fulfillment").select("purchase_id,shipped,shipping_carrier,tracking_number").in("purchase_id",purchaseIds))??[] : [];
  const activities=Object.fromEntries(owned.map(id=>[id,{
    firstExperiencedAt:first.find(x=>x.keep_id===id)?.first_experienced_at??null,
    shipments:purchases.filter(x=>x.keep_id===id).map(p=>{
      const f=shipped.find(x=>x.purchase_id===p.id);
      const d=delivery.find(x=>x.purchase_id===p.id);
      return {purchaseId:p.id,shipped:!!f?.shipped,shippedAt:p.shipped_at??null,carrier:f?.shipping_carrier??null,tracking:f?.tracking_number??null,deliveredAt:d?.delivered_at??null,emailSent:!!d?.email_sent_at};
    }),
  }]));
  return {activities};
}
// Only a confirmed delivery event may send an email. A transactional state
// claim prevents two operators or repeated requests from sending twice.
async function sendDeliveryEmail(event:DeliveryEvent, ownerId:string, recipientName:string|null) {
  if(!emailRetryable(event.email_state)) return event.email_state;
  const claim=ensure(await admin.from("keep_delivery_events").update({email_state:"sending",email_attempted_at:new Date().toISOString()})
    .eq("purchase_id",event.purchase_id).in("email_state",["pending","failed","unconfigured"]).select("purchase_id").maybeSingle());
  if(!claim) return (ensure(await admin.from("keep_delivery_events").select("email_state").eq("purchase_id",event.purchase_id).single())).email_state as EmailState;
  let state:EmailState="failed";
  let accepted=false;
  try {
    const key=Deno.env.get("RESEND_API_KEY"), from=Deno.env.get("KEEP_EMAIL_FROM");
    if(!key||!from) state="unconfigured";
    else {
      const {data:{user},error}=await admin.auth.admin.getUserById(ownerId);
      if(error||!user?.email||!user.email_confirmed_at) state="failed";
      else {
        try {
          const response=await fetch("https://api.resend.com/emails",{
            method:"POST",signal:AbortSignal.timeout(15_000),
            headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"keep-delivery/"+event.purchase_id},
            body:JSON.stringify({from,to:[user.email],...deliveryEmail(recipientName)}),
          });
          if(response.ok){accepted=true;state="sent";}
          // An uncertain network/provider response must not lead to blind resends.
          else state=response.status>=500||response.status===409?"unknown":"failed";
        }catch{state="unknown";}
      }
    }
  }catch{state="failed";}
  ensure(await admin.from("keep_delivery_events").update({email_state:state,email_sent_at:accepted?new Date().toISOString():null}).eq("purchase_id",event.purchase_id).eq("email_state","sending"));
  return state;
}

const prefsTable = "keep_notification_preferences";
const emailConfigured = () => !!(Deno.env.get("RESEND_API_KEY") && Deno.env.get("KEEP_EMAIL_FROM"));
type Preferences = { keep_id:string; ready_emails:string[]; ready_state:EmailState; first_open_enabled_at:string|null; first_open_state:EmailState };
const getPreferences = async (keepId:string) => ensure(await admin.from(prefsTable).select("*").eq("keep_id",keepId).maybeSingle()) as Preferences|null;
function preferenceView(p:Preferences|null, firstExperiencedAt:string|null) {
  return { readyEmails:p?.ready_emails??[], readyState:p?.ready_state??"pending", firstOpen:!!p?.first_open_enabled_at, firstOpenState:p?.first_open_state??"pending", firstExperiencedAt, emailConfigured:emailConfigured() };
}
async function sendEmail(to:string, message:{subject:string;text:string}, idempotencyKey:string):Promise<EmailState> {
  if(!emailConfigured())return "unconfigured";
  try {
    const response=await fetch("https://api.resend.com/emails",{
      method:"POST",signal:AbortSignal.timeout(12000),
      headers:{Authorization:"Bearer "+Deno.env.get("RESEND_API_KEY"),"Content-Type":"application/json","Idempotency-Key":idempotencyKey},
      body:JSON.stringify({from:Deno.env.get("KEEP_EMAIL_FROM"),to:[to],...message}),
    });
    return response.ok?"sent":response.status>=500||response.status===409?"unknown":"failed";
  } catch { return "unknown"; }
}
async function sendFirstOpen(keepId:string, ownerId:string, experiencedAt:string) {
  const p=await getPreferences(keepId);
  if(!p || !shouldNotifyFirstOpen(p.first_open_enabled_at,experiencedAt,p.first_open_state))return;
  // Claim atomically, and ensure opt-in has not been changed during the read.
  const claim=ensure(await admin.from(prefsTable).update({first_open_state:"sending"}).eq("keep_id",keepId)
    .eq("first_open_enabled_at",p.first_open_enabled_at!).in("first_open_state",["pending","failed","unconfigured"]).select("keep_id").maybeSingle());
  if(!claim)return;
  let state:EmailState="failed";
  try{
    const {data:{user}}=await admin.auth.admin.getUserById(ownerId);
    if(user?.email&&user.email_confirmed_at)state=await sendEmail(user.email,firstOpenEmail(),"keep-first-open/"+keepId);
  }catch{state="failed";}
  ensure(await admin.from(prefsTable).update({first_open_state:state}).eq("keep_id",keepId).eq("first_open_state","sending"));
}
async function sendReady(keepId:string,ownerId:string) {
  const p=await getPreferences(keepId);
  if(!p?.ready_emails.length||readyNotificationLocked(p.ready_state))return;
  // The online publication (not an MP4 job) is the completed gift.
  const keep=ensure(await admin.from("keeps").select("recipient_token,published_project").eq("id",keepId).eq("owner_id",ownerId)
    .eq("status","ready").not("published_at","is",null).maybeSingle());
  if(keep?.published_project?.voiceMode!=="together"||!keep.recipient_token)return;
  // The resolver verifies the exact manifest and signs every owned source.
  const resolved=await fetch(url+"/functions/v1/keep-publish",{
    method:"POST",headers:{apikey:anonKey,Authorization:"Bearer "+Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),"Content-Type":"application/json"},
    body:JSON.stringify({action:"resolve",token:keep.recipient_token,includeArchive:false}),
    signal:AbortSignal.timeout(20_000),
  });
  if(!resolved.ok)return;
  const {project}=await resolved.json();
  if(project?.voiceMode!=="together"||!project.voiceUrl||!project.memories?.length||project.memories.some((m:{url?:string})=>!m.url))return;
  // Claim and read the audience in the same statement. Once an attempt starts
  // freeze that list permanently so retries cannot resend to different people.
  const claim=ensure(await admin.from(prefsTable).update({ready_state:"sending"}).eq("keep_id",keepId)
    .in("ready_state",["pending","unconfigured"]).not("ready_emails","eq","{}").select("ready_emails").maybeSingle());
  if(!claim)return;
  const states=await Promise.all((claim.ready_emails as string[]).map((email,index)=>sendEmail(email,readyEmail(),"keep-ready/"+keepId+"/"+index)));
  const state:EmailState=states.every(s=>s==="sent")?"sent":states.every(s=>s==="unconfigured")?"unconfigured":
    states.every(s=>s==="failed")?"failed":"unknown";
  ensure(await admin.from(prefsTable).update({ready_state:state}).eq("keep_id",keepId).eq("ready_state","sending"));
}
function scheduleNotification(task:Promise<void>) {
  // Email outages must never block the film or recipient playback.
  const work=task.catch(()=>console.error("Keep optional notification failed"));
  const runtime=(globalThis as unknown as {EdgeRuntime?:{waitUntil:(p:Promise<void>)=>void}}).EdgeRuntime;
  if(runtime){runtime.waitUntil(work);return Promise.resolve();}
  return work;
}

Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS") return new Response(null,{headers:cors});
  if(req.method!=="POST") return fail("Method not allowed",405);
  try{
    const raw=await req.text();
    if(raw.length>32_000) return fail("Request too large",413);
    let body;try{body=JSON.parse(raw);}catch{return fail("Invalid request");}
    if(body?.action==="first-experience"){
      const validation=await fetch(url+"/functions/v1/keep-publish",{
        method:"POST",headers:{apikey:anonKey,Authorization:"Bearer "+Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),"Content-Type":"application/json"},
        body:JSON.stringify({action:"validate-view",token:body.token}),signal:AbortSignal.timeout(10_000),
      });
      if(!validation.ok)return fail("Viewing link expired",410);
      const {keepId}=await validation.json();
      if(!uuid(keepId))return fail("Invalid viewing link",404);
      // A signed-in creator's views must not count. An invalid/expired supplied
      // login fails closed rather than misclassifying the creator as a recipient.
      const viewer=await identity(req);
      if(req.headers.has("Authorization")&&!viewer) return fail("Session could not be verified",401);
      const keep=ensure(await admin.from("keeps").select("id,owner_id").eq("id",keepId).eq("status","ready").not("published_at","is",null).maybeSingle());
      if(!keep) return fail("Keep unavailable",404);
      if(viewer?.user.id!==keep.owner_id) {
        ensure(await admin.from("keep_first_experiences").upsert({keep_id:keep.id},{onConflict:"keep_id",ignoreDuplicates:true}));
        const first=ensure(await admin.from("keep_first_experiences").select("first_experienced_at").eq("keep_id",keep.id).single());
        await scheduleNotification(sendFirstOpen(keep.id,keep.owner_id,first.first_experienced_at));
      }
      // Never return a timestamp, owner, viewer identity or tracking data publicly.
      return reply({ok:true});
    }
    if(body?.action==="notify-ready-worker"){
      // Only the trusted publishing or render service can dispatch existing opt-in notices.
      // Never accept a supplied owner or audience from this internal request.
      if(req.headers.get("Authorization")!=="Bearer "+Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"))return fail("Unauthorized",401);
      if(!uuid(body.keepId))return fail("Invalid Keep");
      const keep=ensure(await admin.from("keeps").select("id,owner_id").eq("id",body.keepId).maybeSingle());
      if(keep)await scheduleNotification(sendReady(keep.id,keep.owner_id));
      return reply({ok:true});
    }
    const actor=await identity(req);
    if(!actor) return fail("Sign in to Keep",401);
    if(["notification-settings","save-notification-settings","notify-ready"].includes(body?.action)){
      if(!uuid(body.keepId))return fail("Invalid Keep");
      const keep=ensure(await admin.from("keeps").select("id,owner_id").eq("id",body.keepId).eq("owner_id",actor.user.id).maybeSingle());
      if(!keep)return fail("Keep unavailable. Save your draft and try again.",404);
      if(body.action==="notify-ready"){
        await scheduleNotification(sendReady(keep.id,actor.user.id));
        return reply({ok:true});
      }
      const first=ensure(await admin.from("keep_first_experiences").select("first_experienced_at").eq("keep_id",keep.id).maybeSingle());
      let prefs=await getPreferences(keep.id);
      if(body.action==="save-notification-settings"){
        const emails=parseReadyEmails(body.readyEmails);
        if(emails===null||typeof body.firstOpen!=="boolean")return fail("Enter up to 10 valid email addresses.");
        if((emails.length||body.firstOpen)&&!actor.user.email_confirmed_at)return fail("Verify your account email first.",403);
        if(!prefs){
          ensure(await admin.from(prefsTable).upsert({keep_id:keep.id},{onConflict:"keep_id",ignoreDuplicates:true}));
          prefs=await getPreferences(keep.id);
        }
        if(!prefs)return fail("Unable to save notification settings",503);
        if(!readyNotificationLocked(prefs.ready_state)&&prefs.ready_state!=="failed"){
          ensure(await admin.from(prefsTable).update({ready_emails:emails}).eq("keep_id",keep.id).in("ready_state",["pending","unconfigured"]));
        }
        if(!readyNotificationLocked(prefs.first_open_state)){
          const enabledAt=body.firstOpen ? prefs.first_open_enabled_at??(!first?new Date().toISOString():null) : null;
          ensure(await admin.from(prefsTable).update({first_open_enabled_at:enabledAt}).eq("keep_id",keep.id).in("first_open_state",["pending","failed","unconfigured"]));
        }
        await sendReady(keep.id,actor.user.id).catch(()=>console.error("Keep ready notification failed"));
        prefs=await getPreferences(keep.id);
      }
      return reply(preferenceView(prefs,first?.first_experienced_at??null));
    }
    if(body?.action==="owner-status"){
      if(!Array.isArray(body.keepIds)||body.keepIds.length>100||!body.keepIds.every(uuid)) return fail("Invalid Keeps");
      const status=await ownerStatus(actor.user.id,[...new Set<string>(body.keepIds)]);
      // Resume a missed notification dispatch after a lost finishing response.
      // Existing Keeps without opt-in have no preference row and send nothing.
      const owned=Object.keys(status.activities);
      if(owned.length){
        await scheduleNotification((async()=>{
          const rows=ensure(await admin.from(prefsTable).select("keep_id").in("keep_id",owned)
            .in("ready_state",["pending","unconfigured"]).not("ready_emails","eq","{}"))??[];
          for(const row of rows)await sendReady(row.keep_id,actor.user.id);
        })());
      }
      return reply(status);
    }
    if(!["admin-list","confirm-delivery","retry-delivery-email"].includes(body?.action)) return fail("Unknown action",404);
    const permitted=ensure(await actor.client.rpc("keep_is_admin"));
    if(permitted!==true) return fail("Operator access required",403);
    if(body.action==="admin-list"){
      const list=ensure(await admin.from("keep_fulfillment").select("purchase_id,order_reference,recipient_name,shipping_carrier,tracking_number,shipped,keep_purchases!inner(id,keep_id,owner_id,status,shipped_at)").eq("shipped",true).not("keep_purchases.status","in","(refunded,cancelled)").order("updated_at",{ascending:false}).limit(100))??[];
      const ids=list.map(f=>f.purchase_id);
      const events=ids.length ? ensure(await admin.from("keep_delivery_events").select("purchase_id,delivered_at,email_state,email_sent_at").in("purchase_id",ids))??[] : [];
      return reply({emailConfigured:!!(Deno.env.get("RESEND_API_KEY")&&Deno.env.get("KEEP_EMAIL_FROM")),shipments:list.map(f=>{
        const purchase=Array.isArray(f.keep_purchases)?f.keep_purchases[0]:f.keep_purchases;
        return {purchaseId:f.purchase_id,orderReference:f.order_reference,recipientName:f.recipient_name,carrier:f.shipping_carrier,tracking:f.tracking_number,shippedAt:purchase?.shipped_at??null,canConfirm:canConfirmDelivery(f,purchase),delivery:events.find(e=>e.purchase_id===f.purchase_id)??null};
      })});
    }
    if(!uuid(body.purchaseId)) return fail("Invalid order");
    const [shipmentResult,purchaseResult]=await Promise.all([
      admin.from("keep_fulfillment").select("purchase_id,shipped,shipping_carrier,tracking_number").eq("purchase_id",body.purchaseId).maybeSingle(),
      admin.from("keep_purchases").select("id,keep_id,owner_id,status,shipped_at,paid_at").eq("id",body.purchaseId).maybeSingle(),
    ]);
    const shipment=ensure(shipmentResult),purchase=ensure(purchaseResult);
    if(!canConfirmDelivery(shipment,purchase)||!purchase?.keep_id||!purchase.owner_id) return fail("Order must be shipped with confirmed tracking before delivery can be recorded",409);
    const keep=ensure(await admin.from("keeps").select("id,owner_id,recipient_name").eq("id",purchase.keep_id).eq("owner_id",purchase.owner_id).eq("status","ready").not("published_at","is",null).maybeSingle());
    if(!keep) return fail("This order is not linked to its creator's published Keep",409);
    let event=ensure(await admin.from("keep_delivery_events").select("*").eq("purchase_id",purchase.id).maybeSingle()) as DeliveryEvent|null;
    if(body.action==="confirm-delivery"){
      if(!event){
        const deliveredAt=validDeliveryDate(body.deliveredAt,purchase.shipped_at??purchase.paid_at);
        if(!deliveredAt) return fail("Use the delivery date and time shown by the carrier");
        ensure(await admin.from("keep_delivery_events").upsert({purchase_id:purchase.id,keep_id:keep.id,delivered_at:deliveredAt,confirmation_source:"carrier_verified_operator"},{onConflict:"purchase_id",ignoreDuplicates:true}));
        event=ensure(await admin.from("keep_delivery_events").select("*").eq("purchase_id",purchase.id).single()) as DeliveryEvent;
      } else return reply({delivery:event}); // confirmation is immutable and cannot resend email
    }else if(!event) return fail("Delivery has not been confirmed",409);
    if(event.keep_id!==keep.id) return fail("Order association changed",409);
    await sendDeliveryEmail(event,purchase.owner_id,keep.recipient_name);
    return reply({delivery:ensure(await admin.from("keep_delivery_events").select("*").eq("purchase_id",purchase.id).single())});
  }catch{
    return fail("Gift updates could not be completed. Please retry or check the order status.",503);
  }
});
