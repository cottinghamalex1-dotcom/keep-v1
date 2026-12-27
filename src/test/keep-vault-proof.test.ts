import {afterEach,describe,expect,it,vi} from "vitest";
import {issueViewingGrant} from "../../supabase/functions/keep-publish/access";
import {issueVaultProof,verifyVaultProof} from "../../supabase/functions/keep-vault/proof";
import {vaultClaimResponse,vaultProofCookie,vaultProofCookieName} from "@/lib/keep-vault-server";
import {recipientCardRedirect} from "@/lib/keep-view-access";

const secret="test-only-proof",id="a1111111-b222-c333-d444-e55555555555",origin="https://sandbox.example.invalid";
const request=(token:string,cookie?:string,requestOrigin=origin)=>new Request(origin+"/api/keep-vault-claim",{
 method:"POST",headers:{Origin:requestOrigin,Authorization:"Bearer test-account","Content-Type":"application/json",...(cookie?{Cookie:cookie}:{})},body:JSON.stringify({token}),
});
afterEach(()=>vi.unstubAllGlobals());
describe("browser-bound recipient vault proof",()=>{
 it("binds proof to the exact card-origin grant and rejects copied or tampered proof",async()=>{
  const first=await issueViewingGrant(secret,id,Date.now(),undefined,true);
  const second=await issueViewingGrant(secret,id,Date.now(),undefined,true);
  const proof=await issueVaultProof(secret,first.token);
  expect(await verifyVaultProof(secret,first.token,proof)).toBe(true);
  expect(await verifyVaultProof(secret,second.token,proof)).toBe(false);
  expect(await verifyVaultProof(secret,first.token,undefined)).toBe(false);
  expect(await verifyVaultProof("different-environment",first.token,proof)).toBe(false);
 });
 it("sets a short-lived HttpOnly cookie only on card exchange, never in the viewing URL",async()=>{
  const first=await issueViewingGrant(secret,id,Date.now(),undefined,true);
  const proof=await issueVaultProof(secret,first.token);
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(JSON.stringify({...first,vaultProof:proof}),{status:200})));
  const redirect=await recipientCardRedirect(new Request(origin+"/recipient?keep="+id));
  expect(redirect?.status).toBe(302);
  expect(redirect?.headers.get("location")).toBe("/recipient?view="+first.token);
  expect(redirect?.headers.get("location")).not.toContain(proof);
  expect(redirect?.headers.get("set-cookie")).toContain("HttpOnly; SameSite=Strict");
  expect(redirect?.headers.get("set-cookie")).toContain("Secure");
  expect(await recipientCardRedirect(new Request(origin+"/recipient?view="+first.token))).toBeNull();
  expect(vaultProofCookie(first.token,proof,first.expiresAt,first.expiresAt)).toBeNull();
 });
 it("does not forward a copied URL or cross-origin request to the claim API",async()=>{
  const grant=await issueViewingGrant(secret,id,Date.now(),undefined,true);
  const proof=await issueVaultProof(secret,grant.token);
  const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
  expect((await vaultClaimResponse(request(grant.token)))?.status).toBe(403);
  expect((await vaultClaimResponse(request(grant.token,vaultProofCookieName(grant.token)+"="+proof,"https://other.invalid")))?.status).toBe(403);
  expect(fetcher).not.toHaveBeenCalled();
 });
 it("proxies only the matching browser proof and the caller's verified JWT",async()=>{
  const grant=await issueViewingGrant(secret,id,Date.now(),undefined,true);
  const proof=await issueVaultProof(secret,grant.token);
  const fetcher=vi.fn().mockResolvedValue(new Response('{"saved":true}',{status:200}));vi.stubGlobal("fetch",fetcher);
  const result=await vaultClaimResponse(request(grant.token,vaultProofCookieName(grant.token)+"="+proof));
  expect(result?.status).toBe(200);
  expect(JSON.parse(fetcher.mock.calls[0]![1].body)).toEqual({action:"claim",token:grant.token,proof});
  expect(fetcher.mock.calls[0]![1].headers.Authorization).toBe("Bearer test-account");
 });
});
