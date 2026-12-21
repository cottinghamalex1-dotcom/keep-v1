import assert from "node:assert/strict";
import { sandboxExpertReview } from "./keep-expert-review-checkout.ts";
const sandbox="https://fypbcagmxsxghsuurpeg.supabase.co";
const keepId="10000000-0000-4000-8000-000000000001";
const ownerId="10000000-0000-4000-8000-000000000002";
const purchaseId="10000000-0000-4000-8000-000000000003";
const attemptId="10000000-0000-4000-8000-000000000004";
const purchase={id:purchaseId,status:"reserved",sandbox_review_offer:true,stripe_checkout_session_id:"cs_test_base1",stripe_payment_intent_id:"pi_base1"};
const review={id:attemptId,purchase_id:purchaseId,state:"pending",source:"production",stripe_session:null,created_at:new Date().toISOString()};
const calls=[];
let currentReview;
const makeTable=(table)=>{
  let changes;
  const q={select(){return q},eq(){return q},in(){return q},is(){return q},update(v){changes=v;return q},
    async maybeSingle(){return {data:table==="keep_purchases"?purchase:currentReview,error:null}},
    then(resolve){if(changes&&currentReview)Object.assign(currentReview,changes);return Promise.resolve({data:null,error:null}).then(resolve)}
  };
  return q;
};
const deps={endpoint:sandbox,stripeKeyIsRestrictedTest:true,enabled:true,priceId:"price_review",
  db:{from:makeTable,async rpc(name,args){
    calls.push({name,args});
    if(name==="keep_sandbox_review_begin"){currentReview??={...review};return {data:currentReview,error:null};}
    if(name==="keep_sandbox_review_request_refund"){assert.equal(args.p_keep,keepId);currentReview.state="refund_pending";return {data:currentReview,error:null};}
    if(name==="keep_sandbox_review_settle"){assert.equal(args.p_subtotal,497);currentReview.state="paid";return {data:true,error:null};}
    throw Error(name);
  }},
  async stripe(url,init){
    calls.push({url,init});
    if(url==="/prices/price_review")return {livemode:false,active:true,unit_amount:497,currency:"usd",tax_behavior:"exclusive",type:"one_time"};
    if(url==="/checkout/sessions/cs_test_base1")return {livemode:false,payment_status:"paid",payment_intent:"pi_base1",customer:"cus_base1"};
    if(url.startsWith("/payment_intents/pi_base1"))return {livemode:false,status:"succeeded",latest_charge:{amount_refunded:0,disputed:false}};
    if(url==="/checkout/sessions"){
      assert.equal(init.headers["Idempotency-Key"],"qa-review-"+attemptId);
      const data=new URLSearchParams(init.body);
      assert.equal(data.get("line_items[0][quantity]"),"1");
      assert.equal(data.get("line_items[0][price]"),"price_review");
      assert(data.get("cancel_url").includes("expert_review=cancelled"));
      assert(data.get("success_url").includes("expert_review=success"));
      return {livemode:false,id:"cs_test_review1",url:"https://checkout.stripe.com/test",status:"open"};
    }
    if(url==="/checkout/sessions/cs_test_review1")return {livemode:false,id:"cs_test_review1",url:"https://checkout.stripe.com/test",status:"open",amount_total:497,payment_intent:"pi_review1",metadata:{keep_action:"qa_expert_review",attempt_id:attemptId,purchase_id:purchaseId}};
    if(url==="/refunds"){
      const data=new URLSearchParams(init.body);
      assert.equal(data.get("payment_intent"),"pi_review1");
      assert.notEqual(data.get("payment_intent"),purchase.stripe_payment_intent_id);
      assert.equal(data.get("amount"),"497");
      assert.equal(init.headers["Idempotency-Key"],"qa-review-refund-"+attemptId);
      return {id:"re_review1",payment_intent:"pi_review1",amount:497,currency:"usd",status:"succeeded",metadata:{qa_review_attempt:attemptId}};
    }
    throw Error(url);
  },
  async owner(){return {id:ownerId,email_confirmed_at:new Date().toISOString()};}
};
const req=new Request("https://sandbox.invalid");
let handler=sandboxExpertReview({...deps,endpoint:"https://lwkzhpwugtosbidxvdcr.supabase.co"});
assert(!handler.available());
await assert.rejects(()=>handler.handle(req,{action:"expert-review-start",keepId}));
assert.equal(calls.length,0);
handler=sandboxExpertReview(deps);
assert(handler.available());
assert.deepEqual((await handler.handle(req,{action:"expert-review-status",keepId})).body,{state:"none",available:true});
assert.equal(calls.length,0);
let x=await handler.handle(req,{action:"expert-review-start",keepId});
assert.equal(x.body.sessionId,"cs_test_review1");
assert.equal(currentReview.stripe_session,"cs_test_review1");
x=await handler.handle(req,{action:"expert-review-start",keepId});
assert.equal(x.body.sessionId,"cs_test_review1");
assert.equal(calls.filter(c=>c.url==="/checkout/sessions").length,1);
currentReview.state="paid";
const postCount=calls.length;
assert.equal((await handler.handle(req,{action:"expert-review-start",keepId})).status,409);
assert.equal(calls.length,postCount);
console.log("Mock checkout: production target blocked, no charge on status, one test session despite repeated attempts, paid order blocked.");
currentReview.stripe_intent="pi_review1";
assert.equal((await handler.handle(req,{action:"expert-review-refund",keepId})).body.state,"reversed");
assert.equal(currentReview.stripe_refund,"re_review1");
assert.equal(calls.filter(c=>c.url==="/refunds").length,1);
console.log("Mock refund: exactly 497 cents to stand-alone review intent; base intent untouched.");
