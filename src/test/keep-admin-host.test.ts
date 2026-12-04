import { describe, expect, it } from "vitest";
import { adminHostResponse } from "@/lib/keep-admin-host";

describe("dedicated admin host", () => {
  it.each(["/", "/app", "/my-keeps", "/recipient?keep=private", "/checkout", "/?create=1"])("routes %s to the admin workspace", path => {
    const response = adminHostResponse(new Request("https://admin.mykeepcard.com" + path));
    expect(response?.status).toBe(302);
    expect(response?.headers.get("location")).toBe("https://admin.mykeepcard.com/admin");
  });
  it.each(["/admin", "/fonts/test.ttf", "/assets/test.js", "/favicon.svg"])("allows %s", path => {
    expect(adminHostResponse(new Request("https://admin.mykeepcard.com" + path))).toBeNull();
  });
  it("leaves the customer and recipient hosts intact", () => {
    expect(adminHostResponse(new Request("https://app.mykeepcard.com/app"))).toBeNull();
    expect(adminHostResponse(new Request("https://open.mykeepcard.com/recipient?keep=123"))).toBeNull();
  });
});
