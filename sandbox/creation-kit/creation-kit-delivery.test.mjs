import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {stripTypeScriptTypes} from "node:module";
import assert from "node:assert/strict";
const code=readFileSync(new URL("./index.ts",import.meta.url),"utf8");
const msg=readFileSync(new URL("../../supabase/functions/keep-email/messages.ts",import.meta.url),"utf8");
const env={SUPABASE_URL:"https://fypbcagmxsxghsuurpeg.supabase.co",KEEP_QA_CREATION_KIT_ENABLED:"true",SUPABASE_ANON_KEY:"fixture-anon",SUPABASE_SERVICE_ROLE_KEY:"fixture-service",STRIPE_SECRET_KEY:"sk_test_fixture"};
env.KEEP_QA_CREATION_KIT_ASSET_REVISION="a".repeat(32);
env.KEEP_QA_CREATION_KIT_PDF_BYTES="137301";
const pdf=new Uint8Array(137301);
pdf.set(new TextEncoder().encode("%PDF-synthetic"));
env.KEEP_QA_CREATION_KIT_PDF_SHA256=Buffer.from(await crypto.subtle.digest("SHA-256",pdf)).toString("hex");
const owner="11111111-aaaa-4444-aaaa-111111111111", outsider="22222222-aaaa-4444-aaaa-222222222222";
const purchase="33333333-aaaa-4444-aaaa-333333333333", eventId="44444444-aaaa-4444-aaaa-444444444444";
let actor=owner, tier="signature", refund=0, disputed=false, live=false, calls=[], metrics=[], storage=0, tampered=false, unclaimed=false, checkoutEmail="you@example.invalid";
let server;
runInNewContext(stripTypeScriptTypes(code),{
 Request,Response,crypto,TextDecoder,Uint8Array,AbortSignal,Deno:{serve:fn=>server=fn,env:{get:key=>env[key]}},
 fetch:async(url,options)=>{
   calls.push(url);
   if(url.endsWith("/auth/v1/user"))return Response.json({id:actor,is_anonymous:false,email_confirmed_at:"fixture",email:checkoutEmail});
   if(url.endsWith("/keep_kit_delivery_candidates")){
     const body=JSON.parse(options.body);
     const owns=unclaimed ? body.p_session_id==="cs_test_fixture" && body.p_verified_email==="you@example.invalid" : body.p_owner_id===owner && [null,"cs_test_fixture"].includes(body.p_session_id);
     return Response.json(owns && ["signature","deluxe"].includes(tier)?[{purchase_id:purchase,payment_intent_id:"pi_test",claimed:!unclaimed}]:[]);
   }
   if(url.startsWith("https://api.stripe.com/"))return Response.json({id:"pi_test",livemode:live,status:"succeeded",currency:"usd",amount_received:7900,latest_charge:{payment_intent:"pi_test",livemode:live,paid:true,amount_refunded:refund,disputed}});
   if(url.endsWith("/keep_record_kit_access")){metrics.push(JSON.parse(options.body));return Response.json(true);}
   if(url.includes("/storage/v1/object/authenticated/keep-qa-creation-kit/")){
     storage++;
     const out=pdf.slice(); if(tampered)out[90]++;
     return new Response(out,{headers:{"Content-Type":"application/pdf","Content-Length":String(pdf.length)}});
   }
   throw Error("unexpected request");
 }
});
function call(body,origin="https://keep-v1-git-keep-creation-kit-integrated-qa-keep23.vercel.app",token="Bearer synthetic.fixture"){
 return server(new Request(env.SUPABASE_URL,{method:"POST",headers:{Origin:origin,Authorization:token},body:JSON.stringify(body)}));
}
assert.equal((await call({action:"availability"},"https://app.mykeepcard.com")).status,404);
assert.equal((await call({action:"availability"},undefined,"")).status,401);
assert.equal((await call({action:"availability",sessionId:"cs_live_fixture"})).status,400);
assert.deepEqual(await (await call({action:"availability",sessionId:"cs_test_fixture"})).json(),{available:true});
assert.deepEqual(await (await call({action:"availability",sessionId:"cs_test_another"})).json(),{available:false});
assert.equal(metrics.length,0);assert.equal(storage,0);
actor=outsider;
assert.equal((await call({action:"download",eventId})).status,404);
actor=owner;tier="basic";
assert.equal((await call({action:"download",eventId})).status,404);
tier="deluxe";refund=497;
assert.equal((await call({action:"download",eventId})).status,404);
refund=0;disputed=true;
assert.equal((await call({action:"download",eventId})).status,404);
disputed=false;live=true;
assert.equal((await call({action:"download",eventId})).status,404);
live=false;
assert.equal(storage,0);
tampered=true;
assert.equal((await call({action:"download",eventId})).status,503);
assert.equal(metrics.length,0);
tampered=false;
const reply=await call({action:"download",eventId});
assert.equal(reply.status,200);
assert.equal(reply.headers.get("content-disposition"),'attachment; filename="The Keep Creation Kit.pdf"');
assert.equal(reply.headers.get("cache-control"),"private, no-store, max-age=0");
assert.equal(reply.headers.get("location"),null);
assert.deepEqual(new Uint8Array(await reply.arrayBuffer()),pdf);
assert.deepEqual(metrics,[{p_owner_id:owner,p_purchase_id:purchase,p_event_id:eventId,p_section:null}]);
assert.equal((await call({action:"download",eventId,section:"reveal"})).status,200);
assert.equal(metrics.at(-1).p_section,"reveal");
assert.equal((await call({action:"availability",section:"reveal"})).status,400);
assert.equal((await call({action:"download",eventId,section:"arbitrary-pdf-page"})).status,400);
unclaimed=true;
assert.deepEqual(await (await call({action:"availability"})).json(),{available:false});
const first=await call({action:"download",sessionId:"cs_test_fixture",eventId});
assert.equal(first.status,200);
assert.equal(metrics.length,2);
checkoutEmail="other@example.invalid";
assert.equal((await call({action:"download",sessionId:"cs_test_fixture",eventId})).status,404);
assert.equal((await call({action:"download",sessionId:"cs_test_fixture",eventId,p_verified_email:"you@example.invalid"})).status,400);
const compose=runInNewContext(stripTypeScriptTypes(msg.replaceAll("export ",""))+"\ncompose;");
const base={kind:"purchase",id:eventId,recipient:"buyer@example.invalid",customer_email:null,reference:purchase,detail:null,subject:null};
const typical=compose(base,"test@example.invalid","help@example.invalid");
const qualifying=compose(base,"test@example.invalid","help@example.invalid",undefined,undefined,{creationKit:true});
assert.ok(!typical.html.includes("#creation-kit"));
assert.equal(qualifying.subject,"Your Keep is ready to create");
assert.equal((qualifying.html.match(/#creation-kit/g)||[]).length,1);
assert.ok(qualifying.html.indexOf("Start My Keep")<qualifying.html.indexOf("Open the Creation Kit"));
assert.ok(qualifying.html.includes("final-review checklist")&&!qualifying.html.toLowerCase().includes("invitation templates"));
assert.ok(!qualifying.text.includes(purchase));
console.log("Synthetic Creation Kit integration passed. No payment mutations, emails or Storage requests left the mock.");
