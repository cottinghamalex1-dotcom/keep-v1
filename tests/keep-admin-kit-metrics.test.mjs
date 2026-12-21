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
