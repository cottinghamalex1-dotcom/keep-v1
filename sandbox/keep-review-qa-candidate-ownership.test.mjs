import assert from "node:assert/strict";
import { isolatedCandidateOwnsEvent } from "./keep-review-qa-candidate-ownership.ts";
const source="keep-expert-review-testing";
const intent={id:"pi_qa1",livemode:false,metadata:{keep_source:source}};
const owned=(type,object,more={})=>({type,livemode:false,data:{object},...more});
const checkout=(metadata={keep_source:source})=>({id:"cs_test_qatest",livemode:false,metadata});
const refund={id:"re_qa1",amount:497,currency:"usd",metadata:{qa_review_attempt:"a2607464-f365-40cb-a3a3-987ef3184b10"},payment_intent:intent.id};
const charge={id:"ch_qa1",livemode:false,payment_intent:intent.id};
const calls=[];
const good=async path=>{calls.push(path);return intent;};
assert(await isolatedCandidateOwnsEvent(owned("checkout.session.completed",checkout()),good));
assert(await isolatedCandidateOwnsEvent(owned("checkout.session.async_payment_succeeded",checkout({keep_source:source,keep_action:"qa_expert_review"})),good));
assert(await isolatedCandidateOwnsEvent(owned("checkout.session.expired",checkout({keep_source:source,keep_action:"qa_expert_review"})),good));
for(const e of [
 owned("checkout.session.completed",checkout({keep_source:"keep-launch-testing"})),
 owned("checkout.session.completed",checkout({keep_action:"qa_tier_upgrade"})),
 owned("checkout.session.async_payment_failed",checkout({keep_action:"card-addition",keep_source:source})),
 owned("checkout.session.completed",{...checkout(),id:"cs_live_bad"}),
 owned("checkout.session.completed",{...checkout(),livemode:true}),
 owned("checkout.session.completed",checkout(),{livemode:true}),
 owned("refund.updated",{...refund,metadata:{}}),
 owned("refund.created",{...refund,amount:496}),
 owned("payment_intent.succeeded",intent),
])assert(!await isolatedCandidateOwnsEvent(e,good));
assert.equal(calls.length,0);
assert(await isolatedCandidateOwnsEvent(owned("refund.updated",refund),good));
assert(await isolatedCandidateOwnsEvent(owned("charge.refunded",charge),good));
assert(await isolatedCandidateOwnsEvent(owned("charge.dispute.created",charge),good));
for(const p of [
 {...intent,metadata:{keep_source:"keep-launch-testing"}},{...intent,livemode:true},{...intent,id:"pi_wrong"},
 {...intent,metadata:{keep_source:source,keep_action:"qa_tier_upgrade"}}
])assert(!await isolatedCandidateOwnsEvent(owned("charge.refunded",charge),async()=>p));
await assert.rejects(()=>isolatedCandidateOwnsEvent(owned("refund.created",refund),async()=>{throw Error("retry this");}),/retry this/);
console.log("Reciprocal candidate webhook tests passed: all legacy events ignored, candidate charge/refund/dispute/checkout accepted only with matching Stripe ownership, test mode and signed-event assumptions.");
