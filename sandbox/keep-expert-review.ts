export const EXPERT_REVIEW_CENTS = 497;
export const EXPERT_REVIEW_LABEL = "Final review before delivery from a Keep expert";
export const EXPERT_REVIEW_ACTION = "qa_expert_review";

export function exactTestSession(id: unknown): id is string {
  return typeof id === "string" && /^cs_test_[a-zA-Z0-9]+$/.test(id);
}
type ReviewInput = {
  sessionId: string;
  purchaseId: string;
  attemptId: string;
  priceId: string;
  standalone: boolean;
};
// All inputs besides expected IDs come from a server-retrieved Stripe Session,
// line item and Intent/charge; never expose this as a client-authorized control.
export function paidExpertReview(s: any, lines: any[], i: any, x: ReviewInput) {
  const charge=i?.latest_charge;
  const meta=s?.metadata;
  const exactLine=lines.filter(l=>l.price?.id===x.priceId);
  const idsMatch=x.standalone
    ? meta?.keep_action===EXPERT_REVIEW_ACTION&&meta.purchase_id===x.purchaseId&&meta.attempt_id===x.attemptId
    : meta?.expert_review_opt_in==="true"&&meta?.expert_review_offer==="true";
  return exactTestSession(x.sessionId)&&s?.id===x.sessionId&&s.livemode===false&&s.mode==="payment"
    &&s.payment_status==="paid"&&s.currency==="usd"&&typeof s.payment_intent==="string"&&i?.id===s.payment_intent
    &&i.livemode===false&&i.status==="succeeded"&&charge?.livemode===false&&charge?.amount_refunded===0
    &&charge?.disputed===false&&idsMatch&&x.priceId.startsWith("price_")&&exactLine.length===1
    &&exactLine[0].quantity===1&&exactLine[0].amount_subtotal===EXPERT_REVIEW_CENTS
    &&(s.total_details?.amount_discount??0)===0
    &&(!x.standalone||(lines.length===1&&s.amount_subtotal===EXPERT_REVIEW_CENTS&&s.amount_total===EXPERT_REVIEW_CENTS&&i.amount_received===EXPERT_REVIEW_CENTS));
}
export function reviewMediaAllowed(args: {
  paid: boolean; reversed: boolean; caseActive: boolean; reviewerId: string;
  assignedReviewer: string; ownerId: string; consentingOwner: string;
  purchaseId: string; consentingPurchase: string; approvedRevision: string; consentingRevision: string;
}) {
  return args.paid&&!args.reversed&&args.caseActive&&!!args.reviewerId&&args.reviewerId===args.assignedReviewer
    &&!!args.ownerId&&args.ownerId===args.consentingOwner&&!!args.purchaseId&&args.purchaseId===args.consentingPurchase
    &&!!args.approvedRevision&&args.approvedRevision===args.consentingRevision;
}

/**
 * Sandbox cart has no discounts, taxes, or shipping. Auto-refund only when
 * that is proven from Stripe and every cent maps to settled line items.
 * An unrelated partial refund makes allocation ambiguous and needs support.
 */
export function refundableCartReview(session:any, lines:any[], intent:any, expected:{
 sessionId:string; intentId:string; priceId:string;
}) {
 const charge=intent?.latest_charge;
 return session?.metadata?.keep_source==="keep-expert-review-testing"
   &&session.payment_intent===expected.intentId
   &&session.total_details?.amount_tax===0&&session.total_details?.amount_shipping===0
   &&session.total_details?.amount_discount===0
   &&Array.isArray(lines)&&lines.length>=2
   &&lines.every(line=>Number.isSafeInteger(line.amount_subtotal)&&line.amount_subtotal>0&&line.amount_total===line.amount_subtotal)
   &&lines.reduce((sum,l)=>sum+l.amount_subtotal,0)===session.amount_subtotal
   &&session.amount_total===session.amount_subtotal&&session.amount_total>EXPERT_REVIEW_CENTS
   &&intent?.id===expected.intentId&&intent.amount_received===session.amount_total
   &&charge?.amount===session.amount_total&&charge?.currency==="usd"
   &&paidExpertReview(session,lines,intent,{sessionId:expected.sessionId,purchaseId:"",attemptId:"",priceId:expected.priceId,standalone:false});
}

export function isExactExpertRefund(r:any, id:string, intent:string) {
 return typeof r?.id==="string"&&/^re_[a-zA-Z0-9]+$/.test(r.id)
   &&r.payment_intent===intent&&r.amount===EXPERT_REVIEW_CENTS
   &&r.currency==="usd"&&r.metadata?.qa_review_attempt===id;
}
