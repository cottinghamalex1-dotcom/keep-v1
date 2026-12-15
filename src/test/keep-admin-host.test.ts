import { describe, expect, it } from "vitest";
import { adminHostResponse } from "@/lib/keep-admin-host";
import { KEEP_QA_ORIGIN } from "@/lib/keep-qa-origin";

describe("sandbox routes share the isolated host", () => {
  it.each(["/", "/app", "/my-keeps", "/recipient?keep=private", "/checkout", "/?create=1", "/admin", "/view", "/fonts/test.ttf", "/brand/keep-wordmark.svg", "/assets/test.js", "/favicon.svg"])("does not send %s to the live admin host", path => {
    expect(adminHostResponse(new Request(KEEP_QA_ORIGIN + path))).toBeNull();
  });
});
