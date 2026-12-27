import { vaultProofCookie, privatePlaybackCookie } from "./keep-vault-server";
const endpoint="https://fypbcagmxsxghsuurpeg.supabase.co";
const publicKey="sb_publishable_m4KagIC51V7g9yQLiUvQbA_VR47md-O";
type ViewingGrant = {token:string;expiresAt:number};
export function validViewingGrant(data: unknown): data is ViewingGrant {
  const grant=data as ViewingGrant | null;
  return !!grant && typeof grant.token==="string" && /^v[123]\./.test(grant.token) &&
    Number.isFinite(grant.expiresAt);
}
export async function exchangeCardForViewingLink(cardToken:string,signal:AbortSignal) {
  const response=await fetch(endpoint+"/functions/v1/keep-publish",{
    method:"POST",headers:{apikey:publicKey,"Content-Type":"application/json"},
    body:JSON.stringify({action:"exchange-card",token:cardToken,supportsRecipientProtection:true}),signal,cache:"no-store",referrerPolicy:"no-referrer",
  });
  const data=await response.json();
  if(!response.ok||!validViewingGrant(data))throw new Error(data?.error||"Your Keep could not open. Try tapping your card again.");
  return "/recipient?view="+encodeURIComponent(data.token);
}

export const RECIPIENT_HEADERS = {
  "Cache-Control":"private, no-store, max-age=0",
  "Referrer-Policy":"no-referrer",
  "X-Robots-Tag":"noindex, nofollow, noarchive",
};

/** Exchange a card credential before any recipient page is rendered. If the
 * service is unavailable, the client can show its recovery screen instead. */
export async function recipientCardRedirect(request:Request):Promise<Response|null> {
  const url=new URL(request.url);
  const token=url.searchParams.get("keep");
  if(request.method!=="GET"||url.pathname!=="/recipient"||!token||url.searchParams.has("owner")||url.searchParams.get("preview")==="true")return null;
  try {
    const result=await fetch(endpoint+"/functions/v1/keep-publish-vault-long-qa",{
      method:"POST",headers:{apikey:publicKey,"Content-Type":"application/json"},
      body:JSON.stringify({action:"exchange-card",token,supportsRecipientProtection:true,supportsVaultProof:true,supportsPrivatePlayback:true}),
      signal:AbortSignal.timeout(12000),cache:"no-store",referrerPolicy:"no-referrer",
    });
    const grant=await result.json();
    if(!result.ok||!validViewingGrant(grant))throw new Error("Card unavailable");
    const destination="/recipient?view="+encodeURIComponent(grant.token);
    const headers=new Headers({...RECIPIENT_HEADERS,Location:destination});
    const cookie=vaultProofCookie(grant.token,(grant as ViewingGrant&{vaultProof?:unknown}).vaultProof,grant.expiresAt);
    if(cookie)headers.append("Set-Cookie",cookie);
    const privateCookie=privatePlaybackCookie(grant.token,(grant as ViewingGrant&{privateSession?:unknown}).privateSession);
    if(privateCookie)headers.append("Set-Cookie",privateCookie);
    return new Response(null,{status:302,headers});
  } catch { return null; }
}
