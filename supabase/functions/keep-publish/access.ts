// The NFC credential is never embedded in a share or viewing grant. HMAC is
// domain-separated from other uses of the server secret. Each grant has a nonce.
export const VIEW_SECONDS = 600;
const encoder = new TextEncoder();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hex = (bytes: Uint8Array) => Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
const unhex = (value:string) => Uint8Array.from(value.match(/../g)!,byte=>parseInt(byte,16));
async function signingKey(secret: string) {
  if (!secret) throw new Error("Viewing signing key unavailable");
  return crypto.subtle.importKey("raw", encoder.encode(secret), {name:"HMAC",hash:"SHA-256"}, false, ["sign","verify"]);
}
const message = (payload: string) => encoder.encode("keep-recipient-view-v1:"+payload);
export type VerifiedViewingGrant = {keepId:string;expiresAt:number;contributorId?:string; cardOrigin?:boolean};
export async function issueViewingGrant(secret: string, keepId: string, now = Date.now(), contributorId?:string, cardOrigin=false) {
  if (!uuid.test(keepId)) throw new Error("Invalid Keep");
  const expiresAt = Math.floor(now / 1000) + VIEW_SECONDS;
  const parts=[contributorId?"v2":cardOrigin?"v3":"v1",keepId,String(expiresAt),crypto.randomUUID()];
  if(contributorId){
    if(contributorId.length>120)throw new Error("Invalid contributor");
    parts.push(hex(encoder.encode(contributorId)));
  }
  const payload=parts.join(".");
  const signature = hex(new Uint8Array(await crypto.subtle.sign("HMAC", await signingKey(secret), message(payload))));
  return { token: payload+"."+signature, expiresAt: expiresAt*1000 };
}
export async function verifyViewingGrant(secret: string, token: unknown, now = Date.now()): Promise<VerifiedViewingGrant|null> {
  if (typeof token !== "string" || token.length > 1100) return null;
  const parts=token.split(".");
  const [version,keepId,expiration,nonce]=parts;
  const signature=parts.at(-1);
  if(!keepId||!nonce||!expiration||!signature||!uuid.test(keepId)||!uuid.test(nonce)||!/^\d{10}$/.test(expiration)||!/^[a-f0-9]{64}$/.test(signature))return null;
  if(!(((version==="v1"||version==="v3")&&parts.length===5)||(version==="v2"&&parts.length===6)))return null;
  const expiresAt = Number(expiration)*1000;
  if (expiresAt <= now || expiresAt > now + VIEW_SECONDS*1000) return null;
  const payload=parts.slice(0,-1).join(".");
  if (!await crypto.subtle.verify("HMAC",await signingKey(secret),unhex(signature),message(payload))) return null;
  if(version==="v2"){
    const encoded=parts[4];
    if(!encoded||!/^([a-f0-9]{2}){1,480}$/.test(encoded))return null;
    try{
      const contributorId=new TextDecoder("utf-8",{fatal:true}).decode(unhex(encoded));
      if(!contributorId||contributorId.length>120)return null;
      return {keepId,expiresAt,contributorId};
    }catch{return null;}
  }
  return {keepId,expiresAt,...(version==="v3"?{cardOrigin:true}:{})};
}
// Reserve a few seconds for storage signing/network processing. Never mint
// new media URLs when the viewing window is too close to expiry.
export function viewingMediaSeconds(expiresAt: number, now = Date.now()) {
  return Math.max(0, Math.floor((expiresAt-now)/1000)-3);
}
