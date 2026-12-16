import { describe, expect, it } from "vitest";
import { nfcUriRecordSize, validatePermanentNfcLink } from "../lib/keep-nfc-validation";

const live = "https://open.mykeepcard.com";
const qa = "https://keep-v1-git-keep-launch-qa-app-keep23.vercel.app";
const credential = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const link = (origin: string) => origin + "/recipient?keep=" + credential;

describe("Keep NFC programming validation", () => {
  it.each([[live, 76], [qa, 105]])("sizes a canonical link for %s", (origin, size) => {
    // Prefix compression, 4-byte short record header + URI identifier, and TLV.
    expect(validatePermanentNfcLink(link(origin), origin)).toEqual({
      ok: true, url: link(origin), capacityBytes: 137, ndefBytes: size, tagBytes: size + 3,
    });
  });
  it("rejects cross-environment links in both directions", () => {
    expect(validatePermanentNfcLink(link(qa), live).ok).toBe(false);
    expect(validatePermanentNfcLink(link(live), qa).ok).toBe(false);
  });
  it.each(["", "/recipient?keep=" + credential, live + "/recipient?view=v1.expired",
    live + "/recipient?owner=" + credential, link(live) + "#", link(live) + "&keep=" + credential,
    link(live) + "&preview=true", link(live).replace("open.", "user@open."),
    link(live).replace("https:", "http:"), link(live).replace(credential, "not-a-uuid"),
  ])("rejects non-canonical card link (%s)", value => {
    expect(validatePermanentNfcLink(value, live).ok).toBe(false);
  });
  it("counts UTF-8, www prefix compression, and long record/TLV overhead", () => {
    expect(nfcUriRecordSize("https://www.é")).toEqual({ ndefBytes: 7, tagBytes: 10 });
    expect(nfcUriRecordSize("https://" + "a".repeat(255))).toEqual({ ndefBytes: 263, tagBytes: 268 });
  });
  it("accepts 137 bytes and rejects 138 bytes including tag overhead", () => {
    const origin = "https://" + "a".repeat(63) + ".bbbbbbbbb.test";
    const short = origin.replace("aaa", "aa");
    expect(validatePermanentNfcLink(link(short), short)).toMatchObject({ok: true, tagBytes: 137});
    expect(validatePermanentNfcLink(link(origin), origin)).toMatchObject({ok: false, tagBytes: 138});
  });
});
