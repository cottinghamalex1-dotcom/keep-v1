// Supplemental cards are attached to one verified purchase, not a new Keep.
// Only Stripe's independently retrieved paid session can change quantities.
type Dependencies = {
 admin:any; stripe:(path:string,init?:RequestInit)=>Promise<any>;
 signedInUser:(req:Request)=>Promise<any>; reply:(req:Request,data:unknown,status?:number)=>Response;
 webhookSecret:()=>Promise<string>; enabled:()=>boolean; live:boolean; site:string;
 priceFor:(style:string)=>string;
};
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const unit=3900;
export function cardAdditionPaymentMatches(session:any,lines:any,a:any,price:string,live:boolean){
 const tax=session.total_details?.amount_tax;
 const prefix=live?"cs_live_":"cs_test_";
 return session.livemode===live&&typeof session.id==="string"&&session.id.startsWith(prefix)&&
 session.mode==="payment"&&session.status==="complete"&&session.payment_status==="paid"&&session.currency==="usd"&&
 session.amount_subtotal===a.quantity*unit&&a.unit_cents===unit&&Number.isInteger(tax)&&tax>=0&&session.amount_total===a.quantity*unit+tax&&
 !session.payment_link&&!lines.has_more&&lines.data?.length===1&&lines.data[0].price?.id===price&&lines.data[0].quantity===a.quantity&&
 typeof session.payment_intent==="string"&&session.payment_intent.startsWith("pi_");
}
export function createCardAdditionHandlers(d:Dependencies){
 const action=d.live?"card_addition":"qa_card_addition", prefix=d.live?"cs_live_":"cs_test_";
 const db=()=>{if(!d.admin)throw new Error("Order service unavailable");return d.admin;};
 async function reconcile(id:string,failed=false){
  if(!id.startsWith(prefix))throw new Error("Additional card payment environment mismatch");
  const session=await d.stripe("/checkout/sessions/"+encodeURIComponent(id));
  const meta=session.metadata??{};
  if(session.livemode!==d.live||session.id!==id||meta.keep_action!==action||!uuid(meta.attempt_id))throw new Error("Additional card payment identity mismatch");
  const {data:a,error}=await db().from("keep_card_additions").select("*").eq("id",meta.attempt_id).maybeSingle();
  if(error||!a||a.purchase_id!==meta.purchase_id||(a.stripe_session_id&&a.stripe_session_id!==id))throw new Error("Additional card attempt mismatch");
  if(a.state==="paid"||a.state==="review")return a.state;
  if(session.payment_status!=="paid"){
   if(failed||session.status==="expired"){
    const {error:e}=await db().from("keep_card_additions").update({state:"expired",stripe_session_id:id}).eq("id",a.id).eq("state","pending");
    if(e)throw e;
    return "expired";
   }
   return "pending";
  }
  const price=d.priceFor(a.card_style);
  const lines=await d.stripe("/checkout/sessions/"+encodeURIComponent(id)+"/line_items?limit=2");
  if(!price||!cardAdditionPaymentMatches(session,lines,a,price,d.live))throw new Error("Additional card payment amount or price mismatch");
  // Bind the verified session's payment identity before checking the charge,
  // so refund/dispute webhooks can hold this order even during settlement.
  const {error:bindError}=await db().from("keep_card_additions").update({stripe_session_id:id,stripe_payment_intent_id:session.payment_intent}).eq("id",a.id).in("state",["pending","expired"]);
  if(bindError)throw bindError;
  const payment=await d.stripe("/payment_intents/"+encodeURIComponent(session.payment_intent)+"?expand[]=latest_charge");
  if(payment.status!=="succeeded"||payment.livemode!==d.live||payment.amount_received!==session.amount_total||payment.currency!=="usd"||!payment.latest_charge)throw new Error("Additional card payment not verified");
  if(payment.latest_charge.amount_refunded>0||payment.latest_charge.disputed){
   const {error:e}=await db().from("keep_card_additions").update({state:"review",stripe_session_id:id,stripe_payment_intent_id:session.payment_intent,total_cents:session.amount_total,tax_cents:session.total_details.amount_tax}).eq("id",a.id).in("state",["pending","expired"]);
   if(e)throw e;
   const {error:h}=await db().from("keep_fulfillment").update({issue_flag:true}).eq("purchase_id",a.purchase_id);if(h)throw h;
   return "review";
  }
  const ship=session.collected_information?.shipping_details??session.shipping_details;
  const address=ship?.address;
  if(!ship?.name||!address||address.country!=="US")throw new Error("Additional card delivery address missing");
  const {data:state,error:e}=await db().rpc("keep_card_addition_settle",{p_attempt:a.id,p_session:id,p_intent:session.payment_intent,p_total:session.amount_total,p_tax:session.total_details.amount_tax,p_shipping:{name:ship.name,address1:address.line1,address2:address.line2??null,city:address.city,region:address.state,postalCode:address.postal_code,country:address.country}});
  if(e)throw e;
  return state;
 }
 async function handle(req:Request,body:Record<string,unknown>){
  const user=await d.signedInUser(req);
  if(!user?.email_confirmed_at||!user.email||!uuid(body.keepId))return d.reply(req,{error:"Sign in with your verified account."},401);
  const {data:p,error}=await db().from("keep_purchases").select("*").eq("keep_id",body.keepId).eq("owner_id",user.id).maybeSingle();
  if(error||!p?.paid_at||!p.stripe_checkout_session_id?.startsWith(prefix))return d.reply(req,{error:"Verified paid Keep required."},409);
  const pending=async()=>{const {data:a,error:e}=await db().from("keep_card_additions").select("*").eq("purchase_id",p.id).eq("state","pending").maybeSingle();if(e)throw e;return a;};
  const existing=await pending();
  if(body.action==="card-addition-status"){
   if(!existing)return d.reply(req,{pending:false});
   if(existing.stripe_session_id){
    if(body.cancel===true){
     const session=await d.stripe("/checkout/sessions/"+encodeURIComponent(existing.stripe_session_id));
     if(session.status==="open")try{await d.stripe("/checkout/sessions/"+encodeURIComponent(session.id)+"/expire",{method:"POST"});}catch{/* Reconcile a racing payment. */}
    }
    const state=await reconcile(existing.stripe_session_id);
    return d.reply(req,{pending:state==="pending",state});
   }
   return d.reply(req,{pending:true,state:"pending"});
  }
  if(p.status!=="reserved"||!d.enabled()||!(await d.webhookSecret()))return d.reply(req,{error:"Additional card checkout is unavailable for this order."},409);
  const quantity=body.quantity;
  if(typeof quantity!=="number"||!Number.isInteger(quantity)||quantity<1||quantity>10)return d.reply(req,{error:"Choose 1 to 10 additional cards."},400);
  if(existing?.stripe_session_id){
   if(existing.quantity!==quantity)return d.reply(req,{error:"Complete or cancel your existing card checkout first."},409);
   const prior=await d.stripe("/checkout/sessions/"+encodeURIComponent(existing.stripe_session_id));
   if(prior.status==="open"&&prior.livemode===d.live&&prior.id.startsWith(prefix)&&/^https:\/\/checkout\.stripe\.com\//.test(prior.url||""))return d.reply(req,{url:prior.url});
   await reconcile(prior.id);
   return d.reply(req,{refresh:true});
  }
  const original=await d.stripe("/checkout/sessions/"+encodeURIComponent(p.stripe_checkout_session_id));
  if(original.livemode!==d.live||original.id!==p.stripe_checkout_session_id||original.payment_status!=="paid"||original.payment_intent!==p.stripe_payment_intent_id)return d.reply(req,{error:"The original payment could not be verified."},409);
  const payment=await d.stripe("/payment_intents/"+encodeURIComponent(p.stripe_payment_intent_id)+"?expand[]=latest_charge");
  if(payment.status!=="succeeded"||payment.livemode!==d.live||!payment.latest_charge||payment.latest_charge.amount_refunded>0||payment.latest_charge.disputed)return d.reply(req,{error:"The original payment is not eligible."},409);
  const expectedStyle=p.package_tier!=="basic"||p.basic_engraving_upgrade===true?"engraved":"classic";
  const priceId=d.priceFor(expectedStyle);
  const price=priceId?await d.stripe("/prices/"+encodeURIComponent(priceId)):null;
  if(!price?.active||price.unit_amount!==unit||price.currency!=="usd"||price.tax_behavior!=="exclusive"||price.livemode!==d.live)return d.reply(req,{error:"The extra card price is unavailable. Please contact Keep support."},503);
  const {data:a,error:begin}=await db().rpc("keep_card_addition_begin",{p_purchase:p.id,p_owner:user.id,p_quantity:quantity});
  if(begin||!a||a.card_style!==expectedStyle)return d.reply(req,{error:"Another payment is pending or this order is no longer editable."},409);
  if(Date.now()-Date.parse(a.created_at)>23*3600000)return d.reply(req,{error:"An earlier checkout needs review. Please contact Keep support."},409);
  const back=d.site+"/checkout?keep="+encodeURIComponent(body.keepId)+"&production=1";
  const form=new URLSearchParams({mode:"payment",customer_email:user.email,customer_creation:"always",success_url:back+"&cards=complete",cancel_url:back+"&cards=cancelled","line_items[0][price]":priceId,"line_items[0][quantity]":String(a.quantity),"automatic_tax[enabled]":String(d.live),"billing_address_collection":"required","shipping_address_collection[allowed_countries][0]":"US",
    "shipping_options[0][shipping_rate_data][type]":"fixed_amount","shipping_options[0][shipping_rate_data][fixed_amount][amount]":"0","shipping_options[0][shipping_rate_data][fixed_amount][currency]":"usd","shipping_options[0][shipping_rate_data][display_name]":"Ship with your Keep"});
  if(d.live)form.set("integration_identifier","keep-extra-cards-fmrxptca");
  const meta={keep_action:action,purchase_id:p.id,attempt_id:a.id};
  Object.entries(meta).forEach(([k,v])=>{form.set("metadata["+k+"]",String(v));form.set("payment_intent_data[metadata]["+k+"]",String(v));});
  const checkout=await d.stripe("/checkout/sessions",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded","Idempotency-Key":"keep-extra-cards-"+a.id},body:form.toString()});
  if(checkout.livemode!==d.live||!checkout.id?.startsWith(prefix)||!/^https:\/\/checkout\.stripe\.com\//.test(checkout.url||""))throw new Error("Invalid extra card checkout");
  const {error:attach}=await db().from("keep_card_additions").update({stripe_session_id:checkout.id}).eq("id",a.id).eq("state","pending");
  if(attach)throw attach;
  return d.reply(req,{url:checkout.url});
 }
 async function refund(intent:string){
  const {data:a,error}=await db().from("keep_card_additions").select("purchase_id").eq("stripe_payment_intent_id",intent).maybeSingle();
  if(error)throw error;
  if(a){const {error:e}=await db().from("keep_fulfillment").update({issue_flag:true}).eq("purchase_id",a.purchase_id);if(e)throw e;}
 }
 return {action,handle,reconcile,refund};
}
