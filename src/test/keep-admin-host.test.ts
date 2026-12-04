import { describe, expect, it } from "vitest";
import { adminHostResponse } from "@/lib/keep-admin-host";

describe("dedicated admin host", () => {
  it.each(["/", "/app", "/my-keeps", "/recipient?keep=private", "/checkout", "/?create=1"])("routes %s to the admin workspace", path => {
    const response = adminHostResponse(new Request("https://admin.mykeepcard.com" + path));
    expect(response?.status).toBe(302);
    expect(response?.headers.get("location")).toBe("https://admin.mykeepcard.com/admin");
  });
  it.each(["/admin", "/fonts/test.ttf", "/brand/keep-wordmark.svg", "/assets/test.js", "/favicon.svg"])("allows %s", path => {
    expect(adminHostResponse(new Request("https://admin.mykeepcard.com" + path))).toBeNull();
  });
  it.each(["app.mykeepcard.com", "open.mykeepcard.com", "keep-v1.vercel.app", "keep-v1-keep23.vercel.app", "keep-v1-git-main-keep23.vercel.app"])("redirects legacy admin URLs on %s", host => {
    const response = adminHostResponse(new Request("https://" + host + "/admin"));
    expect(response?.status).toBe(302);
    expect(response?.headers.get("location")).toBe("https://admin.mykeepcard.com/admin");
  });
  it("leaves local and preview admin development intact", () => {
    expect(adminHostResponse(new Request("http://localhost:3000/admin"))).toBeNull();
    expect(adminHostResponse(new Request("https://keep-v1-preview-keep23.vercel.app/admin"))).toBeNull();
  });
  it("leaves the customer and recipient hosts intact", () => {
    expect(adminHostResponse(new Request("https://app.mykeepcard.com/app"))).toBeNull();
    expect(adminHostResponse(new Request("https://open.mykeepcard.com/recipient?keep=123"))).toBeNull();
  });
});
