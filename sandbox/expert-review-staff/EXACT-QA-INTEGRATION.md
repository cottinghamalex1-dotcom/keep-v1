# Exact review isolation checklist

This branch is derived from the verified expert-review QA candidate, not main.
The existing Vercel build script intentionally rejects this unlisted branch.
Do not add an allowed host or deploy until the approved isolated integration
baseline is ready. No production or payment change is included.

## Paired QA-only wires

The checkout screen keeps ordinary card/address approval intact. A paid optional
review must first fetch one canonical ready private proof, play that exact
artifact and receive explicit consent. The route transmits the opaque proof ID
to the candidate production function, which calls the transactional
`keep_sandbox_review_approve_proof` rather than the earlier mutable consent.
Normal no-review approval still calls the original RPC directly. The proof
adapter loads the creator's exact canonical render only (no older-render fallback),
uses conditional storage reads, copies checked bytes into a unique private
artifact, then verifies saved bytes match before issuing a proof.

The sandbox storefront UI separately requires VITE_KEEP_QA_EXACT_REVIEW_UI=true
on the pre-existing protected expert-review sandbox alias. Sandbox admin staff
can use /admin?expertReviewQueue=1, with a separately verified reviewer allowlist,
to claim and open only their assigned ready artifact. The reviewer API never
returns a direct media link. The same private proxy scopes creator and reviewer
independently and rechecks DB eligibility on each range. Review completion is
not enabled here. Opt-outs, disputes and offboarding require the existing
state/authorization changes at the DB boundary; no already-displayed video
can be withdrawn retroactively.

## Before a hosted verification

1. Confirm exact isolated Supabase fypbcagmxsxghsuurpeg, no outbound emails,
   no real Stripe mode, and current QA renderer hash implementation. Verify
   Storage/RPC schema compatibility with isolated migrations (base candidate,
   queue, artifact-binding, creator-artifact and proof-source). Below README
   files are staging inputs, not auto-applied migrations.
2. Create the dedicated private bucket via Storage with no public access
   and deploy three isolated Edge bundles: keep-review-qa-production (the
   candidate adapter with exact existing renderer/schema/assets and the new
   prepare-exact-proof helper + same canonical revision.ts from keep-render),
   keep-qa-review-staff (index.ts) and keep-qa-review-film (artifact-playback-edge.ts).
   Require exact sandbox URL/origin and explicit flags. Keep paid checkout dark.
3. Use synthetic test buyer/reviewers and an existing synthetic purchase or an
   explicitly authorized test Stripe order, plus a creator-approved synthetic
   MP4 under 48 MiB. Compare exact object marker/timestamp and actual playback in
   both UIs. Check another tenant, unassigned reviewer and revoked reviewer, a
   replaced/stale publication, cancelled/refund-pending order, absent and
   wrong-size renders, expired proof, re-requested range, duplicate approval
   and no-review approval. Confirm no real card fulfillment was ever started.
4. The current bounded QA player cannot support all Family Keeps: 48 MiB is
   an explicit development limit. Real reviewer completion and audited release,
   retention cleanup for expired proofs and unattached private snapshots,
   and commercially sized streaming remain separate launch requirements.

## Local mock tests

Run Node 22+ from the root:
`node --test sandbox/expert-review-staff/artifact-playback.test.mjs sandbox/expert-review-staff/prepare-exact-proof.test.mjs`.
The scripts use mocked fetch-only fixtures. They prove conditional byte checks
and route behavior in isolation, not replacement of hosted browser + storage tests.
