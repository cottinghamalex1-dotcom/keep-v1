import assert from "node:assert/strict";
import { recordPaidCreationStart, isDeliberatePaidCreationStart } from "../../src/lib/keep-creation-start-metric.ts";
import {keepSignInPath,keepSignInReturn} from "../../src/lib/keep-entry-intent.ts";
const search="?create=1&session_id=cs_test_Synthetic&start=1";
const candidate={search,receipt:"cs_test_Synthetic",keepId:"eb355407-1266-437c-9889-5e119326b7ce",isFreshReservation:true,draftSaved:true,cancelled:false};
const origin="https://keep-v1-git-keep-launch-qa-app-keep23.vercel.app";
const issuer="https://fypbcagmxsxghsuurpeg.supabase.co/auth/v1";
const token=(iss,role="authenticated")=>"header."+Buffer.from(JSON.stringify({iss,role})).toString("base64url")+".not-a-real-signature";
let calls=[];
const settings={origin,enabled:true,request:async (url,config)=>{calls.push({url,config});return new Response("true",{status:200});}};
assert.equal(keepSignInReturn(new URL(keepSignInPath(search),origin).search),"/"+search);
assert.doesNotMatch(keepSignInReturn(new URL(keepSignInPath(search.replace("cs_test_","cs_live_")),origin).search),/&start=/);
assert.equal(isDeliberatePaidCreationStart(candidate),true);
for(const c of [
 {...candidate,search:"?create=1&session_id=cs_test_Synthetic"}, // automatic
 {...candidate,search:"?resume=1"}, {...candidate,isFreshReservation:false},{...candidate,draftSaved:false},{...candidate,cancelled:true},
 {...candidate,receipt:"cs_test_Other"},{...candidate,receipt:null},{...candidate,keepId:"invalid"},
 {...candidate,search:search.replace("cs_test_","cs_live_"),receipt:"cs_live_Synthetic"}]) {
 assert.equal(await recordPaidCreationStart(c,token(issuer),settings),false);
}
for(const [t,s] of [
 [token("https://live.invalid/auth/v1"),settings],
 [token(issuer,"anon"),settings],
 ["bad",settings],
 [token(issuer),{...settings,origin:"https://app.mykeepcard.com"}],
 [token(issuer),{...settings,enabled:false}]]) {
 assert.equal(await recordPaidCreationStart(candidate,t,s),false);
}
assert.equal(calls.length,0);
assert.equal(await recordPaidCreationStart(candidate,token(issuer),settings),true);
assert.equal(calls[0].url,"https://fypbcagmxsxghsuurpeg.supabase.co/rest/v1/rpc/keep_record_own_creation_started");
assert.deepEqual(JSON.parse(calls[0].config.body),{p_keep_id:candidate.keepId});
assert.equal(calls[0].config.redirect,"error");
assert.equal(await recordPaidCreationStart(candidate,token(issuer),{...settings,request:async()=>{throw Error("unavailable");}}),false);
console.log("Deliberate start telemetry guards passed");
