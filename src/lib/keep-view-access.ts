const endpoint="https://lwkzhpwugtosbidxvdcr.supabase.co";
const publicKey="sb_publishable_K8_SWJByLhV78h7gY4NySw_4sgjEVTi";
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
    const destination=await exchangeCardForViewingLink(token,AbortSignal.timeout(12000));
    return new Response(null,{status:302,headers:{...RECIPIENT_HEADERS,Location:destination}});
  } catch { return null; }
}
