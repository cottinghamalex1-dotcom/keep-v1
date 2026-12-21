// Deploy only to exact isolated QA project and the protected candidate branch.
// The UI receives bytes, never a bearer storage URL or service credentials.
const origin = "https://keep-v1-git-keep-expert-review-sandbox-keep23.vercel.app";
const sandbox = "https://fypbcagmxsxghsuurpeg.supabase.co";
const bucket = "keep-qa-expert-review-artifacts";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const pathPattern = /^[a-f0-9-]{36}\/[a-f0-9]{64}-[a-f0-9-]{36}\.mp4$/;
const etagPattern = /^[a-zA-Z0-9_.:/=-]{1,200}$/;
const bodyMax = 240;

type Artifact = { object_id: string; object_name: string; object_etag: string; object_generation: string };
const normalizeTag = (value: string | null | undefined) => value?.replace(/^"|"$/g,"") ?? "";
const valid = (row: Artifact | undefined): row is Artifact => !!row && uuid.test(row.object_id)
 && pathPattern.test(row.object_name) && etagPattern.test(normalizeTag(row.object_etag))
 && typeof row.object_generation==="string" && row.object_generation.length>0 && row.object_generation.length<=200;

Deno.serve(async (req: Request) => {
  const matched = req.headers.get("origin")===origin;
  const headers: Record<string,string> = {"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff","Vary":"Origin"};
  if (matched) Object.assign(headers,{
    "Access-Control-Allow-Origin":origin,
    "Access-Control-Allow-Methods":"OPTIONS, POST",
    "Access-Control-Allow-Headers":"Authorization, apikey, Content-Type, Range",
    "Access-Control-Expose-Headers":"Content-Length, Content-Range, Accept-Ranges, X-Keep-Artifact",
  });
  const send=(status:number,error:string)=>new Response(JSON.stringify({error}),{status,headers:{...headers,"Content-Type":"application/json"}});
  if(!matched || Deno.env.get("SUPABASE_URL")!==sandbox || Deno.env.get("KEEP_QA_EXPERT_REVIEW_ARTIFACTS_ENABLED")!=="true")
    return send(404,"Preview unavailable.");
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(req.method!=="POST")return send(405,"Method unavailable.");
  const token=req.headers.get("authorization")??"";
  if(!/^Bearer [\w.\-]+$/.test(token)||token.length>4096)return send(401,"Please sign in again.");
  const apikey=Deno.env.get("SUPABASE_ANON_KEY");
  const secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!apikey||!secret)return send(503,"Preview unavailable.");
  const service={apikey:secret,Authorization:"Bearer "+secret};
  const range=req.headers.get("range");
  const rangeParts = range && /^bytes=(\d{1,10})-(\d{0,10})$/.exec(range);
  if(range && (!rangeParts || (rangeParts[2] && Number(rangeParts[2])<Number(rangeParts[1]))))
    return send(416,"Invalid preview range.");
  try {
    const inputBytes=new Uint8Array(bodyMax);
    const reader=req.body?.getReader();
    if (!reader) return send(400,"Preview unavailable.");
    let used=0;
    while(true){const { done,value }=await reader.read();if(done)break;
      if(used+value.length>bodyMax){await reader.cancel();return send(400,"Preview unavailable.");}
      inputBytes.set(value,used);used+=value.length;
    }
    let request;
    try{request=JSON.parse(new TextDecoder().decode(inputBytes.slice(0,used)));}catch{return send(400,"Preview unavailable.");}
    if(!request || Object.keys(request).some(k=>k!=="role"&&k!=="id") ||
      !["creator","reviewer"].includes(request.role) || typeof request.id!=="string" || !uuid.test(request.id))
      return send(400,"Preview unavailable.");
    const identityResponse=await fetch(sandbox+"/auth/v1/user",{cache:"no-store",redirect:"error",
      headers:{apikey,Authorization:token},signal:AbortSignal.timeout(10000)});
    if(!identityResponse.ok)return send(401,"Please sign in again.");
    const user=await identityResponse.json();
    if(!uuid.test(user?.id??"")||user.is_anonymous===true)return send(401,"Please sign in again.");
    const resolve=async ():Promise<Artifact|undefined>=>{
      const creator=request.role==="creator";
      const rpc=creator?"keep_sandbox_creator_current_artifact":"keep_sandbox_staff_current_artifact";
      const payload=creator?{p_proof:request.id,p_creator:user.id}:{p_review:request.id,p_reviewer:user.id};
      const reply=await fetch(sandbox+"/rest/v1/rpc/"+rpc,{method:"POST",cache:"no-store",redirect:"error",
        headers:{...service,"Content-Type":"application/json"},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
      if(!reply.ok)throw Error("Could not authorize preview.");
      const list=await reply.json();
      return Array.isArray(list)&&list.length===1&&valid(list[0])?list[0]:undefined;
    };
    const first=await resolve();
    if(!first)return send(404,"Preview unavailable.");
    const expected=normalizeTag(first.object_etag);
    const path=first.object_name.split("/").map(encodeURIComponent).join("/");
    const timeout=AbortSignal.timeout(60000);
    const response=await fetch(sandbox+"/storage/v1/object/authenticated/"+bucket+"/"+path,{
      cache:"no-store",redirect:"error",headers:{...service,"If-Match":'"'+expected+'"',...(range?{Range:range}:{})},signal:timeout,
    });
    if(response.status!==(range?206:200) || normalizeTag(response.headers.get("etag"))!==expected ||
       response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase()!=="video/mp4" ||
       (range && !/^bytes \d+-\d+\/\d+$/.test(response.headers.get("content-range")??"")) ||
       !response.body) {
      void response.body?.cancel().catch(()=>{});
      return send(409,"The approved film is unavailable or has changed.");
    }
    // No bytes are handed out when consent, reviewer access, approval or the
    // object changed while Storage was preparing this response.
    let last:Artifact|undefined;
    try{last=await resolve();}catch(cause){void response.body.cancel().catch(()=>{});throw cause;}
    if(!last || last.object_id!==first.object_id || last.object_name!==first.object_name ||
       last.object_generation!==first.object_generation || normalizeTag(last.object_etag)!==expected) {
      void response.body.cancel().catch(()=>{});
      return send(404,"Preview unavailable.");
    }
    const fingerprint=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([first.object_id,first.object_generation,expected])));
    const marker=Array.from(new Uint8Array(fingerprint),x=>x.toString(16).padStart(2,"0")).join("");
    const videoHeaders={...headers,"Content-Type":"video/mp4","X-Keep-Artifact":marker};
    for (const h of ["content-length","content-range","accept-ranges"]){
      const value=response.headers.get(h);
      if(value)Object.assign(videoHeaders,{[h]:value});
    }
    return new Response(response.body,{status:response.status,headers:videoHeaders});
  } catch {return send(503,"Preview unavailable.");}
});
