// Separate from the 600-second public viewing grant. Only the browser that
// redeemed a physical card receives this capability, via an HttpOnly cookie.
const encoder=new TextEncoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cardTokenPattern=/^v3\.([0-9a-f-]{36})\.\d{10}\.([0-9a-f-]{36})\.[0-9a-f]{64}$/i;
export const PRIVATE_MAX_SECONDS=15300; // 4h15m; manifest's voice limit is 2h
export function privatePlaybackSeconds(duration:unknown){
 const seconds=typeof duration==="number"&&Number.isFinite(duration)?Math.max(0,Math.min(7200,duration)):0;
 return Math.min(PRIVATE_MAX_SECONDS,Math.max(1200,Math.ceil(seconds*2+900)));
}
async function signingKey(secret:string){
 if(!secret)throw new Error("Private playback signing key unavailable");
 return crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
}
const message=(token:string,expires:string)=>encoder.encode("keep-card-private-playback-v1:"+expires+":"+token);
export async function issuePrivateCardSession(secret:string,token:string,duration:unknown,now=Date.now()){
 if(!cardTokenPattern.test(token))throw new Error("Invalid card view");
 const expires=String(Math.floor(now/1000)+privatePlaybackSeconds(duration));
 const sig=new Uint8Array(await crypto.subtle.sign("HMAC",await signingKey(secret),message(token,expires)));
 return {proof:"pc1."+expires+"."+Array.from(sig,b=>b.toString(16).padStart(2,"0")).join(""),expiresAt:Number(expires)*1000};
}
export async function verifyPrivateCardSession(secret:string,token:unknown,proof:unknown,now=Date.now()){
 if(typeof token!=="string"||typeof proof!=="string")return null;
 const card=cardTokenPattern.exec(token),parts=/^pc1\.(\d{10})\.([0-9a-f]{64})$/.exec(proof);
 if(!card||!parts||!uuid.test(card[1])||!uuid.test(card[2]))return null;
 const expiresAt=Number(parts[1])*1000;
 if(expiresAt<=now||expiresAt>now+PRIVATE_MAX_SECONDS*1000)return null;
 const bytes=Uint8Array.from(parts[2].match(/../g)!,b=>parseInt(b,16));
 if(!await crypto.subtle.verify("HMAC",await signingKey(secret),bytes,message(token,parts[1])))return null;
 return {keepId:card[1],expiresAt,cardOrigin:true as const};
}
