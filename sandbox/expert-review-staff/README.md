# Isolated Keep expert-review staff queue

Do not deploy to production. This is metadata-only and not a shippable review
workflow. Install `queue.sql` only after the existing sandbox review SQL in
`fypbcagmxsxghsuurpeg`; test both in a single rolled-back transaction. The
accompanying fixture builds synthetic purchases against the base sandbox schema.

This candidate never reads content, discloses recipient or order identifiers, or
starts/completes production. A separately allowlisted reviewer uses a verified
sandbox identity to list eligible paid/owner-consented current revisions,
self-assign once, and see their own queue. General Keep administration alone
does not grant access. Other reviewers cannot see or take assigned rows.

The component is intentionally not mounted. For a protected browser test,
bundle `index.ts` as a dedicated same-project Edge Function, configure exact QA
app and database, provision synthetic reviewer IDs, and opt in with
`KEEP_QA_EXPERT_REVIEW_STAFF_ENABLED=true`. Bind the component's stable request
prop to the dedicated function using the current sandbox session and
publishable key. The production Admin route and its QA/fulfillment logic remain
unchanged.

Before selling this service, implement an immutable reviewed revision snapshot
and revocable, short-lived, assigned-reviewer media access. Test simultaneous
claim/revoke, refund/disputes, expired or absent consent, stale revisions, and
staff offboarding. Then add an audited, revision-pinned review completion action,
production handoff, and failure/refund recovery. Never reuse a bearer recipient
link, a creator preview, or blanket admin media access.
