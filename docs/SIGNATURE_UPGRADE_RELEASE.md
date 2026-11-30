# Signature upgrade from final touches

The customer chooses Basic ($79) or Signature ($99) **before** creation. After saving a Keep, the old /checkout URL is now a saved confirmation (edit, experience/share, My Keeps); it no longer shows a second package choice.

The final-touches engraving preview has a single optional $20 Signature upgrade for verified, reserved Basic purchasers. The preview is explicitly labeled as not included with Basic. The order remains Basic if the user skips, cancels, has a declined payment, or the payment is still pending. Additional original cards retain their purchased finish and quantity. Signature customers see engraving included instead of another upsell. No change to media, recipient token, or draft identity.

The upgrade-only payment endpoint takes only the Keep ID and an action. It verifies the signed-in owner's existing Stripe-paid Basic purchase, original successful/unrefunded payment and a server-configured USD $20 tax-exclusive upgrade price. It saves the draft before redirecting. Stripe Checkout reuses the original Stripe Customer; a saved payment method is available only if the original buyer consented to save it. If another card or bank authentication is needed, Stripe handles it. This is not a promise of silent card-on-file charging or a second $99 purchase.

The private attempt ledger serializes each purchase, reuses the same Stripe idempotency key for concurrent requests and retries, and never creates a second charge for a completed upgrade. Only a signed webhook or independently retrieved paid Stripe Session with reconciled currency, line item, subtotal and tax can atomically upgrade the original purchase and fulfillment. Pending purchases cannot advance to approved/production status. An incompatible production/payment change is flagged for review; disputes/refunds are flagged rather than silently reversing physical fulfillment.

## Release gate (must stay closed until verified)

As of the implementation, the production database has no Stripe purchase rows. The original Stripe checkout is staged and intentionally disabled. Do not use a live card for testing.

1. Apply the migration in a sandbox first; verify private ledger/RPC permissions and atomic behavior, including existing production status transitions.
2. Deploy the new Edge Function and configure its own signed Stripe webhook endpoint with Checkout Session completed/async succeeded/async failed/expired and charge refunded/dispute-created events; leave existing checkout webhook routing intact. Do not enable the new endpoint without this webhook.
3. On the original checkout, offer Stripe's explicit consent to save a payment method for future on-session transactions (saved_payment_method_options.payment_method_save=enabled). Verify that customers are created and paid checkout is associated with the exact Keep before creation. Do not reuse an unconsented card.
4. Configure a separate $20 USD one-time tax-exclusive upgrade Stripe Price on the correct taxable product, with the matching sandbox or live Price ID in STRIPE_PRICE_SIGNATURE_UPGRADE. Verify tax settings, registrations, tax code and tax breakdown for the actual destination. Set KEEP_STRIPE_TAX_VERIFIED only after that verification.
5. Configure STRIPE_SIGNATURE_UPGRADE_WEBHOOK_SECRET and a minimally scoped Stripe restricted key in server-only secrets; use the corresponding sandbox key for testing.
6. Enable KEEP_STRIPE_CHECKOUT_ENABLED and KEEP_SIGNATURE_UPGRADE_ENABLED in the sandbox only. KEEP_ALLOW_LIVE_STRIPE_CHARGES remains false until approved end-to-end payment/fulfillment testing. No flags or secrets are modified by this change.
7. Test paid Basic -> $20 plus tax upgrade -> same Keep and same purchase row now Signature, two voice entitlements, same card count, engraving authorized. Exercise saved payment method, unsaved card, 3DS, decline, cancel, offline return, multiple tabs, duplicate webhook, refunded base, paid upgrade refund/dispute, unsupported currency, and expired session retry. Verify admin/fulfillment and first-time mobile Safari experience before release.
8. Deploy the updated keep-publish function with the paid-order gate still closed; when the initial paid workflow is verified, it derives tier and extras from the actual purchase rather than a client-side quote.
