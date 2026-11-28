import { afterEach, expect, it, vi } from "vitest";
import { listOwnPurchases, isKeepAdmin, listAdminDirectory } from "@/lib/keep-commerce-client";
import type {KeepSession} from "@/lib/keep-cloud";

const session:KeepSession={access_token:"test-token",refresh_token:"test-refresh",user:{id:"account-123"}};
afterEach(()=>{vi.unstubAllGlobals();localStorage.clear();});
it("claims only verified purchases and explicitly scopes the account order query",async()=>{
  const fn=vi.fn().mockResolvedValueOnce(new Response("0")).mockResolvedValueOnce(new Response("[]"));
  vi.stubGlobal("fetch",fn);
  await expect(listOwnPurchases(session)).resolves.toEqual([]);
  expect(fn.mock.calls[0][0]).toContain("/rpc/keep_claim_purchases");
  expect(fn.mock.calls[1][0]).toContain("owner_id=eq.account-123");
  expect(fn.mock.calls[1][1].headers.Authorization).toBe("Bearer test-token");
});
it("verifies administrator status against the server",async()=>{
  const fn=vi.fn().mockResolvedValue(new Response("false"));
  vi.stubGlobal("fetch",fn);
  await expect(isKeepAdmin(session)).resolves.toBe(false);
  expect(fn.mock.calls[0][0]).toContain("/rpc/keep_is_admin");
});
it("never calls the private directory without an authenticated session",async()=>{
  const fn=vi.fn();vi.stubGlobal("fetch",fn);
  await expect(listAdminDirectory("customers",0,"")).rejects.toThrow("Please sign in again.");
  expect(fn).not.toHaveBeenCalled();
});
