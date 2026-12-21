type RefundEvent = {
 livemode?: boolean; type?: string; data?: { object?: any };
};
type StripeRead = (path:string)=>Promise<any>;
const uuid=(v:unknown):boolean=>typeof v==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);

// Install only in the existing isolated sandbox webhook. Never used by live.
// A false result leaves legacy refund processing completely unchanged.
export async function belongsToCandidateReviewOnlyRefund(
 event:RefundEvent,stripe:StripeRead,candidateArmed:boolean,
):Promise<boolean>{
 if(!candidateArmed||event.livemode!==false||event.type!=="charge.refunded")return false;
 const c=event.data?.object;
 if(c?.livemode!==false||c.refunded!==false||c.amount_refunded!==497||c.currency!=="usd"||
    !Number.isSafeInteger(c.amount)||c.amount<=497||
    !/^ch_[a-zA-Z0-9]+$/.test(c.id??"")||!/^pi_[a-zA-Z0-9]+$/.test(c.payment_intent??""))return false;
 const i=await stripe("/payment_intents/"+encodeURIComponent(c.payment_intent));
 const chargeId=typeof i?.latest_charge==="string"?i.latest_charge:i?.latest_charge?.id;
 if(i?.id!==c.payment_intent||i.livemode!==false||i.currency!=="usd"||chargeId!==c.id||
    i.metadata?.keep_source!=="keep-expert-review-testing"||i.metadata?.expert_review_opt_in!=="true"||
    i.metadata?.expert_review_offer!=="true")return false;
 const refunds=await stripe("/refunds?charge="+encodeURIComponent(c.id)+"&limit=3");
 if(refunds?.has_more!==false||!Array.isArray(refunds?.data)||refunds.data.length!==1)return false;
 const r=refunds.data[0];
 return /^re_[a-zA-Z0-9]+$/.test(r?.id??"")&&r.payment_intent===c.payment_intent&&r.charge===c.id&&
    r.amount===497&&r.currency==="usd"&&r.status==="succeeded"&&uuid(r.metadata?.qa_review_attempt);
}
