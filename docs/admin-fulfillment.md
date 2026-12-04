# Keep Admin fulfillment

Open the Orders workspace at admin.mykeepcard.com. Open orders are the default view; narrow to Production, Ready to ship, Waiting, On hold, or Shipped as needed.

1. A verified paid purchase needs a ready, published Keep and creator approval before production can begin.
2. View the published engraving artwork, compare all text and card quantities, and record the artwork review. Download the intended SVG for each card style and engrave the correct quantity.
3. Inspect every finished card. Mark the engraving inspection passed only when the design, alignment, legibility, card count and finish are correct.
4. Program every NFC card with the displayed permanent recipient link. Tap each card and verify the correct published Keep and media.
5. Pack and seal the order; save the shipping address, packed weight in ounces, and outside parcel dimensions in inches.
6. In Ready to ship, export eligible addresses to Pirate Ship. Upload the CSV using the corresponding address columns; enter parcel measurements when buying postage. Print the 4 × 6 label. Save the carrier and tracking number. Do not buy another label for an order with an existing tracking number.
7. Only mark shipped after actual carrier handoff. Shipment automatically stamps the verified purchase as shipped and enables the existing delivery workflow.

If a card fails, put the order on hold. For physical rework, restart checks, remake affected cards, then resume. If artwork has changed since it was engraved, restart production checks before engraving the latest design. No hold or ineligible purchase can progress. Shipped orders cannot be reopened.

Pirate Ship remains an external postage workflow: the dashboard neither buys postage nor creates carrier tracking automatically. The restricted CSV contains only shipping addresses and order references; the separate all-order export remains an internal operations report and must be handled privately. The CSV is revalidated against the latest orders before export.

The database migration adds review/QA/parcel fields and a protected trigger. Customer approval still belongs to verified commerce, not administrators. A synthetic rollback-only SQL verification is in `scripts/qa/keep-fulfillment-workflow.sql`; frontend tests are in `src/test/keep-fulfillment-workflow.test.ts` and `src/test/keep-admin-dashboard.test.tsx`.
