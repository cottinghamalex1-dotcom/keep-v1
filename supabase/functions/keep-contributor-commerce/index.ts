// Supplemental Checkout only; preserve the original Keep and its paid order.
import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { contributorUpgradeQuote, verifiedContributorOrder } from "./rules.ts";
import { canUpgrade } from "../keep-signature-upgrade/rules.ts";
const env=(name:string)=>Deno.env.get(name)??"";
const key=env("STRIPE_SECRET_KEY"), webhookSecret=env("STRIPE_CONTRIBUTOR_WEBHOOK_SECRET");
const stripe=key?new Stripe(key,{httpClient:Stripe.createFetchHttpClient()}):null;
const admin=createClient(env("SUPABASE_URL"),env("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false}});
const site=(env("KEEP_SITE_URL")||"https://keep-v1.vercel.app").replace(/\/$/,"");
const enabled=()=>!!(stripe&&webhookSecret&&env("STRIPE_PRICE_SIGNATURE_UPGRADE")&&env("STRIPE_PRICE_EXTRA_VOICE")&&env("KEEP_STRIPE_CHECKOUT_ENABLED")==="true"&&env("KEEP_CONTRIBUTOR_CHECKOUT_ENABLED")==="true"&&env("KEEP_STRIPE_TAX_VERIFIED")==="true"&&(/^[sr]k_test_/.test(key)||(/^[sr]k_live_/.test(key)&&env("KEEP_ALLOW_LIVE_STRIPE_CHARGES")==="true")));
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const origins=new Set([site,"http://localhost:5173"]);
const headers=(req:Request)=>({"Access-Control-Allow-Origin":origins.has(req.headers.get("origin")??"")?req.headers.get("origin")!:site,"Access-Control-Allow-Headers":"authorization,apikey,content-type,stripe-signature","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin"});
const reply=(req:Request,d:unknown,status=200)=>Response.json(d,{status,headers:headers(req)});
type Order={id:string;owner_id:string;keep_id:string;status:string;package_tier:"basic"|"signature";voice_count:number;paid_at:string;stripe_checkout_session_id:string;stripe_payment_intent_id:string;basic_engraving_upgrade:boolean};
type Attempt={id:string;purchase_id:string;owner_id:string;keep_id:string;target_voices:number;upgrade_cents:number;extra_voices:number;subtotal_cents:number;state:string;stripe_session_id:string|null;created_at:string};
function check<T>(r:{data:T;error:unknown}):T{if(r.error)throw new Error("Order database request failed");return r.data}
async function orderFor(owner:string,keep:string){return check(await admin.from("keep_purchases").select("id,owner_id,keep_id,status,package_tier,voice_count,paid_at,stripe_checkout_session_id,stripe_payment_intent_id,basic_engraving_upgrade").eq("owner_id",owner).eq("keep_id",keep).not("stripe_checkout_session_id","is",null).maybeSingle()) as Order|null;}
async function pending(id:string){return check(await admin.from("keep_contributor_upgrades").select("*").eq("purchase_id",id).eq("state","pending").maybeSingle()) as Attempt|null;}
async function change(a:Attempt,values:Record<string,unknown>){check(await admin.from("keep_contributor_upgrades").update({...values,updated_at:new Date().toISOString()}).eq("id",a.id).eq("state","pending"));}
function items(a:Attempt){return [...(a.upgrade_cents?[{price:env("STRIPE_PRICE_SIGNATURE_UPGRADE"),quantity:1,unit:2000}]:[]),...(a.extra_voices?[{price:env("STRIPE_PRICE_EXTRA_VOICE"),quantity:a.extra_voices,unit:1900}]:[])];}
async function reconcile(session:Stripe.Checkout.Session,a:Attempt,failed=false){
 if(!stripe||session.metadata?.keep_action!=="contributor_upgrade"||session.metadata.attempt_id!==a.id||session.metadata.purchase_id!==a.purchase_id||session.metadata.keep_id!==a.keep_id||session.metadata.owner_id!==a.owner_id||session.client_reference_id!==a.owner_id||session.mode!=="payment"||session.livemode!==/^[sr]k_live_/.test(key)||(a.stripe_session_id&&a.stripe_session_id!==session.id))throw new Error("Checkout mismatch");
 if(a.state!=="pending")return;
 if(session.status==="expired"||(failed&&session.status==="complete"&&session.payment_status==="unpaid")){await change(a,{state:"expired",stripe_session_id:session.id});return;}
 if(session.payment_status!=="paid")return;
 const intent=typeof session.payment_intent==="string"?session.payment_intent:session.payment_intent?.id,tax=session.total_details?.amount_tax??0;
 if(!intent||session.currency!=="usd"||session.status!=="complete"||session.amount_subtotal!==a.subtotal_cents||session.amount_total!==a.subtotal_cents+tax||session.automatic_tax?.status!=="complete")throw new Error("Payment amount mismatch");
 const lines=await stripe.checkout.sessions.listLineItems(session.id,{limit:10}),expected=items(a);
 if(lines.has_more||lines.data.length!==expected.length||expected.some(i=>!lines.data.some(l=>l.price?.id===i.price&&l.price?.unit_amount===i.unit&&l.quantity===i.quantity)))throw new Error("Line item mismatch");
 const pi=await stripe.paymentIntents.retrieve(intent,{expand:["latest_charge"]}),charge=pi.latest_charge;
 if(pi.status!=="succeeded"||!charge||typeof charge==="string"||charge.amount_refunded>0||charge.disputed){
   await change(a,{state:"review",stripe_session_id:session.id,stripe_payment_intent_id:intent});check(await admin.from("keep_fulfillment").update({issue_flag:true}).eq("purchase_id",a.purchase_id));return;
 }
 check(await admin.rpc("keep_contributor_settle",{p_attempt:a.id,p_session:session.id,p_intent:intent,p_subtotal:a.subtotal_cents,p_total:session.amount_total,p_tax:tax}));
}
async function getStatus(owner:string,keep:string){
 let o=await orderFor(owner,keep);
 if(!o||!verifiedContributorOrder(o))return {entitlement:null,required:!!o||env("KEEP_REQUIRE_STRIPE_PAYMENT")==="true",available:false,pending:null,review:!!o};
 let a=await pending(o.id);
 if(a?.stripe_session_id&&stripe){
   await reconcile(await stripe.checkout.sessions.retrieve(a.stripe_session_id),a);
   o=await orderFor(owner,keep);if(!o||!verifiedContributorOrder(o))throw new Error("Purchase unavailable");
   a=await pending(o.id);
 }
 const signature=check(await admin.from("keep_signature_upgrades").select("state").eq("purchase_id",o.id).maybeSingle());
 const reviews=check(await admin.from("keep_contributor_upgrades").select("id").eq("purchase_id",o.id).eq("state","review").limit(1));
 return {entitlement:{tier:o.package_tier,paidVoices:contributorUpgradeQuote({tier:o.package_tier,paidVoices:o.voice_count},1).paidVoices},
   required:true,available:enabled(),pending:a?{targetVoices:a.target_voices,subtotalCents:a.subtotal_cents}:null,
   review:!!reviews?.length||signature?.state==="review",signaturePending:signature?.state==="pending",canUpgradeTier:canUpgrade(o)};
}
async function originalCustomer(o:Order){
 if(!stripe)throw new Error("Payments unavailable");
 const original=await stripe.checkout.sessions.retrieve(o.stripe_checkout_session_id);
 if(original.payment_status!=="paid"||original.currency!=="usd"||original.mode!=="payment"|| (typeof original.payment_intent==="string"?original.payment_intent:original.payment_intent?.id)!==o.stripe_payment_intent_id)throw new Error("Original payment unavailable");
 const pi=await stripe.paymentIntents.retrieve(o.stripe_payment_intent_id,{expand:["latest_charge"]}),charge=pi.latest_charge;
 if(pi.status!=="succeeded"||!charge||typeof charge==="string"||charge.amount_refunded>0||charge.disputed)throw new Error("Original payment not eligible");
 const customer=typeof original.customer==="string"?original.customer:original.customer?.id;if(!customer)throw new Error("Missing original customer");return customer;
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:headers(req)});
 if(req.method!=="POST")return reply(req,{error:"Method not allowed"},405);
 try{
   if(req.headers.has("stripe-signature")){
     if(!stripe||!webhookSecret)return reply(req,{error:"Webhook unavailable"},503);
     const raw=await req.text();if(raw.length>500000)return reply(req,{error:"Request too large"},413);
     let event:Stripe.Event;try{event=await stripe.webhooks.constructEventAsync(raw,req.headers.get("stripe-signature")!,webhookSecret,undefined,Stripe.createSubtleCryptoProvider());}catch{return reply(req,{error:"Invalid signature"},400);}
     if(["checkout.session.completed","checkout.session.async_payment_succeeded","checkout.session.async_payment_failed","checkout.session.expired"].includes(event.type)){
       const object=event.data.object as Stripe.Checkout.Session;
       if(object.metadata?.keep_action==="contributor_upgrade"){
         const id=object.metadata.attempt_id;if(!uuid(id))throw new Error("Invalid attempt");
         const a=check(await admin.from("keep_contributor_upgrades").select("*").eq("id",id).maybeSingle()) as Attempt|null;
         if(!a)throw new Error("Unknown attempt");await reconcile(await stripe.checkout.sessions.retrieve(object.id),a,event.type==="checkout.session.async_payment_failed");
       }
     }
     if(event.type==="charge.refunded"||event.type==="charge.dispute.created"){
       const object=event.data.object as {payment_intent?:string|{id:string}};const intent=typeof object.payment_intent==="string"?object.payment_intent:object.payment_intent?.id;
       if(intent)check(await admin.rpc("keep_contributor_flag",{p_intent:intent}));
     }
     return reply(req,{received:true});
   }
   const origin=req.headers.get("origin");if(origin&&!origins.has(origin))return reply(req,{error:"Invalid origin"},403);
   const token=req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];if(!token)return reply(req,{error:"Sign in to Keep."},401);
   const {data:{user},error}=await admin.auth.getUser(token);if(error||!user)return reply(req,{error:"Sign in to Keep."},401);
   const body=await req.json();if(!uuid(body.keepId)||!["status","start","cancel"].includes(body.action))return reply(req,{error:"Invalid request"},400);
   const current=await getStatus(user.id,body.keepId);
   if(body.action==="status")return reply(req,current);
   const o=await orderFor(user.id,body.keepId);if(!o||!verifiedContributorOrder(o))return reply(req,{error:"No verified purchase."},402);
   if(body.action==="cancel"){
     const a=await pending(o.id);if(a){if(!stripe||!a.stripe_session_id)return reply(req,{error:"Resume the earlier checkout to recover it before cancelling."},409);
       let s=await stripe.checkout.sessions.retrieve(a.stripe_session_id);if(s.status==="open"){try{s=await stripe.checkout.sessions.expire(s.id)}catch{s=await stripe.checkout.sessions.retrieve(s.id)}}await reconcile(s,a);}
     return reply(req,await getStatus(user.id,body.keepId));
   }
   if(!enabled()||!stripe||current.review||current.signaturePending)return reply(req,{error:"Contributor checkout is not available."},409);
   if(!Number.isSafeInteger(body.targetVoices)||body.targetVoices<2||body.targetVoices>8)return reply(req,{error:"Choose between 2 and 8 contributors."},400);
   const quote=contributorUpgradeQuote({tier:o.package_tier,paidVoices:o.voice_count},body.targetVoices);
   if(!quote.totalCents&&!current.pending)return reply(req,current);
   if(quote.upgrade&&!canUpgrade(o))return reply(req,{error:"This card is not eligible for a Signature upgrade."},409);
   const customer=await originalCustomer(o);
   const a=check(await admin.rpc("keep_contributor_begin",{p_owner:user.id,p_keep:body.keepId,p_target:body.targetVoices})) as Attempt;
   if(a.stripe_session_id){
     const s=await stripe.checkout.sessions.retrieve(a.stripe_session_id);
     if(s.status==="open"&&s.url)return reply(req,{...current,pending:{targetVoices:a.target_voices,subtotalCents:a.subtotal_cents},url:s.url});
     await reconcile(s,a);return reply(req,await getStatus(user.id,body.keepId));
   }
   if(Date.now()-Date.parse(a.created_at)>23*3600000)return reply(req,{error:"Your earlier checkout needs review before retrying. Contact Keep support."},409);
   for(const i of items(a)){
     if(!i.price)throw new Error("Missing price");
     const p=await stripe.prices.retrieve(i.price);
     if(!p.active||p.currency!=="usd"||p.unit_amount!==i.unit||p.type!=="one_time"||p.tax_behavior!=="exclusive"||p.livemode!==/^[sr]k_live_/.test(key))throw new Error("Price mismatch");
   }
   const back=site+"/?resume=1&local="+encodeURIComponent(a.keep_id);
   const metadata={keep_action:"contributor_upgrade",attempt_id:a.id,keep_id:a.keep_id,purchase_id:a.purchase_id,owner_id:a.owner_id};
   const s=await stripe.checkout.sessions.create({mode:"payment",customer,line_items:items(a).map(({price,quantity})=>({price,quantity})),automatic_tax:{enabled:true},billing_address_collection:"required",customer_update:{address:"auto"},success_url:back,cancel_url:back,client_reference_id:a.owner_id,metadata,payment_intent_data:{metadata},integration_identifier:"keep-contributor-upgrade-qrxvtmza"},{idempotencyKey:"keep-contributor-"+a.id});
   await change(a,{stripe_session_id:s.id});
   if(!s.url)throw new Error("Checkout URL missing");
   return reply(req,{...current,pending:{targetVoices:a.target_voices,subtotalCents:a.subtotal_cents},url:s.url});
 }catch{return reply(req,{error:"We couldn't verify or open contributor checkout. Your Keep is safe; please try again."},503);}
});
