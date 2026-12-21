const SOURCE="keep-expert-review-testing";
const ACTION="qa_expert_review";
const id=(value:unknown,prefix:RegExp)=>typeof value==="string"&&prefix.test(value);

type StripeReader=(path:string)=>Promise<any>;
// Called only after a verified sandbox webhook signature; never trust browser
// parameters to claim ownership of a distinct application or legacy payment.
export async function isolatedCandidateOwnsEvent(event:any,stripe:StripeReader):Promise<boolean>{
 if(event?.livemode!==false)return false;
 const object=event?.data?.object??{};
 switch(event.type){
  case "checkout.session.completed":
  case "checkout.session.async_payment_succeeded":
  case "checkout.session.async_payment_failed":
  case "checkout.session.expired":
   return id(object.id,/^cs_test_[a-zA-Z0-9]+$/)&&object.livemode===false&&object.metadata?.keep_source===SOURCE&&
    (!object.metadata.keep_action||object.metadata.keep_action===ACTION);
  case "refund.created":
  case "refund.updated":
   if(!id(object.id,/^re_[a-zA-Z0-9]+$/)||object.amount!==497||object.currency!=="usd"||!id(object.metadata?.qa_review_attempt,/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i))return false;
   break;
  case "charge.refunded":
  case "charge.dispute.created":
   if(object.livemode!==false)return false;
   break;
  default:return false;
 }
 // Refund objects lack a livemode field; the signed event and retrieved PaymentIntent provide that assertion.
 if(!id(object.payment_intent,/^pi_[a-zA-Z0-9]+$/))return false;
 const payment=await stripe("/payment_intents/"+encodeURIComponent(object.payment_intent));
 return payment?.id===object.payment_intent&&payment.livemode===false&&payment.metadata?.keep_source===SOURCE&&
  (!payment.metadata.keep_action||payment.metadata.keep_action===ACTION);
}
