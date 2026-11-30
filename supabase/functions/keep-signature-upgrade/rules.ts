export const UPGRADE_CENTS = 2000;
type PaidOrder = { package_tier: string; status: string; paid_at?: string | null; stripe_checkout_session_id?: string | null; stripe_payment_intent_id?: string | null; basic_engraving_upgrade?: boolean };
export function canUpgrade(order: PaidOrder) {
  return order.package_tier === "basic" && order.status === "reserved" && !!order.paid_at &&
    !!order.stripe_checkout_session_id && !!order.stripe_payment_intent_id && !order.basic_engraving_upgrade;
}
export function settledUpgrade(session: { payment_status: string; mode: string | null; currency: string | null; amount_subtotal: number | null; amount_total: number | null; total_details?: { amount_tax: number } | null; automatic_tax?: { status: string | null } }, lines: { price?: { id: string } | null; quantity: number | null }[], metadata: Record<string, string>, priceId: string) {
  const tax = session.total_details?.amount_tax;
  return metadata["keep_action"] === "signature_upgrade" && session.payment_status === "paid" && session.mode === "payment" &&
    session.currency === "usd" && session.amount_subtotal === UPGRADE_CENTS && typeof tax === "number" && tax >= 0 &&
    session.amount_total === UPGRADE_CENTS + tax && session.automatic_tax?.status === "complete" &&
    !!priceId && lines.length === 1 && lines[0]?.price?.id === priceId && lines[0].quantity === 1;
}
