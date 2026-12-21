# Exact artifact playback integration, sandbox only

This staged data plane joins the existing artifact binding and staff assignment
candidate. It does not publish or enable any review sale. No public recipient
link, storage download URL or service key appears in browser state. Both creator
and assigned reviewer request the same private object using authenticated
bounded-range requests. Current applicable paid/consented revision, reviewer
assignment/enablement, approved Storage object generation and ETag are checked
for every chunk, and again before a chunk is returned. The client rejects changed
opaque asset markers between chunks. Bytes already delivered to a permitted
browser cannot be recalled on later revocation.

## Integration order

1. Use only fypbcagmxsxghsuurpeg and the protected keep-expert-review-sandbox
   Vercel environment. Confirm base expert-review SQL, queue.sql and
   artifact-binding.sql are compatible before installing those and
   creator-artifact.sql with sandbox migration tooling. Use a dedicated private
   bucket created by the sandbox Storage API, not direct metadata writes.
2. Extend the sandbox production-preview function: compute the canonical
   renderer hash on the server from `published_project` (no fallback versions),
   find the ready job by exact owner/Keep/hash, and privately copy the exact
   source version through Storage. Verify source and snapshot integrity and pin
   the snapshot object ID through `keep_sandbox_review_prepare_proof`. Log only
   status and case IDs, never playback URLs or content. A changed, absent or
   unfinished render must not permit a paid-review approval. The UI only receives
   an opaque proof UUID. Storage copy/create orchestration is not yet wired.
3. Mount `KeepExactArtifactPreview` in the protected QA approval page and
   assigned reviewer dashboard; make the request closure stable and session-bound
   to `artifact-playback-edge.ts`. The sandbox component only allows creator
   approval after the player reaches its end and the creator opts in. This is UI
   guidance, not server evidence of uninterrupted watching; make consent explicit
   and verify owner/session, preview digest, shipping, rendered proof and
   approval at the server. Route only expert-review approvals through the
   transactional proof approval RPC. The ordinary approval workflow is unchanged.
4. This bounded QA video demo caps playback at 48 MiB. It is not a shippable
   player for larger Family Keeps. Before launch replace it with authenticated
   streamed playback end to end; do not replace the private range authorization
   with a bearer URL. Complete an audited disposition and conflict/refund process
   independently of ordinary production checks. Do not treat playback as review
   completion.

## Validation

`node sandbox/expert-review-staff/artifact-playback.test.mjs` on Node 22+
verifies same creator/reviewer bytes and binding marker, anonymous/bad-role
scope indirectly via the same authenticated endpoint contract, unassigned and
offboarded account denial, revision/refund denial, bad source ETag, and revocation
or object-generation change between checks. All requests are intercepted
synthetic mocks; no hosted schema or media testing was performed. After
integration, verify exact generation and Range header semantics against hosted
sandbox storage with a synthetic film and synthetic buyer/reviewer only.
