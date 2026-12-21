const project="https://fypbcagmxsxghsuurpeg.supabase.co";
const origin="https://keep-v1-git-keep-creation-kit-integrated-qa-keep23.vercel.app";

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const receipt=/^cs_test_[a-zA-Z0-9]+$/;
const intent=/^pi_[a-zA-Z0-9]+$/;
const allowedSections=new Set(["memories","ingredients","reveal","review"]);
type Candidate={purchase_id:string;payment_intent_id:string;claimed:boolean};
const defaults={"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff","Vary":"Origin"};
Deno.serve(async(req:Request)=>{
 const sameOrigin=req.headers.get("Origin")===origin;
 const headers=sameOrigin?{...defaults,"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS",
  "Access-Control-Allow-Headers":"authorization, apikey, content-type"}:defaults;
 const reply=(body:object,status=200)=>Response.json(body,{status,headers});
 if(!sameOrigin||Deno.env.get("SUPABASE_URL")!==project||Deno.env.get("KEEP_QA_CREATION_KIT_ENABLED")!=="true")
  return reply({error:"Creation Kit unavailable."},404);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply({error:"Method unavailable."},405);
 const token=req.headers.get("authorization")??"", anon=Deno.env.get("SUPABASE_ANON_KEY");
 if(!anon||!/^Bearer [\w.-]+$/.test(token)||token.length>4096)return reply({error:"Please sign in again."},401);
 const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"",key=Deno.env.get("STRIPE_SECRET_KEY")??"";
 const approvedDigest=Deno.env.get("KEEP_QA_CREATION_KIT_PDF_SHA256")??"";
 const revision=Deno.env.get("KEEP_QA_CREATION_KIT_ASSET_REVISION")??"";
 const expectedBytes=Number(Deno.env.get("KEEP_QA_CREATION_KIT_PDF_BYTES"));
 const object="keep-qa-creation-kit/creation-kit-"+revision+".pdf";
 if(!(/^[a-f0-9]{32}$/.test(revision))||!Number.isInteger(expectedBytes)||expectedBytes<1024||expectedBytes>1024*1024)
  return reply({error:"Creation Kit unavailable."},503);
 if(!service||!/^(?:sk|rk)_test_[a-zA-Z0-9]+$/.test(key)||!(/^[a-f0-9]{64}$/.test(approvedDigest)))
  return reply({error:"Creation Kit unavailable."},503);
 const dbHeaders={apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json"};
 const rpc=(name:string,body:object)=>fetch(project+"/rest/v1/rpc/"+name,{method:"POST",headers:dbHeaders,redirect:"error",
   cache:"no-store",signal:AbortSignal.timeout(7000),body:JSON.stringify(body)});
 try {
  const reader=req.body?.getReader();
  if(!reader)return reply({error:"Invalid request."},400);
  const bytes=new Uint8Array(512);let used=0;
  for(;;){const {done,value}=await reader.read();if(done)break;
    if(used+value.length>bytes.length){await reader.cancel();return reply({error:"Invalid request."},400);}
    bytes.set(value,used);used+=value.length;}
  let input;
  try{input=JSON.parse(new TextDecoder().decode(bytes.subarray(0,used)));}catch{return reply({error:"Invalid request."},400);}
  if(!input||Array.isArray(input)||Object.keys(input).some(k=>!["action","sessionId","eventId","section"].includes(k))||
   !["availability","download"].includes(input.action)||
   (input.sessionId!==undefined&&(typeof input.sessionId!=="string"||!receipt.test(input.sessionId)))||
   (input.section!==undefined&&(input.action!=="download"||!allowedSections.has(input.section)))||
   (input.action==="download"?!(typeof input.eventId==="string"&&uuid.test(input.eventId)):input.eventId!==undefined))
    return reply({error:"Invalid request."},400);
  const identity=await fetch(project+"/auth/v1/user",{headers:{apikey:anon,Authorization:token},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(5000)});
  if(!identity.ok)return reply({error:"Please sign in again."},401);
  const user=await identity.json();
  if(typeof user?.id!=="string"||!uuid.test(user.id)||!user.email_confirmed_at||user.is_anonymous===true)
    return reply({error:"Please sign in again."},401);
  const rows=await rpc("keep_kit_delivery_candidates",{p_owner_id:user.id,p_session_id:input.sessionId??null,p_verified_email:input.sessionId&&typeof user.email==="string"?user.email:null});
  if(!rows.ok)return reply({error:"Creation Kit unavailable."},503);
  const candidates=await rows.json();
  if(!Array.isArray(candidates)||candidates.length>12)return reply({error:"Creation Kit unavailable."},503);
  const eligiblePayments=await Promise.all(candidates.map(async(p:Candidate)=>{
    if(!uuid.test(p.purchase_id)||!intent.test(p.payment_intent_id))return null;
    const settled=await fetch("https://api.stripe.com/v1/payment_intents/"+encodeURIComponent(p.payment_intent_id)+"?expand%5B%5D=latest_charge",{
      headers:{Authorization:"Bearer "+key},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(7000),
    });
    if(!settled.ok)return null;
    const i=await settled.json(), c=i?.latest_charge;
    return i.id===p.payment_intent_id&&i.livemode===false&&i.status==="succeeded"&&i.currency==="usd"&&i.amount_received>0
       &&c?.payment_intent===i.id&&c.livemode===false&&c.paid===true&&c.amount_refunded===0&&c.disputed===false ? p : null;
  }));
  const eligible=eligiblePayments.find((row:Candidate|null)=>row!==null);
  if(input.action==="availability")return reply({available:!!eligible});
  if(!eligible)return reply({error:"This Creation Kit is not available for this account."},404);
  const storage=await fetch(project+"/storage/v1/object/authenticated/"+object,{headers:dbHeaders,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(9000)});
  if(!storage.ok||storage.headers.get("Content-Type")?.split(";")[0]!=="application/pdf"||Number(storage.headers.get("Content-Length"))!==expectedBytes||!storage.body){
    void storage.body?.cancel().catch(()=>{});return reply({error:"Creation Kit unavailable."},503);}
  const get=storage.body.getReader();const data=new Uint8Array(expectedBytes);let offset=0;
  for(;;){const {done,value}=await get.read();if(done)break;
    if(offset+value.length>data.length){await get.cancel();return reply({error:"Creation Kit unavailable."},503);}
    data.set(value,offset);offset+=value.length;}
  if(offset!==expectedBytes||new TextDecoder().decode(data.subarray(0,5))!=="%PDF-")
   return reply({error:"Creation Kit unavailable."},503);
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),n=>n.toString(16).padStart(2,"0")).join("");
  if(digest!==approvedDigest)return reply({error:"Creation Kit unavailable."},503);
  // Never record an open on app landing, and never claim a section of the PDF
  // was read. A metrics delivery error must not interfere with the purchase.
  try{if(eligible.claimed)await rpc("keep_record_kit_access",{p_owner_id:user.id,p_purchase_id:eligible.purchase_id,p_event_id:input.eventId,p_section:input.section??null});}
  catch{/* Activity metric is optional. */}
  return new Response(data,{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="The Keep Creation Kit.pdf"'}});
 }catch{return reply({error:"Creation Kit unavailable."},503);}
});
