export type ContributorEntitlement = { tier: "basic" | "signature"; paidVoices: number };
export function contributorUpgradeQuote(entitlement: ContributorEntitlement, requested: number) {
  if (!Number.isSafeInteger(requested) || requested < 1 || requested > 8) throw new Error("Choose between 1 and 8 contributors.");
  if (!Number.isSafeInteger(entitlement.paidVoices) || entitlement.paidVoices < 1 ||
      !["basic", "signature"].includes(entitlement.tier)) throw new Error("Invalid paid package");
  const paidVoices = Math.max(entitlement.tier === "signature" ? 2 : 1, entitlement.paidVoices);
  const upgrade = entitlement.tier === "basic" && requested > paidVoices;
  const additional = Math.max(0, requested - Math.max(paidVoices, upgrade ? 2 : 1));
  return { paidVoices, requested, upgrade, additional, upgradeCents: upgrade ? 2000 : 0,
    additionalCents: additional * 1900, totalCents: (upgrade ? 2000 : 0) + additional * 1900,
    targetTier: upgrade ? "signature" as const : entitlement.tier, targetVoices: Math.max(paidVoices, requested, upgrade ? 2 : 1) };
}
export function verifiedContributorOrder(order: { package_tier: string; status: string; paid_at?: string | null; stripe_checkout_session_id?: string | null; stripe_payment_intent_id?: string | null }) {
  return ["basic","signature"].includes(order.package_tier) && ["reserved","paid","approved","in_production","shipped"].includes(order.status)
    && !!order.paid_at && !!order.stripe_checkout_session_id && !!order.stripe_payment_intent_id;
}
