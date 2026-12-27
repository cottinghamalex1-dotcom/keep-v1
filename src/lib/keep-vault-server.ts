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
