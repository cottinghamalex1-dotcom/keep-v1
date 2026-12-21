# Expert review QA candidate

**Hosted QA frontend and candidate Edge slugs deployed, checkout disabled.** No paid live path and no effect on production. Existing
Kit/self-review, Made Right Guarantee, and standard production checks remain
included with or without this add-on.

## Candidate files and verified inputs

- The Stripe $4.97 one-time price is `price_1UoxTFPmGrOBZPHwwGoEbfrw`, verified
  `livemode:false` in the separate **Keep — Launch Testing** account. No
  Checkout session or charge was created for this QA feature.
- `keep-expert-review.sql` is sandbox-specific and intentionally outside migrations.
  Run the fixture only under BEGIN/ROLLBACK in project `fypbcagmxsxghsuurpeg`.
  The stock checkout functions elsewhere in this branch are not the candidate.
- `keep-stripe-commerce-index.ts` derives from sandbox Edge v29. Bundle it as
  `index.ts` with the exact current sandbox `card-additions.ts` dependency
  plus `keep-expert-review.ts` and `keep-expert-review-checkout.ts`.
- `keep-production-index.ts` derives from sandbox Edge v9. Bundle with the
  exact existing isolated assets, schema, and renderer dependencies; do not
  substitute production dependencies.
- The sandbox cart option is capability-gated. The final approval dialog
  checks the test order's server state, and separate expert review payment
  accepts only an isolated sandbox origin and sandbox-issued auth token.

## Gates before a hosted test

1. Use a separate QA release artifact with an exact Supabase URL and publishable
   key for **fypbcagmxsxghsuurpeg**. Fail the bundle check on production ref
   **lwkzhpwugtosbidxvdcr** or any live payment route in the browser bundle.
   The preview build rewrites those defaults only on the exact expert-review QA branch. Do not deploy any unstaged source or preview artifact to production.
2. Use the separate v1 candidate functions deployed to the exact sandbox project: `keep-review-qa-commerce` and `keep-review-qa-production`. Existing `keep-stripe-commerce` v29 and `keep-production` v9 were unchanged. Confirm
   restricted key can read the sandbox test Price and that signed Stripe
   webhooks reach test candidate routing. Pin the exact sandbox-only config;
   keep expert checkout flag false until synthetic setup is complete.
   Keep dedicated `KEEP_SANDBOX_EXPERT_REVIEW_WEBHOOK_SECRET` only in sandbox secrets; the baseline webhook secret must never be reused. Arm with `KEEP_SANDBOX_EXPERT_REVIEW_ENABLED` only after staff and isolation are validated.
3. Give only specifically assigned, verified reviewer identities a staff-facing
   entry point and completion action. The candidate database view provides
   a service-role-only queue of eligible order IDs; it is not an authenticated
   reviewer dashboard and provides no media. Issue scoped short-lived access
   only when the reviewed revision matches recorded consent. Add a refund/
   consent-withdrawal recovery path and never send original media in emails
   or Stripe metadata.
4. Run hosted Stripe test cases for all three tiers: no add-on; cart add-on
   and never re-offer; abandoned standalone session; successful standalone;
   replayed event; consent withheld; review assigned/completed; refund/
   dispute; and authorized reviewer access only. Keep tax, shipping, launch,
   and production deployment as separate approved gates.

## Evidence

- SQL applied only inside a rolled-back transaction against the exact isolated
  sandbox using synthetic fixtures. Verified: service-only privileges,
  same-attempt retry, underpayment and live-session rejection, settled retry,
  cart entitlement creation, revision match, approval hold before payment,
  production hold before completion, staff queue and completion release.
  Explicit database check confirmed the feature table did not remain.
- The 22 receipt and revision-access assertions and the mocked checkout
  scenarios ran under Node. No provider session was created by those tests.
  Syntax parsing passed for the three server TypeScript files. Browser verified the candidate Shop loads, hides expert review, and refuses sandbox checkout with all feature gates dark. Reviewer-facing immutable playback and hosted checkout/refunds have not passed yet. The bundled refund controller is implemented for sandbox carts with exact zero tax, shipping, and discount; a taxed, discounted, shipping-bearing, or previously partially refunded order fails closed and needs staff allocation. The mock stand-alone refund verifies exactly 497 cents to its own intent and never touches the package.

### Shared sandbox webhook gate

The legacy sandbox commerce webhook currently shares the Stripe test account
and joins charge/refund events to a purchase by PaymentIntent. A candidate
cart refund therefore can hit legacy handling first and mark the shared
sandbox purchase for operator review, even when the candidate independently
proves that the only refund was the $4.97 review. No automatic code or SQL
override clears that hold: doing so could clear an unrelated manual refund
or dispute. Before enabling hosted tests, prove delivery ownership by routing
only candidate-tagged test PaymentIntents to the candidate handler (and no
legacy handling of those intents), or use fully separate Stripe test account
and Supabase staging DB. Any shared-handler filter must preserve existing events
and be separately approved and verified test-only. The candidate recognizes
its own exact, sole refund without suppressing full base refunds, disputes,
or unrelated partial refunds. Full base reversal revokes the review and clears
assignment; an unresolved base hold keeps the order out of the review queue.

For live taxed checkout, exact line-level tax/discount allocation and any
standalone tax paid must be journaled when the Price line settles. Do not infer
a refund from `$4.97 + estimated tax`, from total order discount allocation,
or from the dashboard's order total. This candidate's automatic path proves
all three charges are explicitly zero and handles a single exact Stripe refund
with an attempt-specific metadata marker. Ambiguous refunds remain manual.

### Staged ownership fence (not installed)

The exact sandbox legacy commerce bundle v29 is preserved. The optional
`keep-stripe-commerce-legacy-isolation-index.ts` candidate is literally that
existing bundle plus one import and four lines at the signed charge/refund
entry point. Bundle its existing sandbox `card-additions.ts` byte-for-byte
plus `keep-review-qa-ownership.ts` if and only if an authorized owner approves
that migration. The guard runs only when the candidate configuration is
armed. An original/base or ambiguous refund, full refund, dispute, or any live
or wrong target cannot be identified as the expert-only event.

Bundle the candidate's reciprocal `keep-review-qa-candidate-ownership.ts`
with the separately deployed candidate commerce slug. It ignores legacy test
events after authenticating webhook signatures and requires test mode and
provider-retrieved candidate PaymentIntent ownership for charge/refund
events. Checkout ownership is attached server-side to both the Checkout
Session and PaymentIntent; unsupported additional-card/tier purchase offers
are disabled on this preview candidate only. The existing QA preview and
legacy functions do not change. `refund.created` and `refund.updated` payloads
do not themselves have `livemode`; the verified event and provider payment
provide that assertion.

Candidate Stripe webhook must be created under **Keep — Launch Testing** with
exact destination
`https://fypbcagmxsxghsuurpeg.supabase.co/functions/v1/keep-review-qa-commerce`.
Subscribe only `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
`checkout.session.async_payment_failed`, `checkout.session.expired`,
`charge.refunded`, `charge.dispute.created`, `refund.created`, `refund.updated`.
Never reuse the legacy endpoint or secret. Record the signing secret only in
the existing encrypted Supabase sandbox Edge Function Secrets form, and verify
the $4.97 test Price can be read by the restricted test key before arming.
Do not activate while immutable exact artifact review is unavailable.
