import assert from "node:assert/strict";
import { belongsToCandidateReviewOnlyRefund } from "./keep-review-qa-ownership.ts";
const attempt="a2607464-f365-40cb-a3a3-987ef3184b10";
const data={id:"ch_bundle1",payment_intent:"pi_bundle1",currency:"usd",livemode:false,amount:6397,amount_refunded:497,refunded:false};
const event={type:"charge.refunded",livemode:false,data:{object:data}};
const intent={id:data.payment_intent,latest_charge:data.id,livemode:false,currency:"usd",metadata:{keep_source:"keep-expert-review-testing",expert_review_offer:"true",expert_review_opt_in:"true"}};
const refund={id:"re_review1",payment_intent:data.payment_intent,charge:data.id,amount:497,currency:"usd",status:"succeeded",metadata:{qa_review_attempt:attempt}};
const makeProvider=(i=intent,list={has_more:false,data:[refund]})=>{
 const calls=[];
 return {calls,async read(path){calls.push(path);return path.startsWith("/payment_intents/")?i:list;}};
};
const charge=(overrides)=>({...event,data:{object:{...data,...overrides}}});
async function replay(ev,armed=true,provider=makeProvider()){
 const owned=await belongsToCandidateReviewOnlyRefund(ev,provider.read,armed);
 return {normalHandling:owned?[]:["card_additions","find_purchase","hold_base","full_base_if_refunded","tier_attempt"],reads:provider.calls};
}
for(const sample of [
 [event,false], [{...event,livemode:true}], [{...event,type:"charge.dispute.created"}],
 [charge({refunded:true,amount_refunded:6397})], [charge({amount_refunded:1432})],
 [charge({currency:"eur"})],[charge({livemode:true})],[charge({amount:497})],
 [charge({payment_intent:"not-a-pi"})],
]){
 const result=await replay(sample[0],sample[1]);
 assert.equal(result.normalHandling.length,5);
 assert.equal(result.reads.length,0);
}
for(const i of [
 {...intent,metadata:{keep_source:"keep-launch-testing"}},{...intent,livemode:true},
 {...intent,latest_charge:"ch_other"},{...intent,id:"pi_other"},
 {...intent,metadata:{...intent.metadata,expert_review_opt_in:"false"}}
]){
 const result=await replay(event,true,makeProvider(i));
 assert.equal(result.normalHandling.length,5);
 assert.equal(result.reads.length,1);
}
for(const r of [
 {...refund,metadata:{}},{...refund,amount:496},{...refund,charge:"ch_other"},
 {...refund,currency:"eur"},{...refund,status:"pending"}
]){
 const result=await replay(event,true,makeProvider(intent,{has_more:false,data:[r]}));
 assert.equal(result.normalHandling.length,5);
 assert.equal(result.reads.length,2);
}
for(const list of [{has_more:false,data:[refund,refund]},{has_more:true,data:[refund]},{has_more:false,data:[]}]){
 const result=await replay(event,true,makeProvider(intent,list));
 assert.equal(result.normalHandling.length,5);
}
const first=await replay(event);
const second=await replay(event);
assert.equal(first.normalHandling.length,0);
assert.equal(first.reads.length,2);
assert.deepEqual(first,second);
await assert.rejects(()=>belongsToCandidateReviewOnlyRefund(event,async()=>{throw Error("provider unavailable");},true),/provider unavailable/);
console.log("24 sandbox webhook event replay cases passed: exact candidate ownership, retries, existing refund/dispute preservation, and retry on unverified Stripe state.");
