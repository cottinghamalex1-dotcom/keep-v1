// Server-only claim bridge. The proof stays in an HttpOnly cookie on the
// browser which opened the NFC credential; no forwarded view URL includes it.
const endpoint="https://fypbcagmxsxghsuurpeg.supabase.co";
const publicKey="sb_publishable_m4KagIC51V7g9yQLiUvQbA_VR47md-O";
export const VAULT_CLAIM_ROUTE="/api/keep-vault-claim";
const cookiePattern=/^v3\.[0-9a-f-]{36}\.\d{10}\.([0-9a-f-]{36})\.[0-9a-f]{64}$/i;
export function vaultProofCookieName(token:unknown){
 if(typeof token!=="string")return null;
 const match=cookiePattern.exec(token);
 return match?"keep_vault_"+match[1]:null;
}
export function vaultProofCookie(token:string,proof:unknown,expiresAt:number,now=Date.now()){
 const name=vaultProofCookieName(token);
 if(!name||typeof proof!=="string"||!/^[a-f0-9]{64}$/.test(proof))return null;
 const seconds=Math.min(600,Math.floor((expiresAt-now)/1000));
 if(seconds<=0)return null;
 return `${name}=${proof}; Max-Age=${seconds}; Path=/api/keep-vault-claim; Secure; HttpOnly; SameSite=Strict`;
}
function response(error:string,status:number){
 return new Response(JSON.stringify({error}),{status,headers:{"Content-Type":"application/json","Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
}
export async function vaultClaimResponse(request:Request):Promise<Response|null>{
 if(new URL(request.url).pathname!==VAULT_CLAIM_ROUTE)return null;
 if(request.method!=="POST")return response("Method not allowed",405);
 if(request.headers.get("Origin")!==new URL(request.url).origin)return response("Open your private vault in this browser.",403);
 const auth=request.headers.get("Authorization");
 if(!auth?.startsWith("Bearer "))return response("Sign in to your private vault.",401);
 try{
  const raw=await request.text();if(raw.length>2000)return response("Invalid request",413);
  const {token}=JSON.parse(raw);
  const name=vaultProofCookieName(token);
  const proof=name&&request.headers.get("Cookie")?.split(";").map(c=>c.trim()).find(c=>c.startsWith(name+"="))?.slice(name.length+1);
  if(!proof||!/^[a-f0-9]{64}$/.test(proof))return response("Tap your physical Keep card in this browser to save it. Temporary viewing links cannot be saved.",403);
  const result=await fetch(endpoint+"/functions/v1/keep-vault",{method:"POST",headers:{apikey:publicKey,Authorization:auth,"Content-Type":"application/json"},body:JSON.stringify({action:"claim",token,proof}),cache:"no-store",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(15000)});
  return new Response(result.body,{status:result.status,headers:{"Content-Type":"application/json","Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
 }catch{return response("Your Keep could not be saved. Please try again.",503);}
}

// Long private playback is separate from public 10-minute sharing. The
// original short card grant remains in the URL; the extended capability is
// held only in a different browser cookie and checked by the candidate edge.
export const PRIVATE_PLAYBACK_ROUTE="/api/keep-private-view";
const PRIVATE_EDGE="/functions/v1/keep-publish-vault-long-qa";
const maxPrivateSeconds=15300;
export function privatePlaybackCookieName(token:unknown){
 const name=vaultProofCookieName(token);
 return name?name.replace("keep_vault_","keep_private_"):null;
}
export function privatePlaybackCookie(token:string,session:unknown,now=Date.now()){
 const name=privatePlaybackCookieName(token),value=session as {proof?:unknown;expiresAt?:unknown}|null;
 if(!name||!value||typeof value.proof!=="string"||!/^pc1\.\d{10}\.[a-f0-9]{64}$/.test(value.proof)||typeof value.expiresAt!=="number")return null;
 const seconds=Math.floor((value.expiresAt-now)/1000);
 if(seconds<=0||seconds>maxPrivateSeconds)return null;
 return `${name}=${value.proof}; Max-Age=${seconds}; Path=${PRIVATE_PLAYBACK_ROUTE}; Secure; HttpOnly; SameSite=Strict`;
}
export async function privatePlaybackResponse(request:Request):Promise<Response|null>{
 const url=new URL(request.url);
 if(url.pathname!==PRIVATE_PLAYBACK_ROUTE)return null;
 if(request.method!=="POST")return response("Method not allowed",405);
 if(request.headers.get("Origin")!==url.origin)return response("Open your Keep in this browser.",403);
 try{
  const raw=await request.text();if(raw.length>2000)return response("Invalid request",413);
  const {action,token}=JSON.parse(raw);
  if(action!=="resolve"&&action!=="renew")return response("Invalid request",400);
  const name=privatePlaybackCookieName(token);
  const privateProof=name&&request.headers.get("Cookie")?.split(";").map(c=>c.trim()).find(c=>c.startsWith(name+"="))?.slice(name.length+1);
  if(!privateProof||!/^pc1\.\d{10}\.[a-f0-9]{64}$/.test(privateProof))return response("No private card session.",403);
  const edge=await fetch(endpoint+PRIVATE_EDGE,{
   method:"POST",headers:{apikey:publicKey,"Content-Type":"application/json"},
   body:JSON.stringify({action:action==="resolve"?"resolve-private-card":"renew-private-card",token,privateProof}),
   cache:"no-store",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(15000)
  });
  const data=await edge.json();
  const headers=new Headers({"Content-Type":"application/json","Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"});
  if(action==="renew"&&edge.ok){
   const cookie=vaultProofCookie(data.token,data.vaultProof,data.expiresAt);
   if(!cookie)return response("Tap your physical Keep card again.",403);
   headers.append("Set-Cookie",cookie);
   return new Response(JSON.stringify({token:data.token,expiresAt:data.expiresAt}),{status:200,headers});
  }
  return new Response(JSON.stringify(data),{status:edge.status,headers});
 }catch{return response("Your Keep could not open. Please try again.",503);}
}
