// Sandbox-only: keep commercial checkout and editing independent of metrics.
const sandboxProject = "https://fypbcagmxsxghsuurpeg.supabase.co";
const sandboxBrowserOrigin = "https://keep-v1-git-keep-launch-qa-app-keep23.vercel.app";
const sandboxPublishableKey = "sb_publishable_G8YT9GP-7dNJ_md8WVwTKg_QJwJqOPF";
type StartCandidate = { search:string; receipt:string|null; keepId:string; isFreshReservation:boolean; draftSaved:boolean; cancelled:boolean };

export function isDeliberatePaidCreationStart(c:StartCandidate):boolean {
 const params = new URLSearchParams(c.search);
 return !c.cancelled && c.isFreshReservation && c.draftSaved &&
   params.get("create")==="1" && params.get("start")==="1" &&
   !!c.receipt && params.get("session_id")===c.receipt && /^cs_test_[A-Za-z0-9]+$/.test(c.receipt) &&
   /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c.keepId);
}

export async function recordPaidCreationStart(c:StartCandidate, token:string, settings:{
 origin:string; enabled:boolean; request?:typeof fetch;
}):Promise<boolean> {
 if (!settings.enabled || settings.origin!==sandboxBrowserOrigin || !isDeliberatePaidCreationStart(c)) return false;
 try {
   const encoded=token.split(".")[1];
   if (!encoded) return false;
   const claims=JSON.parse(atob(encoded.replace(/-/g,"+").replace(/_/g,"/")));
   if (claims.iss!==sandboxProject+"/auth/v1" || claims.role!=="authenticated") return false;
   // Issuer guard prevents outbound mistakes. The server still verifies signature,
   // ownership, test payment and exact fresh Keep; an unverified JWT is not proof.
   const response=await (settings.request??fetch)(sandboxProject+"/rest/v1/rpc/keep_record_own_creation_started",{
     method:"POST",redirect:"error",cache:"no-store",keepalive:true,signal:AbortSignal.timeout(3500),
     headers:{apikey:sandboxPublishableKey,Authorization:"Bearer "+token,"Content-Type":"application/json"},
     body:JSON.stringify({p_keep_id:c.keepId}),
   });
   return response.ok && await response.json()===true;
 } catch {
   // Never block or redirect the creator if this optional metric is unavailable.
   return false;
 }
}
