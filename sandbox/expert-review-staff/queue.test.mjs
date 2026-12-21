import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
const source = readFileSync(new URL("./index.ts",import.meta.url),"utf8");
const sandbox = "https://fypbcagmxsxghsuurpeg.supabase.co";
const origin = "https://keep-v1-git-keep-launch-qa-app-keep23.vercel.app";
const reviewer = "6115e633-fddd-11ee-9e4e-26913f62add9";
const review = "e57c3973-e960-47cd-b635-973e9ad27610";
const env = { SUPABASE_URL:sandbox, KEEP_QA_EXPERT_REVIEW_STAFF_ENABLED:"true", SUPABASE_SERVICE_ROLE_KEY:"fixture-only", SUPABASE_ANON_KEY:"fixture-only-anon" };
let calls=[], authenticated=true, anonymous=false, allowed=true, conflict=false;
let handler;
runInNewContext(stripTypeScriptTypes(source),{
  Request, Response, Deno:{env:{get:k=>env[k]},serve:fn=>handler=fn},
  fetch:async (url, options)=>{
    calls.push({url, options});
    assert.ok(url.startsWith(sandbox+"/"));
    if (url.endsWith("/auth/v1/user")) return Response.json({id:reviewer,is_anonymous:anonymous},{status:authenticated?200:401});
    return Response.json({allowed,conflict,items:[{reviewId:review,revision:"2026-12-20",assignment:"mine",recipient_token:"should not escape",media_url:"should not escape"}]});
  },
});
const send = (body, {location=origin,auth=true,method="POST"}={}) => handler(new Request(sandbox+"/functions/v1/keep-expert-review-staff",{
  method,headers:{origin:location,...(auth?{authorization:"Bearer synthetic.token"}:{})},
  ...(method==="POST"?{body:JSON.stringify(body)}:{}),
}));
assert.equal((await send({action:"list"},{location:"https://admin.mykeepcard.com"})).status,404);
env.SUPABASE_URL="https://not-the-sandbox.example.invalid";
assert.equal((await send({action:"list"})).status,404);
env.SUPABASE_URL=sandbox;
env.KEEP_QA_EXPERT_REVIEW_STAFF_ENABLED="false";
assert.equal((await send({action:"list"})).status,404);
env.KEEP_QA_EXPERT_REVIEW_STAFF_ENABLED="true";
const preflight=await send({}, {method:"OPTIONS",auth:false});
assert.equal(preflight.status,204);
assert.equal(preflight.headers.get("access-control-allow-origin"),origin);
assert.equal((await send({action:"list"},{auth:false})).status,401);
assert.equal(calls.length,0);
authenticated=false;
assert.equal((await send({action:"list"})).status,401);
authenticated=true;
anonymous=true;
assert.equal((await send({action:"list"})).status,401);
anonymous=false;
assert.equal(calls.length,2);
// A ready render row is not proof of what the creator saw and approved.
for (const action of ["play","playback","complete","finish","release","mark-reviewed"]) {
  const res=await send({action,reviewId:review});
  assert.equal(res.status,400);
  assert.deepEqual(await res.json(),{error:"Unknown queue action."});
}
assert.equal((await send({action:"claim",reviewId:review,revision:"2026-12-20",renderId:review})).status,400);
assert.equal((await send({action:"list",reviewerId:reviewer})).status,400);
assert.equal(calls.filter(r=>r.url.includes("/rpc/")).length,0);
allowed=false;
assert.equal((await send({action:"list"})).status,403);
allowed=true;conflict=true;
assert.equal((await send({action:"claim",reviewId:review})).status,409);
conflict=false;
const result=await send({action:"claim",reviewId:review});
assert.equal(result.status,200);
assert.equal(result.headers.get("cache-control"),"private, no-store");
assert.deepEqual(await result.json(),{items:[{reviewId:review,revision:"2026-12-20",assignment:"mine"}]});
assert.deepEqual(JSON.parse(calls.at(-1).options.body),{p_reviewer:reviewer,p_action:"claim",p_review:review});
console.log("Staff endpoint checks passed with synthetic mocks; no network requests.");
