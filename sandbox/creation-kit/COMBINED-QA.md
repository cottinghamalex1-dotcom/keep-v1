# Combined Creation Kit QA handoff

Base: verified metrics code at d7347e41e539c4cddf00bcea354a6a6e88d792ed.
Admin report and formatter are copied from 12c041eabfbac9cceba264c0f874d1e413b14ddd.
Protected Kit entitlement, PDF transport, and optional card are linked here.
The app’s existing verified checkout status result now presents a deliberate
Start My Keep for **all paid tiers**, including Personal. A fresh CTA alone
appends start=1. Ordinary resume, email landing, refresh and unverified
receipt do not mark creation started. New metrics require successful verified
reservation and cloud save, plus fresh-launch marker and same owned Keep.

Only Signature/Family may download. The checkout confirmation can authorize
an unclaimed purchase only with verified checkout email and exact test receipt.
Home requires an existing ownership row. The four optional links open pages
2–5 of the same private PDF, not an additional digital product. A download
counts only after gating and verifying the PDF bytes; an explicit authorized
section-link click is counted as a requested page, not as a page read.

This isolated QA *source branch* is intentionally not a Vercel deployment.
Its inherited build guard still rejects the unlisted combination branch and
every non-preview build; never merge it into production or overwrite the
original sandbox to force a test. The confirmation template is previewable
only; the inherited sandbox worker still refuses to send via any provider and
has no eligibility hook. Production email is not touched.

## Verified locally without live calls

- node sandbox/creation-kit/combined-source.test.mjs
- node sandbox/creation-kit/creation-kit-delivery.test.mjs
- node sandbox/keep-creation-kit-metrics/start-hook.test.mjs
- node tests/keep-admin-kit-metrics.test.mjs

These checks are source- and mock-based. They do not stand in for full
TypeScript/Vite, browser, PostgreSQL, private-storage, or Stripe verification.

## Approved asset and activation gates

The Alex-approved file is The Keep Creation Kit - Five-Page Preview.pdf,
Library ID libfile_051ca47a12cc8191a2e020450aa19a5e, five pages and 149,480 bytes.
The exact file's byte reader was unavailable because the current attached
workspace is read-only. Do not use a different working draft, omit the PDF
hash guard, or attach the file directly to transactional email. Private bucket
and exact artifact are not provisioned; the available Supabase connector does
not support Storage writes or Edge secret setup.

1. Obtain the exact approved bytes in an authorized writable workflow. Verify
   SHA-256 and five-page count. Provision the dedicated **private** storage bucket
   in fypbcagmxsxghsuurpeg through authorized Storage controls, upload the PDF
   once without overwrite, and verify service-only private access. Guarded
   byte length/revision/digest are configured server-side by the runbook, not
   a URL or asset committed to Git. Never modify public files or ship a preview
   workspace copy.
2. Audit schema/RPC names and apply isolated `metrics.sql` and
   `creation-kit-entitlement.sql` using the sandbox migration tool only. Keep
   PDF endpoint, admin panel, and coverage opt-in until dependencies are ready.
   Stay read-only for live or historical customer rows.
3. If testing through a hosted QA browser, use an independently approved
   isolated release artifact with safe exact endpoint rewrites and scrub any
   prod refs, frontend variables, user sessions, and payment credentials. Keep
   QA email blocking pinned. Do not change the original sandbox branch or alias
   until Alex specifically authorizes an update.
4. Use a synthetic isolated checkout/paid-purchase fixture for Personal,
   Signature and Family. Verify Start creates and saves exactly one owned
   draft, confirm reload/resume doesn't log new starts, confirm gated Kit PDF
   and explicit section links only exist for paid Signature/Family. Verify
   actual admin report with non-admin and admin synthetic users, pagination,
   timestamps and counts. Reject stale/reversed payments and wrong-owner
   attempts. Keep paid checkout and provider email closed throughout.
