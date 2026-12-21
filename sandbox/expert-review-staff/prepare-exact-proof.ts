// Import only in the isolated QA production approval function. This reuses the
// exact canonical version from the existing renderer deployment bundle.
import {renderRevisionHash} from "./revision.ts";

const endpoint = "https://fypbcagmxsxghsuurpeg.supabase.co";
const bucket = "keep-qa-expert-review-artifacts";
const MAX = 48 * 1024 * 1024;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

type BindInput = {purchaseId:string;ownerId:string;keepId:string;revision:string;publishedProject:unknown;serviceKey:string};
export async function prepareExactProof(input:BindInput):Promise<string> {
  if(Deno.env.get("SUPABASE_URL")!==endpoint || Deno.env.get("KEEP_QA_EXPERT_REVIEW_ARTIFACTS_ENABLED")!=="true" ||
    !input.serviceKey || !uuid.test(input.ownerId) || !uuid.test(input.keepId) || !uuid.test(input.purchaseId))
    throw Error("Private preview unavailable.");
  const headers={apikey:input.serviceKey,Authorization:"Bearer "+input.serviceKey};
  async function rpc(name:string,payload:Record<string,unknown>){
    const r=await fetch(endpoint+"/rest/v1/rpc/"+name,{method:"POST",
      headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify(payload),
      cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw Error("Private proof unavailable.");
    return await r.json();
  }
  const hash=await renderRevisionHash(input.publishedProject);
  const proofScope={p_purchase:input.purchaseId,p_owner:input.ownerId,p_revision:input.revision,p_render_hash:hash};
  const exactSource=async()=>{
    const rows=await rpc("keep_sandbox_review_source_for_proof",proofScope);
    if(!Array.isArray(rows)||rows.length!==1)throw Error("No eligible canonical render is ready.");
    const row=rows[0];
    const expectedPrefix=input.ownerId+"/publications/"+input.keepId+"/renders/"+hash+"-";
    if(!uuid.test(row?.review_id??"") || typeof row?.source_path!=="string" || !row.source_path.startsWith(expectedPrefix) ||
      !/^[a-f0-9-]{36}\.mp4$/.test(row.source_path.slice(expectedPrefix.length)) ||
      typeof row?.source_generation!=="string" || !row.source_generation ||
      !/^[a-zA-Z0-9_.:/=-]{1,200}$/.test((row?.source_etag??"").replace(/^"|"$/g,"")))
      throw Error("The canonical render metadata was invalid.");
    return row;
  };
  const source=await exactSource();
  const sourceTag=source.source_etag.replace(/^"|"$/g,"");
  const encode=(path:string)=>path.split("/").map(encodeURIComponent).join("/");
  const storageUrl=endpoint+"/storage/v1/object/";
  const get=(scope:string,path:string,etag?:string)=>fetch(storageUrl+"authenticated/"+scope+"/"+encode(path),{
      headers:{...headers,...(etag?{"If-Match":'"'+etag+'"'}:{})},
      cache:"no-store",redirect:"error",signal:AbortSignal.timeout(60000),
  });
  async function readFilm(r:Response,expectedTag?:string):Promise<Uint8Array<ArrayBuffer>> {
    const size=Number(r.headers.get("content-length"));
    if(!r.ok||!r.body||!Number.isInteger(size)||size<1024||size>MAX||
       r.headers.get("content-type")?.split(";")[0]!=="video/mp4"||
       (expectedTag&&r.headers.get("etag")?.replace(/^"|"$/g,"")!==expectedTag)){
       void r.body?.cancel().catch(()=>{});
       throw Error("Cannot verify this canonical MP4.");
    }
    const reader=r.body.getReader();
    const dest=new Uint8Array(size);let offset=0;
    for(;;){const {done,value}=await reader.read();if(done)break;
       if(offset+value.byteLength>size){await reader.cancel();throw Error("Unexpected film size.");}
       dest.set(value,offset);offset+=value.byteLength;
    }
    if(offset!==size||new TextDecoder().decode(dest.subarray(4,8))!=="ftyp")
       throw Error("Canonical film is incomplete.");
    return dest;
  }
  const film=await readFilm(await get("keep-media",source.source_path,sourceTag),sourceTag);
  const checksum=async(bytes:Uint8Array<ArrayBuffer>)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),(n)=>n.toString(16).padStart(2,"0")).join("");
  const expectedDigest=await checksum(film);
  const again=await exactSource();
  if(again.review_id!==source.review_id||again.source_path!==source.source_path||
      again.source_generation!==source.source_generation||again.source_etag!==source.source_etag)
    throw Error("The canonical film changed while preparing the proof.");
  const path=source.review_id+"/"+hash+"-"+crypto.randomUUID()+".mp4";
  const uploaded=await fetch(storageUrl+bucket+"/"+encode(path),{
    method:"POST",body:film,headers:{...headers,"Content-Type":"video/mp4","x-upsert":"false","cache-control":"no-store"},
    cache:"no-store",redirect:"error",signal:AbortSignal.timeout(60000),
  });
  if(!uploaded.ok)throw Error("Could not save an immutable private proof.");
  const a=await uploaded.json();
  const objectId=a?.Id??a?.id;
  if(!uuid.test(objectId??"") || await checksum(await readFilm(await get(bucket,path)))!==expectedDigest)
    throw Error("The stored private proof could not be verified.");
  const latest=await exactSource();
  if(latest.review_id!==source.review_id||latest.source_path!==source.source_path||
      latest.source_generation!==source.source_generation||latest.source_etag!==source.source_etag)
    throw Error("The canonical film changed while storing the proof.");
  const result=await rpc("keep_sandbox_review_prepare_proof",{...proofScope,p_artifact:objectId});
  if(typeof result!=="string"||!uuid.test(result))throw Error("No private proof was issued.");
  return result;
}
