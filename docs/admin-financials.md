# Keep Admin — Financials

The Financials workspace is read-only and available only after verified administrator sign-in. It loads live Stripe USD Checkout sessions explicitly tagged for Keep and tier upgrades; it excludes all test-mode payments, other Stripe activity, expired sessions, and failed payments. A separate Edge Function checks the existing verified-email admin allowlist before contacting Stripe. It uses the existing server-side Stripe key; it never returns customer PII or Stripe credentials.

- Gross collected is captured Stripe charge amounts, inclusive of tax and before refunds/fees.
- Retained is gross less cumulative charge refunds. Refunds are allocated to the original payment cohort, not the date refunded; the report is not a cash-flow statement.
- Unpaid pipeline is non-expired open Checkout sessions and completed sessions with processing payments. Totals are provisional and not additional revenue once paid.
- Paid awaiting fulfillment matches open active purchase records to live Stripe sessions (and upgrade attempts by purchase ID), excluding shipped orders. Unmatched purchase counts are explicit.
- Charge fees come from Stripe balance transactions when permitted. Tax/discounts are from original checkout; no refund tax allocation is inferred. Disputed amounts are flagged; no chargeback recovery or payout is inferred.
- Periods use America/Detroit; CSV contains the complete selected period. The report is not profit, a bank balance, or accounting/tax advice.

The existing checkout/webhook logic is untouched. Stripe dashboard remains the authority for bank payouts and reconciliation. Card inventory, materials, packaging, shipping, labor, marketing and other expenses require actual cost data before reporting profit.

If live reporting is unavailable or in test mode, the admin displays the existing verified live-order ledger (gross recorded order totals grouped by original order date). It explicitly leaves current unpaid pipeline, refunds, and fees unavailable. This avoids falsely reporting missing live data as zero. To activate full reporting, configure the dedicated server-only KEEP_STRIPE_REPORTING_KEY with a live restricted key granting read-only Checkout Sessions, PaymentIntents, Charges and Balance Transactions access. This avoids changing the checkout integration; do not send credentials in chat or expose them in browser code.
