# Paid contributor selection
- Basic ($79): 1 voice; 2 voices require a $20 Signature upgrade, including the card engraving. More than 2 voices: $19 each.
- Signature ($99): 2 voices; each additional unpaid voice costs $19. Already purchased slots remain available, even if fewer people are selected.
- The selector itemizes only the incremental cost. A verified payment is required before the user continues to recording/invites with more voices than paid for.
- Stripe hosted Checkout reuses the original verified Customer, with a saved payment method only when the buyer consented. Never silently charge the saved card. Cancel/decline preserves the draft and previous allowance.
- The separate ledger serializes all contributor upgrades against the same original order, prevents duplicate or concurrent final-touch tier upgrades, and records supplemental totals without issuing a new physical Keep. It quarantines refunded/disputed supplemental payments for human reconciliation.
- Owner-scoped validation and database trigger guard publication and the invite endpoint. Existing unpaid preview stays available while the original checkout is disabled; preview pricing does not imply payment.

## Release checklist
Keep existing checkout and live-payment flags disabled. First deploy the existing Signature-upgrade migration, then the contributor migration in an isolated Supabase sandbox. Verify grants and RLS; deploy keep-contributor-commerce, keep-publish and keep-remote-voices together only after the migrations. Verify the new Edge Function's signed webhook (JWT verification off for Stripe, explicit JWT check for browser): checkout.session.completed / async_payment_succeeded / async_payment_failed / expired, charge.refunded / charge.dispute.created. Set STRIPE_CONTRIBUTOR_WEBHOOK_SECRET in server-only secrets, use a matching restricted sandbox Stripe API key, and verify $20 STRIPE_PRICE_SIGNATURE_UPGRADE and $19 STRIPE_PRICE_EXTRA_VOICE configured as USD one-time tax-exclusive prices. Check tax registrations, tax code, and test tax breakdown before KEEP_STRIPE_TAX_VERIFIED. Only enable KEEP_STRIPE_CHECKOUT_ENABLED and KEEP_CONTRIBUTOR_CHECKOUT_ENABLED in sandbox; turn VITE_KEEP_CONTRIBUTOR_CHECKOUT_READY on for the verified sandbox frontend; the base paid checkout must associate the exact Keep before creation. Do not enable live payments without end-to-end owner approval and successful sandbox checkout/fulfillment validation.

Test:
- Basic 1/2/3/4 = $0/$20/$39/$58; Signature 1/2/3/4 = $0/$0/$19/$38; Signature paid 4 -> 5 = $19.
- Cancel, decline, a pending asynchronous payment, retry, reload, multiple tabs, repeat webhook; no duplicate charges or extra physical orders.
- Prepaid extra slots count; contributor removal does not reduce paid allowance. Creator is the first voice. Both same-device and remote workflows enforce the same allowance.
- Final touches and contributor upgrade cannot both start; base order refund and supplemental refund/dispute block upgrades/paid publication; production cannot approve a still-payable tier upgrade.
- Direct REST publication and remote invitation bypass attempts are rejected for verified payments. Existing creative media/recipient links remain unchanged.
- Before real launch, validate mobile checkout/return, tax and order/fulfillment reconciliation, test mode webhook retry, and correct base checkout reservation.
