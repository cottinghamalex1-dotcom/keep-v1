# Keep production release — December 5, 2026

This release intentionally separates implementation from opening live sales. Do not switch on live checkout until tax setup, sandbox QA, package/engraving samples, and operational readiness are confirmed.

## Operational stages
- Stripe checkout uses the server's December catalog and rejects inactive/mismatched prices, static payment links, and test-mode payments in production. It collects shipping/email, calculates applicable tax, accepts promotion codes and reconciles the total. Webhook signature is verified with the live signing key from restricted Vault; the browser redirect alone cannot authorize a purchase.
- A paid order is recoverable from the verified account email even if the customer closes the browser. A transaction reserves one Keep, and internal tests remain outside the paid queue.
- The final customer page reviews the film, exact generated SVG(s), quantities and address. Approval stores the SVG payload and revision in the same database transaction that advances the order. A production-approved revision is locked; an administrator can return it before any production checkpoint. The artwork stays retained.
- Paid / published / approved / fulfillment statuses are distinct. Admin Orders follows review, engraving, inspection, NFC programming, NFC testing, packing and shipping. Shipping label purchase remains in Pirate Ship, not automatically charged by Keep.
- Owner receives two internal order milestones. The sole verified admin email is selected in the outbox (optional KEEP_ORDER_ALERT_EMAIL override). Customer receives purchase/invitation, up to three 24/48/72-hour inactivity reminders, film ready, shipment and supported contributor/first-open notifications. The micro-milestone and delivery emails are disabled.

## Safe release sequence
1. Keep production Checkout disabled. Verify the Stripe live destination and signing probe (no charge), catalog, promotion, verified payment reconciliation, and tax settings.
2. Verify the current app and storefront deployments. Enable restricted paid creation only when launch readiness permits; administrator retains test mode, and existing Keeps are preserved.
3. In a separate test Stripe sandbox and separate test database, run each tier, mixed additional-card quantities, HOLIDAY20, address/email, guest close-after-payment and payment redirect; test both successful and canceled/failed upgrades. Never route test orders into production.
4. Verify sender delivery and reply routing, plus staff payment/ready alerts using the isolated QA order. Test the approved artwork with the real card stock and engraving settings, NFC links and packing.
5. Confirm Stripe Tax registrations or the correct tax determination with the business's qualified advisor; set KEEP_STRIPE_TAX_VERIFIED only after that determination.
6. Once ready, set KEEP_STRIPE_CHECKOUT_ENABLED=true, KEEP_ALLOW_LIVE_STRIPE_CHARGES=true, KEEP_SIGNATURE_UPGRADE_ENABLED=true. Enable the paid-creation gate in keep_private.launch_controls (administrator exempt). Monitor the first order and outbox. Disable checkout immediately if payment verification is unhealthy.
7. Use admin dashboard at /admin?order=<internal-purchase-id>. Understand fulfillment is not complete until actual carrier handoff; no delivery-confirmed email is sent.

Rollback-only database smoke tests are in scripts/verify-production-release.sql. They exercise synthetic fixtures inside a subtransaction which is always rolled back; no real payment, email, order or private media is created.
