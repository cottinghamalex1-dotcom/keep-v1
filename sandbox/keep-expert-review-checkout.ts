import { exactTestSession, paidExpertReview, refundableCartReview, isExactExpertRefund, EXPERT_REVIEW_CENTS, EXPERT_REVIEW_ACTION } from "./keep-expert-review.ts";
const qaOrigin = "https://keep-v1-git-keep-expert-review-sandbox-keep23.vercel.app";
const qaProject = "https://fypbcagmxsxghsuurpeg.supabase.co";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
export function sandboxExpertReview(d:{
  endpoint:string;stripeKeyIsRestrictedTest:boolean;enabled:boolean;priceId:string;
  db:any;stripe:(url:string,init?:RequestInit)=>Promise<any>;
  owner:(req:Request)=>Promise<{id:string;email_confirmed_at?:string}|null>;
}){
  const correctTarget=d.endpoint.replace(/\/$/,"")===qaProject&&d.stripeKeyIsRestrictedTest;
  const available=()=>correctTarget&&d.enabled&&d.priceId.startsWith("price_");
  const disabled=()=>{if(!correctTarget)throw Error("Only the isolated Keep sandbox can process an expert review.");};
  async function validPrice(){
    if(!available())return false;
    const p=await d.stripe("/prices/"+encodeURIComponent(d.priceId));
    return p.active===true&&p.livemode===false&&p.currency==="usd"&&p.unit_amount===EXPERT_REVIEW_CENTS
      &&p.type==="one_time"&&p.tax_behavior==="exclusive";
  }
  async function reconcile(sessionId:string,failed=false){
    disabled();
    if(!exactTestSession(sessionId))throw Error("Not a sandbox checkout.");
    const s=await d.stripe("/checkout/sessions/"+encodeURIComponent(sessionId));
    const m=s?.metadata??{};
    if(s.id!==sessionId||s.livemode!==false||m.keep_action!==EXPERT_REVIEW_ACTION||!uuid(m.attempt_id))
      throw Error("Invalid expert review checkout.");
    const {data:a,error}=await d.db.from("keep_sandbox_expert_reviews").select("*").eq("id",m.attempt_id).maybeSingle();
    if(error||!a||a.source!=="production"||a.purchase_id!==m.purchase_id||(a.stripe_session&&a.stripe_session!==sessionId))
      throw Error("Expert review attempt mismatch.");
    if(a.state==="reversed")return "reversed";
    if(!a.stripe_session){
      const result=await d.db.from("keep_sandbox_expert_reviews").update({stripe_session:sessionId})
        .eq("id",a.id).eq("state","pending").is("stripe_session",null);
      if(result.error)throw result.error;
    }
    if(s.payment_status!=="paid"){
      if(!failed&&s.status!=="expired")return "pending";
      const expired=await d.db.from("keep_sandbox_expert_reviews").update({state:"expired"})
        .eq("id",a.id).eq("stripe_session",sessionId).eq("state","pending");
      if(expired.error)throw expired.error;
      return "expired";
    }
    if(typeof s.payment_intent!=="string")throw Error("No expert review payment reference.");
    const li=await d.stripe("/checkout/sessions/"+encodeURIComponent(sessionId)+"/line_items?limit=2");
    const pi=await d.stripe("/payment_intents/"+encodeURIComponent(s.payment_intent)+"?expand[]=latest_charge");
    if(li.has_more||!Array.isArray(li.data)||!paidExpertReview(s,li.data,pi,{sessionId,purchaseId:a.purchase_id,attemptId:a.id,priceId:d.priceId,standalone:true}))
      throw Error("Expert review payment did not reconcile.");
    const r=await d.db.rpc("keep_sandbox_review_settle",{p_attempt:a.id,p_session:sessionId,p_intent:pi.id,p_subtotal:EXPERT_REVIEW_CENTS});
    if(r.error||r.data!==true)throw Error("Could not record the expert review payment.");
    return "paid";
  }
  async function revoke(intent:string){
    disabled();
    if(!/^pi_[a-zA-Z0-9]+$/.test(intent))return;
    const r=await d.db.from("keep_sandbox_expert_reviews").update({state:"reversed",assigned_reviewer:null})
      .eq("stripe_intent",intent).in("state",["paid","completed","refund_pending"]);
    if(r.error)throw r.error;
  }
  async function checkCartAllocation(a:any){
    if(!exactTestSession(a.stripe_session)||!/^pi_[a-zA-Z0-9]+$/.test(a.stripe_intent))return false;
    const sid=encodeURIComponent(a.stripe_session), id=encodeURIComponent(a.stripe_intent);
    const s=await d.stripe("/checkout/sessions/"+sid);
    const lines=await d.stripe("/checkout/sessions/"+sid+"/line_items?limit=100");
    const i=await d.stripe("/payment_intents/"+id+"?expand[]=latest_charge");
    return lines?.has_more===false&&refundableCartReview(s,lines.data,i,
      {sessionId:a.stripe_session,intentId:a.stripe_intent,priceId:d.priceId});
  }
  async function confirmRefund(r:any,a:any){
    if(!isExactExpertRefund(r,a.id,a.stripe_intent))throw Error("Refund response did not match the $4.97 test review.");
    if(a.stripe_refund&&r.id!==a.stripe_refund)throw Error("Refund reference changed.");
    const state=r.status==="succeeded"?"reversed":"refund_pending";
    const update=await d.db.from("keep_sandbox_expert_reviews").update({state,stripe_refund:r.id})
      .eq("id",a.id).eq("state","refund_pending");
    if(update.error)throw update.error;
    return state;
  }
  async function reconcileRefund(refundId:string){
    disabled();
    if(!/^re_[a-zA-Z0-9]+$/.test(refundId))return false;
    const refund=await d.stripe("/refunds/"+encodeURIComponent(refundId));
    const id=refund.metadata?.qa_review_attempt;
    if(!uuid(id))return false;
    const {data:a,error}=await d.db.from("keep_sandbox_expert_reviews").select("*").eq("id",id).maybeSingle();
    if(error)throw error;
    if(!a||!["refund_pending","reversed"].includes(a.state)||!isExactExpertRefund(refund,a.id,a.stripe_intent))return false;
    if(a.state==="reversed")return a.stripe_refund===refund.id&&refund.status==="succeeded";
    return await confirmRefund(refund,a)==="reversed";
  }
  async function reconcileChargePartial(charge:any){
    disabled();
    // Only this exact one-line refund can bypass the ordinary package refund
    // path. An unrelated or additional refund keeps the existing base holds.
    if(charge?.livemode!==false||charge.refunded!==false||charge.amount_refunded!==EXPERT_REVIEW_CENTS||
      !/^ch_[a-zA-Z0-9]+$/.test(charge.id)||!/^pi_[a-zA-Z0-9]+$/.test(charge.payment_intent))return false;
    const rr=await d.stripe("/refunds?charge="+encodeURIComponent(charge.id)+"&limit=3");
    const refund=rr?.data?.[0];
    if(rr.has_more!==false||rr.data?.length!==1||refund?.payment_intent!==charge.payment_intent)return false;
    return await reconcileRefund(refund.id);
  }
  async function refund(a:any,create:boolean){
    disabled();
    if(!["production","cart"].includes(a?.source)||a.state!=="refund_pending"||!exactTestSession(a.stripe_session)||!/^pi_[a-zA-Z0-9]+$/.test(a.stripe_intent))
      throw Error("No verified sandbox review refund.");
    const checkout=await d.stripe("/checkout/sessions/"+encodeURIComponent(a.stripe_session));
    if(checkout.livemode!==false||checkout.id!==a.stripe_session||checkout.payment_intent!==a.stripe_intent||
       (a.source==="production"&&(checkout.metadata?.keep_action!==EXPERT_REVIEW_ACTION||checkout.metadata?.attempt_id!==a.id||
        checkout.metadata?.purchase_id!==a.purchase_id||checkout.amount_total!==EXPERT_REVIEW_CENTS))||
       (a.source==="cart"&&(checkout.metadata?.keep_source!=="keep-expert-review-testing"||
        checkout.metadata?.expert_review_offer!=="true"||checkout.metadata?.expert_review_opt_in!=="true")))
      throw Error("Refund payment identity mismatch.");
    let r:any;
    if(a.stripe_refund&&/^re_[a-zA-Z0-9]+$/.test(a.stripe_refund))
      r=await d.stripe("/refunds/"+encodeURIComponent(a.stripe_refund));
    else if(create){
      if(a.source==="cart"){
        // If the connection failed after a successful POST, locate the original
        // review refund before another create. Never allocate over other refunds.
        const list=await d.stripe("/refunds?payment_intent="+encodeURIComponent(a.stripe_intent)+"&limit=3");
        const only=list.has_more===false&&list.data?.length===1&&isExactExpertRefund(list.data[0],a.id,a.stripe_intent);
        if(only)return confirmRefund(list.data[0],a);
        if(list.has_more!==false||!Array.isArray(list.data)||list.data.length!==0||!(await checkCartAllocation(a)))
          throw Error("The bundled review refund needs manual allocation. No new refund was sent.");
      }
      const form=new URLSearchParams({payment_intent:a.stripe_intent,amount:String(EXPERT_REVIEW_CENTS),"metadata[qa_review_attempt]":a.id});
      r=await d.stripe("/refunds",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded",
        "Idempotency-Key":"qa-review-refund-"+a.id},body:form.toString()});
    }else return "refund_pending";
    return confirmRefund(r,a);
  }
  async function handle(req:Request,body:Record<string,unknown>){
    disabled();
    const owner=await d.owner(req);
    if(!owner?.email_confirmed_at||!uuid(body.keepId))return {status:401,body:{error:"Sign in with the verified Keep account."}};
    if(!["expert-review-status","expert-review-start","expert-review-refund"].includes(String(body.action)))return {status:400,body:{error:"Invalid expert-review action."}};
    const {data:p,error}=await d.db.from("keep_purchases").select("id,status,sandbox_review_offer,stripe_checkout_session_id,stripe_payment_intent_id")
      .eq("keep_id",body.keepId).eq("owner_id",owner.id).maybeSingle();
    if(error)throw error;
    if(!p?.sandbox_review_offer||!exactTestSession(p.stripe_checkout_session_id))return {status:200,body:{available:false,state:"none"}};
    const prior=await d.db.from("keep_sandbox_expert_reviews").select("*").eq("purchase_id",p.id)
      .in("state",["pending","paid","completed","reversed","refund_pending"]).maybeSingle();
    if(prior.error)throw prior.error;
    const a=prior.data;
    if(body.action==="expert-review-refund"){
      if(a?.state==="paid"&&a.source==="cart"&&!(await checkCartAllocation(a)))return {status:409,body:{error:"This bundled refund needs manual allocation. No payment was changed."}};
      const claim=await d.db.rpc("keep_sandbox_review_request_refund",{p_keep:body.keepId,p_owner:owner.id});
      if(claim.error||!claim.data)return {status:409,body:{error:"This refund needs review by support."}};
      return {status:200,body:{state:await refund(claim.data,true)}};
    }
    if(body.action==="expert-review-status"){
      let state=a?.state??"none";
      if(state==="pending"&&exactTestSession(a.stripe_session)){
        if(body.cancel===true){
          const current=await d.stripe("/checkout/sessions/"+encodeURIComponent(a.stripe_session));
          if(current.livemode===false&&current.status==="open")
            try{await d.stripe("/checkout/sessions/"+encodeURIComponent(a.stripe_session)+"/expire",{method:"POST"});}catch{/* Stripe may have settled in parallel. */}
        }
        state=await reconcile(a.stripe_session);
      }
      if(state==="refund_pending"&&a.stripe_refund)state=await refund(a,false);
      return {status:200,body:{state,available:state==="none"&&available()&&p.status==="reserved"}};
    }
    if((a&&a.state!=="pending")||p.status!=="reserved"||!(await validPrice()))
      return {status:409,body:{error:"An expert review is not available for this order."}};
    const original=await d.stripe("/checkout/sessions/"+encodeURIComponent(p.stripe_checkout_session_id));
    if(original.livemode!==false||original.payment_status!=="paid"||typeof original.customer!=="string"||
       original.payment_intent!==p.stripe_payment_intent_id||typeof original.payment_intent!=="string")
      return {status:409,body:{error:"The original test payment could not be verified."}};
    const pi=await d.stripe("/payment_intents/"+encodeURIComponent(original.payment_intent)+"?expand[]=latest_charge");
    if(pi.livemode!==false||pi.status!=="succeeded"||pi.latest_charge?.amount_refunded!==0||pi.latest_charge?.disputed!==false)
      return {status:409,body:{error:"The original test payment is no longer eligible."}};
    const begin=await d.db.rpc("keep_sandbox_review_begin",{p_keep:body.keepId,p_owner:owner.id});
    const order=begin.data;
    if(begin.error||!order?.id||order.purchase_id!==p.id)throw Error("The review attempt could not be started.");
    if(order.stripe_session){
      if(!exactTestSession(order.stripe_session))throw Error("Could not verify the previous checkout.");
      const s=await d.stripe("/checkout/sessions/"+encodeURIComponent(order.stripe_session));
      if(s.livemode===false&&s.status==="open"&&String(s.url).startsWith("https://checkout.stripe.com/"))return {status:200,body:{url:s.url,sessionId:s.id}};
      await reconcile(order.stripe_session);
      return {status:409,body:{error:"The previous checkout has been reconciled. Reopen your order before retrying."}};
    }
    if(Date.now()-Date.parse(order.created_at)>23*3600000)
      return {status:409,body:{error:"This pending order needs support before another payment attempt."}};
    const back=qaOrigin+"/checkout?keep="+encodeURIComponent(body.keepId)+"&production=1";
    const form=new URLSearchParams({mode:"payment",customer:original.customer,success_url:back+"&expert_review=success",cancel_url:back+"&expert_review=cancelled",
      "line_items[0][price]":d.priceId,"line_items[0][quantity]":"1","automatic_tax[enabled]":"false",integration_identifier:"keep-review-qa-wgfmqcbw"});
    for(const [key,v] of Object.entries({keep_source:"keep-expert-review-testing",keep_action:EXPERT_REVIEW_ACTION,attempt_id:order.id,purchase_id:p.id})){
      form.set("metadata["+key+"]",v);
      form.set("payment_intent_data[metadata]["+key+"]",v);
    }
    const s=await d.stripe("/checkout/sessions",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded","Idempotency-Key":"qa-review-"+order.id},body:form.toString()});
    if(s.livemode!==false||!exactTestSession(s.id)||!String(s.url).startsWith("https://checkout.stripe.com/"))
      throw Error("Checkout did not return an isolated test session.");
    const bind=await d.db.from("keep_sandbox_expert_reviews").update({stripe_session:s.id}).eq("id",order.id).eq("state","pending").is("stripe_session",null);
    if(bind.error)throw bind.error;
    return {status:200,body:{url:s.url,sessionId:s.id}};
  }
  return {available,validPrice,handle,reconcile,revoke,reconcileRefund,reconcileChargePartial,action:EXPERT_REVIEW_ACTION};
}
