import {readKeepSession} from "@/lib/keep-cloud";
import {activeKeepAdminSession} from "@/lib/keep-admin-auth";

const endpoint="https://fypbcagmxsxghsuurpeg.supabase.co";
const exactOrigin="https://keep-v1-git-keep-expert-review-sandbox-keep23.vercel.app";
const key="sb_publishable_G8YT9GP-7dNJ_md8WVwTKg_QJwJqOPF";

export function sandboxExactReviewEnabled(){
  // Builds other than the explicitly supported sandbox alias cannot call any
  // of these routes. The database Edge functions independently enforce this.
  return typeof window!=="undefined" && window.location.origin===exactOrigin &&
    import.meta.env.VITE_KEEP_QA_EXACT_REVIEW_UI==="true";
}
async function exactRequest(path:string,body:object,reviewer:boolean,signal?:AbortSignal,range?:string){
  if(!sandboxExactReviewEnabled())throw Error("Exact film preview is unavailable.");
  const session=reviewer?await activeKeepAdminSession():readKeepSession();
  let issuer="";
  try {
    const part=session?.access_token.split(".")[1];
    if(part)issuer=JSON.parse(atob(part.replace(/-/g,"+").replace(/_/g,"/"))).iss;
  }catch {/* Only send a sandbox-issued session. */}
  if(!session||issuer!==endpoint+"/auth/v1")throw Error("Sign into this sandbox before opening a private review.");
  return fetch(endpoint+"/functions/v1/"+path,{
    method:"POST",cache:"no-store",redirect:"error",signal:signal??AbortSignal.timeout(120000),
    headers:{apikey:key,Authorization:"Bearer "+session.access_token,"Content-Type":"application/json",...(range?{Range:range}:{})},
    body:JSON.stringify(body),
  });
}
export const exactFilmRange=(input:{role:"creator"|"reviewer";id:string},range:string,signal:AbortSignal)=>
  exactRequest("keep-qa-review-film",input,input.role==="reviewer",signal,range);
export async function sandboxExpertFilmProof(keepId:string){
  const response=await exactRequest("keep-review-qa-production",{action:"prepare-expert-film",keepId},false);
  const result=await response.json();
  if(!response.ok||typeof result.expertProofId!=="string")throw Error(result.error??"The exact private film is not ready.");
  return result as {expertProofId:string;revision:string};
}
export async function sandboxExpertStaffQueue(action:{action:"list"}|{action:"claim";reviewId:string}){
  const response=await exactRequest("keep-qa-review-staff",action,true);
  const result=await response.json();
  if(!response.ok||!Array.isArray(result.items))throw Error("Expert-review access is unavailable.");
  return result as {items:{reviewId:string;revision:string;assignment:"available"|"mine"}[]};
}
