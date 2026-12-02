import { activeKeepSession } from "@/lib/keep-cloud";
import { keepCommerceRequest } from "@/lib/keep-commerce-client";
import { secureUpgradeUrl } from "@/lib/keep-signature-upgrade";
import { contributorUpgradeQuote, type ContributorEntitlement } from "../../supabase/functions/keep-contributor-commerce/rules";
export { contributorUpgradeQuote, type ContributorEntitlement };
export type ContributorPaymentStatus = {
  entitlement: ContributorEntitlement | null; required: boolean; available: boolean;
  pending: { targetVoices: number; subtotalCents: number } | null; review: boolean; canUpgradeTier?: boolean;
  signaturePending?: boolean;
};
export async function contributorPaymentRequest(keepId: string, action: "status" | "start" | "cancel", targetVoices?: number, signal?: AbortSignal) {
  const session = await activeKeepSession();
  if (!session) throw new Error("Sign in to verify your Keep package.");
  const result = await keepCommerceRequest<ContributorPaymentStatus & { url?: string }>("/functions/v1/keep-contributor-commerce", session, {
    method: "POST", body: JSON.stringify({ action, keepId, targetVoices }), signal: signal ?? null,
  });
  if (result.url) result.url = secureUpgradeUrl(result.url);
  return result;
}
// Existing preview deployments need no new Stripe endpoint. Verify the original
// owner-scoped purchase from the database; never invent a paid entitlement.
export async function readContributorPayment(keepId: string, signal?: AbortSignal): Promise<ContributorPaymentStatus> {
  try { return await contributorPaymentRequest(keepId,"status",undefined,signal); }
  catch (error) {
    if (signal?.aborted || import.meta.env["VITE_KEEP_CONTRIBUTOR_CHECKOUT_READY"] === "true") throw error;
    const session = await activeKeepSession();
    if (!session) throw error;
    const params = new URLSearchParams({select:"package_tier,voice_count,status", owner_id:"eq."+session.user.id, keep_id:"eq."+keepId, stripe_checkout_session_id:"not.is.null",stripe_payment_intent_id:"not.is.null",paid_at:"not.is.null"});
    const rows = await keepCommerceRequest<{package_tier:"basic"|"signature";voice_count:number;status:string}[]>("/rest/v1/keep_purchases?"+params,session,{signal:signal??null});
    if (!Array.isArray(rows) || rows.length > 1) throw new Error("Couldn't verify your Keep package.");
    const order = rows[0];
    const verified = order && ["paid","reserved","approved","in_production","shipped"].includes(order.status) && ["basic","signature"].includes(order.package_tier);
    return { entitlement:verified?{tier:order.package_tier,paidVoices:order.voice_count}:null, required:!!order, available:false, pending:null,review:!!order&&!verified,canUpgradeTier:false };
  }
}
