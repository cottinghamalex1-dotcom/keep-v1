import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {runInNewContext} from "node:vm";
const source=readFileSync(new URL("./index.ts",import.meta.url),"utf8");
const sandbox="https://fypbcagmxsxghsuurpeg.supabase.co";
const origin="https://keep-v1-git-keep-expert-review-sandbox-keep23.vercel.app";
const reviewer="11111111-aaaa-4444-aaaa-222222222222", reviewId="55555555-aaaa-4444-aaaa-666666666666", marker="a".repeat(64);
const env={SUPABASE_URL:sandbox,KEEP_QA_EXPERT_REVIEW_STAFF_ENABLED:"true",SUPABASE_ANON_KEY:"fake-anon",SUPABASE_SERVICE_ROLE_KEY:"fake-service"};
let handler, rpcInputs=[], owns=true;
runInNewContext(stripTypeScriptTypes(source),{
 Request,Response,
 Deno:{env:{get:key=>env[key]},serve:fn=>handler=fn},
 fetch:async(url,options)=>{
   assert.ok(url.startsWith(sandbox+"/"));
   if(url.endsWith("/auth/v1/user"))return Response.json({id:reviewer});
   if(url.endsWith("keep_sandbox_finish_review")){rpcInputs.push(JSON.parse(options.body));return Response.json(owns);}
   assert.ok(url.endsWith("keep_sandbox_review_staff_queue"));
   return Response.json({allowed:true,items:[]});
 },
});
const input={action:"finish",reviewId,marker,attest:true};
const send=(body,webOrigin=origin)=>handler(new Request(sandbox+"/functions/v1/keep-qa-review-staff",{method:"POST",headers:{origin:webOrigin,authorization:"Bearer a.b.c"},body:JSON.stringify(body)}));
assert.equal((await send(input)).status,400);
env.KEEP_QA_EXPERT_REVIEW_COMPLETION_ENABLED="true";
assert.equal((await send(input,"https://admin.mykeepcard.com")).status,404);
assert.equal((await send({...input,attest:false})).status,400);
assert.equal((await send({...input,marker:"other"})).status,400);
assert.equal((await send({...input,reviewerId:"untrusted"})).status,400);
assert.equal(rpcInputs.length,0);
owns=false;assert.equal((await send(input)).status,409);
owns=true;const result=await send(input);
assert.equal(result.status,200);
assert.deepEqual(await result.json(),{completed:true});
assert.deepEqual(rpcInputs[1],{p_reviewer:reviewer,p_review:reviewId,p_marker:marker,p_attest:true});
assert.equal((await send({action:"list"})).status,200);
console.log("Mocked QA staff endpoint: dark by default, wrong origin/shape/marker/attestation denied; assigned-completion decision delegated to server.");
