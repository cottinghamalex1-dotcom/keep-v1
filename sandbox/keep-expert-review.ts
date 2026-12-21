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
