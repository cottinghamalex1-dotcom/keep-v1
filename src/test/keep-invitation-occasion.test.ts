import { describe, expect, it } from "vitest";
import { keepInvitationOccasion } from "@/lib/keep-invitation-occasion";

describe("contributor invitation occasion", () => {
  const subject = (occasion: string, occasionDetail = "", recipientName = "Hannah") =>
    keepInvitationOccasion({ recipientName, occasion, occasionDetail });

  it.each([
    ["Birthday", "Her 30th Birthday", "Hannah to celebrate their 30th birthday"],
    ["Birthday", "turning 21", "Hannah to celebrate their 21st birthday"],
    ["Birthday", "13", "Hannah to celebrate their 13th birthday"],
    ["Birthday", "", "Hannah to celebrate their birthday"],
    ["Anniversary", "Our 22nd wedding anniversary", "Hannah to celebrate their 22nd anniversary"],
    ["Mother's Day", "", "Hannah on Mother's Day"],
    ["Thank You", "Private context about a difficult situation", "Hannah as a thank-you"],
    ["Graduation", "", "Hannah to celebrate their graduation"],
    ["Just Because", "", "Hannah (just because)"],
    ["Family reunion at the lake", "Family reunion at the lake", "Hannah (Family reunion at the lake)"],
    ["Other", "Family reunion at the lake", "Hannah (Family reunion at the lake)"],
    ["Other", "", "Hannah"],
    ["  ", "", "Hannah"],
  ])("formats %s (%s)", (occasion, detail, expected) => {
    expect(subject(occasion, detail)).toBe(expected);
  });

  it("supports older drafts without occasion detail and missing names", () => {
    expect(keepInvitationOccasion({recipientName: "  Hannah  ", occasion: "  Birthday "})).toBe("Hannah to celebrate their birthday");
    expect(subject("", "", "")).toBe("someone special");
  });
});
