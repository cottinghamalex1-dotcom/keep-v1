import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activeKeepAdminSession, ADMIN_SESSION_KEY, saveKeepAdminSession, signOutKeepAdmin } from "@/lib/keep-admin-auth";
import { activeKeepSession, SESSION_KEY } from "@/lib/keep-cloud";

const customer = { access_token: "customer", refresh_token: "customer-refresh", user: { id: "customer" } };
const admin = { access_token: "admin", refresh_token: "admin-refresh", user: { id: "operator" } };
beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("admin session isolation", () => {
  it("never inherits a personal Keep session", async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(customer));
    expect(await activeKeepAdminSession()).toBeNull();
    saveKeepAdminSession(admin);
    expect(await activeKeepAdminSession()).toEqual(admin);
    expect(await activeKeepSession()).toEqual(customer);
  });
  it("signs out only the admin session", async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(customer));
    saveKeepAdminSession(admin);
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetcher);
    await signOutKeepAdmin();
    expect(localStorage.getItem(ADMIN_SESSION_KEY)).toBeNull();
    expect(await activeKeepSession()).toEqual(customer);
    expect(fetcher).toHaveBeenCalledWith(expect.stringContaining("scope=local"), expect.objectContaining({headers: expect.objectContaining({Authorization: "Bearer admin"})}));
  });
});
