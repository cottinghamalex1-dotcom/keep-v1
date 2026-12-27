import {describe,it,expect} from "vitest";
import {issueViewingGrant,verifyViewingGrant} from "../../supabase/functions/keep-publish/access";
import {canSaveToVault,vaultPageOffset} from "../../supabase/functions/keep-vault/policy";
const secret="vault-synthetic-test";
const id="dff7bd40-ceec-4acd-b177-a6b8c88a9cde";
describe("recipient vault eligibility",()=>{
 it("accepts verified card-origin grants, not shared or contributor grants",async()=>{
  const card=await issueViewingGrant(secret,id,Date.now(),undefined,true);
  const share=await issueViewingGrant(secret,id);
  const contributor=await issueViewingGrant(secret,id,Date.now(),"contributor");
  expect(canSaveToVault(await verifyViewingGrant(secret,card.token))).toBe(true);
  expect(canSaveToVault(await verifyViewingGrant(secret,share.token))).toBe(false);
  expect(canSaveToVault(await verifyViewingGrant(secret,contributor.token))).toBe(false);
 });
 it("rejects expired, forged and changed-environment grants",async()=>{
  const card=await issueViewingGrant(secret,id,Date.now(),undefined,true);
  expect(canSaveToVault(await verifyViewingGrant(secret,card.token,card.expiresAt))).toBe(false);
  expect(canSaveToVault(await verifyViewingGrant("different-sandbox-secret",card.token))).toBe(false);
  expect(canSaveToVault(await verifyViewingGrant(secret,card.token.replace("v3.","v1.")))).toBe(false);
 });
 it("retains the established 10 minute expiry",async()=>{
  const now=Date.now(),grant=await issueViewingGrant(secret,id,now);
  expect(grant.expiresAt-now).toBeGreaterThan(599000);
  expect(grant.expiresAt-now).toBeLessThanOrEqual(600000);
 });
 it("validates list offsets",()=>{
  expect(vaultPageOffset(undefined)).toBe(0);expect(vaultPageOffset(24)).toBe(24);
  for(const value of [-1,1.1,"24",null,Infinity,100001])expect(vaultPageOffset(value)).toBeNull();
 });
});
