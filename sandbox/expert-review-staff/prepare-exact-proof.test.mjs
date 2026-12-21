import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {runInNewContext} from "node:vm";
import assert from "node:assert/strict";
const src=readFileSync(new URL("./prepare-exact-proof.ts",import.meta.url),"utf8")
 .replace('import {renderRevisionHash} from "./revision.ts";','').replace('export async function','async function');
const sandbox="https://fypbcagmxsxghsuurpeg.supabase.co", hash="a".repeat(64);
const creator="aaaaaaaa-1111-4444-1111-aaaaaaaaaaaa", keep="bbbbbbbb-1111-4444-1111-bbbbbbbbbbbb";
const caseId="cccccccc-1111-4444-1111-cccccccccccc";
const proofId="dddddddd-1111-4444-1111-dddddddddddd";
const artifact="eeeeeeee-1111-4444-1111-eeeeeeeeeeee";
const req={purchaseId:caseId,ownerId:creator,keepId:keep,revision:"2026-12-20T00:00:00Z",publishedProject:{synthetic:true},serviceKey:"synthetic-key"};
const film=new Uint8Array(1024);film.set(new TextEncoder().encode("....ftyp"));
let generationCalls=0, changed=false, wrongBytes=false, posts=0, binds=0, ready=true;
const prepare=runInNewContext(stripTypeScriptTypes(src)+"\nprepareExactProof;",{
  Deno:{env:{get:key=>key==="SUPABASE_URL"?sandbox:"true"}},crypto,TextDecoder,Uint8Array,Response,AbortSignal,
  renderRevisionHash:async manifest=>{assert.equal(manifest.synthetic,true);return hash;},
  fetch:async(url,o)=>{
    assert.ok(url.startsWith(sandbox+"/"));
    if(url.endsWith("keep_sandbox_review_source_for_proof")){
      generationCalls++;
      assert.equal(JSON.parse(o.body).p_render_hash,hash);
      return Response.json(ready?[{review_id:caseId,source_path:creator+"/publications/"+keep+"/renders/"+hash+"-"+artifact+".mp4",source_generation:changed&&generationCalls>1?"v2":"v1",source_etag:'"tag-a"'}]:[]);
    }
    if(url.endsWith("keep_sandbox_review_prepare_proof")){
      binds++;assert.equal(JSON.parse(o.body).p_artifact,artifact);return Response.json(proofId);
    }
    if(o.method==="POST"){
      posts++;
      assert.equal(o.headers["x-upsert"],"false");
      assert.ok(url.includes("keep-qa-expert-review-artifacts"));
      assert.deepEqual(o.body,film);
      return Response.json({Id:artifact});
    }
    const destination=url.includes("keep-qa-expert-review-artifacts");
    if(!destination)assert.equal(o.headers["If-Match"],'"tag-a"');
    const response=film.slice();if(destination&&wrongBytes)response[9]=44;
    return new Response(response,{headers:{etag:'"tag-a"',"content-length":"1024","content-type":"video/mp4"}});
  },
});
assert.equal(await prepare(req),proofId);
assert.deepEqual([posts,binds],[1,1]);
changed=true;generationCalls=0;
await assert.rejects(()=>prepare(req),/changed/);
assert.deepEqual([posts,binds],[1,1]);
changed=false;wrongBytes=true;generationCalls=0;
await assert.rejects(()=>prepare(req),/could not be verified/);
assert.deepEqual([posts,binds],[2,1]);
wrongBytes=false;ready=false;
await assert.rejects(()=>prepare(req),/No eligible canonical render/);
assert.deepEqual([posts,binds],[2,1]);
console.log("Canonical snapshot mock passed: no fallback/unverified bytes; immutable proof only after exact byte verification.");
