# Protected Creation Kit delivery — staged, not live

Alex's Kit is optional for a paid Signature/Family Keep. This branch does not
enable checkout, change pricing/creation permissions, deploy an Edge Function,
or send a new/duplicate email. For a verified eligible sandbox receipt (owned, or matching the verified
checkout email plus exact receipt while still unclaimed), the app can show a lightweight confirmation with **Start My
Keep** first, then the download. If the kit is disabled, purchase is Personal,
receipt cannot be matched, or optional validation is unavailable, the original
post-payment create destination is unchanged. The same kit resource can appear
on app Home only after protected eligibility checks.

## Exact PDF and separate environments

Prepare a private `keep-qa-creation-kit` bucket in fypbcagmxsxghsuurpeg only
after the latest cover-plus-four-worksheet PDF is explicitly approved for
buyers. Do **not** use the older four-page preview. Use its Library revision's
32-character lowercase ID suffix in the private object basename
`creation-kit-<revision>.pdf`, then configure that suffix, exact observed
length and verified SHA-256 file digest as `KEEP_QA_CREATION_KIT_ASSET_REVISION`,
`KEEP_QA_CREATION_KIT_PDF_BYTES`, and `KEEP_QA_CREATION_KIT_PDF_SHA256`.
No asset bytes, access keys, environment files, or private Library URL belong
in source control. Browser roles cannot access the bucket directly; the
download streams verified bytes after auth, ledger ownership and test Stripe
settlement checks. Never use a public bucket or persistent tokenized URL.

The QA proof requires the appropriate database migration, isolated test Stripe
read scope, and bundled Edge source as `keep-qa-creation-kit`. Verify no
production Supabase ref/key or real Stripe receipts reach the UI or Edge.
Opt the isolated source and protected approved Vercel alias into
`VITE_KEEP_QA_CREATION_KIT_UI=true` and the sandbox Edge into
`KEEP_QA_CREATION_KIT_ENABLED=true` only after setup. This main-based feature
branch is staged code, not a safe test deployment; apply only the scope of
these changes to an isolated release after confirming its build/endpoint
guards. Keep test recipients synthetic and the email worker disabled.

## Email

The single existing purchase outbox job and its dedupe key stay unchanged.
The optional secondary section appears only for a verified eligible receipt
when production has separately deployed the protected PDF gate, mapped the
read-only production eligibility RPC and opted into
`KEEP_CREATION_KIT_RECEIPT_ENABLED=true`. The worker now permits its provider
only on the exact production database and never in QA. The production RPC is
intentionally not included by this staging branch. Until configured, the
original confirmation template remains the fallback. The secondary hosted
link is `/app#creation-kit` with no receipt/order IDs, names, URLs to the
private object or bearer tokens. Verify existing receipt reference mapping
and signed-out sign-in continuity before enabling. Use the generated email
HTML/text preview, never a test send to an actual buyer.

## Verification & analytics

`node sandbox/creation-kit/creation-kit-delivery.test.mjs` runs over mocked
auth, Stripe, database, Storage, and composed email text. It exercises Signature/
Family, Personal, other account, refund/dispute, a live-mode object, bad PDF bytes,
unchanged non-qualifying email, and a single hosted secondary CTA after
Start My Keep. No hosted buyer, Stripe payment, or email was created by tests.

Call the staged metrics RPC only on authorized explicit download or section
selection for an already claimed order, with a stable retry event UUID. Whole
download = section null. Optional collapsed section links map to PDF pages
2, 3, 4 and 5 for the five-page approved revision and preview the original
protected PDF inline; PDF viewer support for starting on a selected page varies.
These metrics are delivery attempts/explicit page target selections, not proof
that the PDF was read. Do not add view pixels or links inside the PDF. No duplicated purchase event or automatic
creative-start tracking set by this branch. An app click alone is not receipt
or draft proof.
