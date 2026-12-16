export const NTAG213_CAPACITY_BYTES = 137;

export function nfcUriRecordSize(url: string) {
  const prefix = url.startsWith("https://www.") ? "https://www." :
    url.startsWith("https://") ? "https://" : "";
  const payloadBytes = 1 + new TextEncoder().encode(url.slice(prefix.length)).length;
  const ndefBytes = payloadBytes + (payloadBytes <= 255 ? 4 : 7);
  // Type 2 tag NDEF message TLV, length and terminator.
  const tagBytes = ndefBytes + (ndefBytes < 255 ? 3 : 5);
  return { ndefBytes, tagBytes };
}

export function validatePermanentNfcLink(value: string, expectedOrigin: string) {
  const capacityBytes = NTAG213_CAPACITY_BYTES;
  const fail = (reason: string) => ({ ok: false as const, reason, capacityBytes });
  if (!value) return fail("This Keep is not ready for NFC programming.");
  let url: URL;
  try { url = new URL(value); }
  catch { return fail("This is not a valid Permanent NFC Link."); }
  if (url.searchParams.has("view") || url.searchParams.has("owner"))
    return fail("Use the Permanent NFC Link, not a temporary share link or preview.");
  if (url.protocol !== "https:" || url.origin !== expectedOrigin)
    return fail("This link is from a different Keep environment.");
  const size = nfcUriRecordSize(url.href);
  if (size.tagBytes > capacityBytes)
    return { ok: false as const, reason: "This link is too large for an NTAG213 card.", capacityBytes, ...size };
  // The permanent credential is a PostgreSQL UUID, not the Keep ID or a signed viewing grant.
  const credential = url.searchParams.get("keep");
  if (!credential || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(credential)
      || value !== `${expectedOrigin}/recipient?keep=${credential}`)
    return fail("This is not a valid Permanent NFC Link.");
  return { ok: true as const, url: url.href, capacityBytes, ...size };
}
