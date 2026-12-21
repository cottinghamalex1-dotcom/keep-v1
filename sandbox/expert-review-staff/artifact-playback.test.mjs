import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
const source=readFileSync(new URL("./artifact-playback-edge.ts",import.meta.url),"utf8");
const origin="https://keep-v1-git-keep-expert-review-sandbox-keep23.vercel.app";
const sandbox="https://fypbcagmxsxghsuurpeg.supabase.co";
const owner="11111111-aaaa-4444-aaaa-222222222222";
const reviewer="33333333-bbbb-4444-bbbb-555555555555";
const outsider="77777777-aaaa-4444-aaaa-888888888888";
const proof="44444444-aaaa-4444-aaaa-444444444444";
const review="99999999-aaaa-4444-aaaa-999999999999";
const asset = {object_id:"aaaaaaaa-1111-4444-1111-bbbbbbbbbbbb",object_name:review+"/"+ "a".repeat(64)+"-"+proof+".mp4",object_generation:"private-generation-a",object_etag:'"private-etag-a"'};
const env={SUPABASE_URL:sandbox,KEEP_QA_EXPERT_REVIEW_ARTIFACTS_ENABLED:"true",SUPABASE_SERVICE_ROLE_KEY:"fixture-service",SUPABASE_ANON_KEY:"fixture-public"};
let handler, signedInAs=owner, assigned=reviewer, refunded=false, current=true, enabled=true, sameGeneration=true, storageEtag=asset.object_etag, revokeAfterStorage=false;
let storageCalls=0,rpcCalls=0,bytesCondition;
const synthetic=new Uint8Array([7,11,19,23]);
runInNewContext(stripTypeScriptTypes(source),{
  Request,Response,Uint8Array,TextEncoder,TextDecoder,AbortSignal,crypto,
  Deno:{env:{get:key=>env[key]},serve:fn=>handler=fn},
  fetch:async (url,options)=>{
    assert.ok(url.startsWith(sandbox+"/"));
    if(url.endsWith("/auth/v1/user"))return Response.json({id:signedInAs});
    if(url.includes("/rpc/")){
      rpcCalls++;
      const p=JSON.parse(options.body);
      const allowed=!refunded&&current&&(url.endsWith("creator_current_artifact")
         ?p.p_creator===owner&&p.p_proof===proof
         :enabled&&p.p_reviewer===assigned&&p.p_review===review);
      return Response.json(allowed?[{...asset,object_generation:sameGeneration?asset.object_generation:"private-generation-b"}]:[]);
    }
    storageCalls++;
    assert.ok(url.includes("/object/authenticated/keep-qa-expert-review-artifacts/"));
    assert.equal(options.headers["If-Match"],'"private-etag-a"');
    assert.equal(options.headers.Range,"bytes=0-3");
    if(revokeAfterStorage){refunded=true;}
    if(bytesCondition) bytesCondition();
    return new Response(synthetic,{status:206,headers:{etag:storageEtag,"content-type":"video/mp4","content-length":"4","content-range":"bytes 0-3/4"}});
  },
});
const call=(role,id,range="bytes=0-3",requestedOrigin=origin)=>handler(new Request(sandbox+"/functions/v1/keep-qa-review-film",{
  method:"POST",headers:{origin:requestedOrigin,authorization:"Bearer synthetic.qa.token",range},body:JSON.stringify({role,id}),
}));
const creator=await call("creator",proof);
assert.equal(creator.status,206);
assert.equal(creator.headers.get("cache-control"),"private, no-store, max-age=0");
assert.deepEqual(new Uint8Array(await creator.arrayBuffer()),synthetic);
assert.equal(creator.headers.get("location"),null);
signedInAs=reviewer;
const staff=await call("reviewer",review);
assert.equal(staff.status,206);
assert.equal(staff.headers.get("x-keep-artifact"),creator.headers.get("x-keep-artifact"));
assert.deepEqual(new Uint8Array(await staff.arrayBuffer()),synthetic);
assert.equal((await call("creator",proof)).status,404);
assert.equal((await call("reviewer",review,"bytes=0-1,3-4")).status,416);
assert.equal((await call("reviewer",review,"bytes=0-3","https://admin.mykeepcard.com")).status,404);
signedInAs=outsider;
assert.equal((await call("reviewer",review)).status,404);
signedInAs=reviewer; enabled=false;
assert.equal((await call("reviewer",review)).status,404);
enabled=true; current=false;
assert.equal((await call("reviewer",review)).status,404);
current=true; refunded=true;
assert.equal((await call("reviewer",review)).status,404);
refunded=false;
assert.equal(storageCalls,2);
storageEtag='"wrong-artifact"';
assert.equal((await call("reviewer",review)).status,409);
storageEtag=asset.object_etag; revokeAfterStorage=true;
assert.equal((await call("reviewer",review)).status,404);
refunded=false;revokeAfterStorage=false;
bytesCondition=()=>{sameGeneration=false;};
assert.equal((await call("reviewer",review)).status,404);
assert.equal(storageCalls,5);
console.log("Mock integration passed: same proof bytes and generation; actor, state, and mid-request revocation denied.");
