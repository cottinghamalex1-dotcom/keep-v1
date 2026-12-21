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

## Playback/completion decision: fail closed

The present renderer writes each attempt to a unique `keep-media` MP4 path,
with `upsert: false`, and `keep_render_jobs` matches owner, Keep ID and a hash
of the published project plus renderer version. This is useful provenance for
a completed render, **not** evidence of the artifact seen by the creator.
The production approval preview digest binds revision timestamp, artwork and
shipping; the approval persists the revision and artwork, not a render job,
object generation, byte digest, or acknowledgement of an exact video. The
recipient experience can serve a compatible older engine render or a runtime
composition, so reconstructing the renderer hash later does not resolve the
gap. A current job with a matching project hash is insufficient.

Both the staff HTTP endpoint and staff RPC intentionally allow only `list`
and `claim`. Playback, signing, completion, and release fail closed before
accessing any render job or object. Caller-supplied revision and render
identifiers do not bypass that limit. Assignment never advances production.

To enable the paid service, add a distinct creator proof that previews one
canonical stored MP4 and binds its ready render job, composition revision,
stable storage object generation and verified bytes to the owner, purchase and
current publication. Capture that binding and affirmative expert-review consent
in the same transaction as approving that exact proof. Refuse approval for this
add-on if that proof changes, is unavailable, or cannot be recorded. Preserve
the source artifact privately or create a private immutable snapshot; do not
sign original source media or fall back to any other render.

Use a dedicated authenticated playback proxy with a short authorization
lifetime and no public caching. Every media request (including range requests)
must recheck the live staff allowlist, case assignment, payment and reversals,
current approval/consent/snapshot binding, and access expiry. Avoid exposing
Supabase storage bearer links: even short-lived bearer links are not revoked
immediately on refund or offboarding. Record reviewer, exact approved artifact
and review disposition in an append-only audit. A separate privileged,
transactional completion action may recognize a matching authorized review
after the human review is actually offered, but must neither move a purchase
to production nor bypass ordinary card and production checks itself.
