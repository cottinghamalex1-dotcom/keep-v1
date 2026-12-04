// The card credential is never embedded in a share or viewing grant.
// HMAC is domain-separated from other uses of the server secret; the nonce
// makes each freshly issued link independent, even within the same second.
export const VIEW_SECONDS = 600;
const encoder = new TextEncoder();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,"0")).join("");
async function signingKey(secret: string) {
  if (!secret) throw new Error("Viewing signing key unavailable");
  return crypto.subtle.importKey("raw", encoder.encode(secret), {name:"HMAC",hash:"SHA-256"}, false, ["sign","verify"]);
}
const message = (payload: string) => encoder.encode("keep-recipient-view-v1:"+payload);
export async function issueViewingGrant(secret: string, keepId: string, now = Date.now()) {
  if (!uuid.test(keepId)) throw new Error("Invalid Keep");
  const expiresAt = Math.floor(now / 1000) + VIEW_SECONDS;
  const payload = ["v1",keepId,expiresAt,crypto.randomUUID()].join(".");
  const signature = hex(await crypto.subtle.sign("HMAC", await signingKey(secret), message(payload)));
  return { token: payload+"."+signature, expiresAt: expiresAt*1000 };
}
export async function verifyViewingGrant(secret: string, token: unknown, now = Date.now()): Promise<{keepId:string;expiresAt:number}|null> {
  if (typeof token !== "string" || token.length > 200) return null;
  const [version,keepId,expiration,nonce,signature,...extra] = token.split(".");
  if (extra.length || !keepId || !nonce || !expiration || !signature || version !== "v1" || !uuid.test(keepId) || !uuid.test(nonce) || !/^\d{10}$/.test(expiration) || !/^[a-f0-9]{64}$/.test(signature)) return null;
  const expiresAt = Number(expiration)*1000;
  if (expiresAt <= now || expiresAt > now + VIEW_SECONDS*1000) return null;
  const bytes=Uint8Array.from(signature.match(/../g)!, value=>parseInt(value,16));
  const payload=[version,keepId,expiration,nonce].join(".");
  if (!await crypto.subtle.verify("HMAC",await signingKey(secret),bytes,message(payload))) return null;
  return {keepId,expiresAt};
}
// Reserve a few seconds for storage signing/network processing. Never mint a
// new media URL once the viewing window is too close to expiry.
export function viewingMediaSeconds(expiresAt: number, now = Date.now()) {
  return Math.max(0, Math.floor((expiresAt-now)/1000)-3);
}
