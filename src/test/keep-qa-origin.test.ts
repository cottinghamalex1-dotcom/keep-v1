import { describe, expect, it } from "vitest";
import { KEEP_QA_ORIGIN, qaAccountUrl } from "@/lib/keep-qa-origin";

describe("stable launch QA links", () => {
  it("uses the permanent branch alias rather than the serving preview URL", () => {
    expect(qaAccountUrl()).toBe(KEEP_QA_ORIGIN + "/app");
    expect(KEEP_QA_ORIGIN).toBe("https://keep-v1-git-keep-launch-qa-app-keep23.vercel.app");
  });

  it("keeps the checkout continuation and encodes the receipt", () => {
    const url = new URL(qaAccountUrl("cs_test_a&b"));
    expect(url.origin).toBe(KEEP_QA_ORIGIN);
    expect(url.pathname).toBe("/app");
    expect(url.searchParams.get("payment")).toBe("success");
    expect(url.searchParams.get("session_id")).toBe("cs_test_a&b");
  });
});
