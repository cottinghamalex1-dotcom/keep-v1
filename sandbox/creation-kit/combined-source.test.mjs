import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=(src)=>readFileSync(new URL("../../"+src,import.meta.url),"utf8");
const a=read("src/routes/app.tsx"), i=read("src/routes/index.tsx"),
 d=read("src/routes/admin.tsx"), kit=read("src/components/keep-creation-kit.tsx"), 
 s=read("sandbox/creation-kit/creation-kit-entitlement.sql"), m=read("sandbox/keep-creation-kit-metrics/metrics.sql"),
 w=read("supabase/functions/keep-email/index.ts"), build=read("scripts/prepare-launch-qa.mjs");
assert.match(a,/purchaseHandoffId&&session&&paidHandoff\?\.paid&&purchasedKeepPath/);
assert.match(a,/paidHandoff\.keepId\?purchasedKeepPath:purchasedKeepPath\+"&start=1"/);
assert.match(a,/Resume My Keep":"Start My Keep"/);
assert.equal((a.match(/&start=1/g)||[]).length,1);
assert.doesNotMatch(a,/replace\("\/\?create=1&session_id="\+encodeURIComponent\(purchaseHandoffId\)\)/);
assert.ok(a.indexOf("Start My Keep")<a.indexOf("<KeepCreationKit"));
assert.match(a,/purchaseHandoffId\}\/>/);
for(const [key,page] of [["memories",2],["ingredients",3],["reveal",4],["review",5]])assert.match(kit,new RegExp('key:"'+key+'",title:[^,]+,page:'+page));
assert.match(s,/p\.package_tier in \('signature','deluxe'\)/);
assert.match(s,/p\.owner_id is null and p_session_id is not null/);
assert.match(s,/lower\(trim\(p\.purchaser_email\)\)=lower\(trim\(p_verified_email\)\)/);
assert.match(i,/if\(checkoutId&&created\.publicationId&&freshPaidReservation&&!cancelled\)/);
assert.ok(i.indexOf("await saveCloudDraft(created,session)")<i.indexOf("void recordPaidCreationStart("));
assert.match(d,/section === "creation-metrics" \? \(kitMetricsEnabled \?/);
assert.match(m,/keep_record_own_creation_started/);
assert.match(m,/keep_admin_creation_kit_metrics/);
assert.doesNotMatch(w,/keep_creation_kit_live_receipt_eligible/);
assert.match(w,/fypbcagmxsxghsuurpeg/);
assert.match(build,/VERCEL_ENV!=="preview"/);
assert.match(build,/keep-launch-qa-app/);
assert.match(build,/keep-creation-kit-integrated-qa/);
assert.match(build,/keep-kit-qa-commerce-dark/);
assert.match(build,/VITE_KEEP_QA_CREATION_KIT_UI","false"/);
assert.match(build,/VITE_KEEP_QA_CREATION_METRICS","false"/);
assert.match(build,/VITE_KEEP_ADMIN_KIT_METRICS","false"/);
console.log("Combined QA source assertions passed: all paid tiers deliberate Start, limited Kit, optional metrics, original deployment and email guards.");
