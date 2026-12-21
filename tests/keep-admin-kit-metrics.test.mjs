import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {stripTypeScriptTypes} from "node:module";
const src=await readFile(new URL("../src/lib/keep-admin-kit-metrics.ts",import.meta.url),"utf8");
const {kitMetricParams,showKitMetricDuration,kitSections}=await import("data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(src)).toString("base64"));
const id="10000000-0000-4000-8000-0000000000ab";
assert.deepEqual(kitMetricParams(null,0),{p_limit:50,p_offset:0});
for (const [kind,param] of [["purchase","p_purchase_id"],["customer","p_customer_id"],["keep","p_keep_id"]]) {
  assert.deepEqual(kitMetricParams({kind,id:id.toUpperCase()},50),{p_limit:50,p_offset:50,[param]:id});
}
assert.throws(()=>kitMetricParams({kind:"customer",id:"not-an-id"},0));
assert.throws(()=>kitMetricParams(null,-1));
assert.throws(()=>kitMetricParams(null,1.5));
assert.throws(()=>kitMetricParams(null,Infinity));
for (const [sec,display] of [[null,"—"],[undefined,"—"],[-5,"—"],[NaN,"—"],[0,"0s"],[19,"19s"],[61,"1m 1s"],[3680,"1h 1m"],[90000,"1d 1h"]]) assert.equal(showKitMetricDuration(sec),display);
assert.deepEqual(Object.keys(kitSections),["memories","ingredients","reveal","review"]);
const component=await readFile(new URL("../src/components/keep-admin-kit-metrics.tsx",import.meta.url),"utf8");
const admin=await readFile(new URL("../src/routes/admin.tsx",import.meta.url),"utf8");
assert.match(admin,/VITE_KEEP_ADMIN_KIT_METRICS === "true"/);
assert.match(admin,/section === "creation-metrics" \? \(kitMetricsEnabled \?/);
assert.match(component,/await verifiedSession\(\)/);
assert.match(component,/\/rest\/v1\/rpc\/keep_admin_creation_kit_metrics/);
assert.match(component,/cache:"no-store",signal:abort.signal/);
assert.match(component,/not pages read inside a downloaded PDF/);
assert.doesNotMatch(component,/purchaser_email|localStorage|recipient_token|support_body/);
console.log("Admin Creation Kit metrics contract assertions passed");

const intendedSql=process.env.KEEP_METRICS_SQL;
if (intendedSql) {
  assert.match(intendedSql,/create function public\.keep_admin_creation_kit_metrics\(\s*p_limit integer[^,]+,p_offset integer[^,]+,p_customer_id uuid[^,]+,\s*p_keep_id uuid[^,]+,p_purchase_id uuid[^)]+\)\s*returns jsonb/i);
  assert.equal([...intendedSql.matchAll(/create function public\.keep_admin_creation_kit_metrics/g)].length,1,"Durable SQL must include exactly one admin RPC declaration");
  assert.match(intendedSql,/auth\.uid\(\)\) is null or not public\.keep_is_admin\(\)/);
  assert.match(intendedSql,/keep_admin_creation_kit_metrics\(integer,integer,uuid,uuid,uuid\) from public,anon,authenticated,service_role/);
  assert.match(intendedSql,/grant execute on function public\.keep_admin_creation_kit_metrics\(integer,integer,uuid,uuid,uuid\) to authenticated/);
  for (const field of ["coverage_started_at","paid_orders","instrumented_paid_orders","started_orders","submitted_orders","instrumented_submitted_orders","instrumented_started_with_download","instrumented_started_without_download","instrumented_submitted_with_download","instrumented_submitted_without_download","customer_only_support_tickets","orders_with_kit_downloads","start_to_submission_seconds","kit_downloads","kit_section_opens","kit_sections","sections","orders"]) assert.ok(intendedSql.includes(field),`Missing field: ${field}`);
  console.log("SQL/UI RPC contract assertions passed");
}
