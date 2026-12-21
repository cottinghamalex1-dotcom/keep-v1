import { engravingAsset } from "./sandbox-assets.ts";
import { prepareExactProof } from "./prepare-exact-proof.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.0";
import { manifestSchema, ownedPaths } from "./schema.ts";
import { parse } from "npm:opentype.js@1.3.4";
import { buildEngravingSvg, savedEngravingDesign, extractWordmarkPath, TEST_CARD, type EngravingAssets } from "./renderer.ts";

const endpoint=Deno.env.get("SUPABASE_URL")!;
const admin=createClient(endpoint,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
// The isolated QA database accepts only the Keep preview host, never a live purchase.
const launchQA = new URL(endpoint).hostname === "fypbcagmxsxghsuurpeg.supabase.co";
const originQA="https://keep-v1-git-keep-expert-review-sandbox-keep23.vercel.app";
const allowedOrigin=(origin:string)=>launchQA&&origin===originQA;
const uuid=(v:unknown)=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const sha=async (data:BufferSource)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),n=>n.toString(16).padStart(2,"0")).join("");
let cached:Promise<EngravingAssets>|undefined;
async function assets(){
 if(!cached)cached=(async()=>{
  const get=async(path:string,hash:string)=>{
   const buffer=engravingAsset(path);
   if(await sha(buffer)!==hash)throw new Error("Engraving asset revision changed.");
   return buffer;
  };
  const [regular,italic,logo]=await Promise.all([
   get("/fonts/captions/KeepCaptionSerif400.ttf","c3272c4bc9e974df0d3cf4e40cf3eb986aed74021cee51006e9e7c336582be76"),
   get("/fonts/captions/KeepCaptionSerif400Italic.ttf","62eb45b7e0111beb01d651e6e406e5471e40c18cdf73e0f79848a2283855e376"),
   get("/brand/keep-wordmark-ivory.svg","09196987a37ae92511caaca5ec9c628d843f4455978793856e4b056e3ad660d1")]);
  return {regular:parse(regular),italic:parse(italic),logoPath:extractWordmarkPath(new TextDecoder().decode(logo))};
 })().catch(e=>{cached=undefined;throw e;});
 return cached;
}
Deno.serve(async(req)=>{
 const origin=req.headers.get("origin")??"";
 const headers={"Access-Control-Allow-Origin":allowedOrigin(origin)?origin:originQA,"Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Vary":"Origin","Cache-Control":"no-store"};
 const reply=(data:unknown,status=200)=>Response.json(data,{status,headers});
 if(!launchQA)return reply({error:"Sandbox route unavailable."},503);
 if(req.method==="OPTIONS")return new Response(null,{headers});
 if(req.method!=="POST"||(origin&&!allowedOrigin(origin)))return reply({error:"Unsupported request."},403);
 try{
  const worker=req.headers.get("x-keep-email-worker");
  if(worker){
   const {data:allowed}=await admin.rpc("keep_email_verify_worker",{p_token:worker});
   if(allowed!==true)return reply({error:"Unauthorized."},401);
   const body=await req.json();
   if(body.action!=="render-probe")return reply({error:"Invalid probe."},400);
   const a=await assets();
   const basic=buildEngravingSvg(savedEngravingDesign(null,"basic"),a);
   const signature=buildEngravingSvg(TEST_CARD,a);
   return reply({ok:true,basicSha256:await sha(new TextEncoder().encode(basic.svg)),signatureSha256:await sha(new TextEncoder().encode(signature.svg))});
  }
  const token=req.headers.get("authorization")?.replace(/^Bearer /,"");
  if(!token)return reply({error:"Sign in first."},401);
  const {data:{user},error}=await admin.auth.getUser(token);
  if(error||!user?.email_confirmed_at)return reply({error:"Sign in with a verified email."},401);
  const body=await req.json();
  if(body.action==="return"){
   if(launchQA)return reply({error:"Simulated orders cannot enter real production."},403);
   const actor=createClient(endpoint,Deno.env.get("SUPABASE_ANON_KEY")!,{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false}});
   const {data:permitted}=await actor.rpc("keep_is_admin");
   if(!permitted||!uuid(body.purchaseId))return reply({error:"Operator access required."},403);
   const {error:failure}=await admin.rpc("keep_return_production",{p_purchase:body.purchaseId});
   return failure?reply({error:"Production has started or the order is no longer eligible."},409):reply({returned:true});
  }
  if(!uuid(body.keepId)||!["preview","approve","update-shipping","prepare-expert-film"].includes(body.action))return reply({error:"Invalid production request."},400);
  const {data:k,error:ke}=await admin.from("keeps").select("id,status,published_at,published_project").eq("id",body.keepId).eq("owner_id",user.id).maybeSingle();
  if(ke||!k)return reply({error:"Keep not found."},404);
  const {data:p,error:pe}=await admin.from("keep_purchases").select("*").eq("keep_id",k.id).eq("owner_id",user.id).maybeSingle();
  if(pe)throw pe;
  if(!p)return body.action==="preview"?reply({classification:"internal_test"}):reply({error:"A verified purchase is required."},402);
  // The two isolated databases use distinct receipt prefixes and approval RPCs.
  if(!p.paid_at||!p.stripe_checkout_session_id?.startsWith(launchQA?"cs_test_":"cs_live_"))return reply({error:"Verified purchase required."},402);
  const {data:f,error:fe}=await admin.from("keep_fulfillment").select("*").eq("purchase_id",p.id).single();
  if(fe||!f)throw new Error("Fulfillment record missing.");
  const shipping={name:f.shipping_name,address1:f.shipping_address1,address2:f.shipping_address2,city:f.shipping_city,region:f.shipping_region,postalCode:f.shipping_postal_code,country:f.shipping_country};
  if(["approved","in_production","shipped"].includes(p.status)&&f.approved_revision)
   return reply({classification:launchQA?"simulated_approved":"production_approved",revision:f.approved_revision,shipping,approved:true});
  if(p.status!=="reserved"||f.issue_flag||k.status!=="ready"||!k.published_at||!k.published_project)return reply({error:"Finish your Keep or contact support before production."},409);
  if(body.action==="update-shipping"){
   const {error:addressError}=await admin.rpc("keep_update_delivery_address",{p_purchase:p.id,p_owner:user.id,p_shipping:body.shipping,p_expected:body.expectedShipping});
   if(addressError)return reply({error:"Could not update delivery. Check your US shipping address, pending checkout and order status, then reload."},409);
   return reply({updated:true});
  }
  const {data:additions,error:additionsError}=await admin.from("keep_card_additions").select("quantity,state,stripe_session_id").eq("purchase_id",p.id).in("state",["pending","review"]).order("created_at",{ascending:false}).limit(1);
  if(additionsError)throw additionsError;
  const enabled=launchQA&&Deno.env.get("KEEP_SANDBOX_EXPERT_REVIEW_ENABLED")==="true";
  const row=p.sandbox_review_offer?await admin.from("keep_sandbox_expert_reviews")
    .select("state,source").eq("purchase_id",p.id).in("state",["pending","paid","completed","reversed","refund_pending"]).maybeSingle():null;
  if(row?.error)throw row.error;
  const proofEnabled=enabled&&Deno.env.get("KEEP_QA_EXPERT_REVIEW_ARTIFACTS_ENABLED")==="true";
  if(body.action==="prepare-expert-film"){
   if(!proofEnabled||row?.data?.state!=="paid")return reply({error:"The private expert film proof is not available."},409);
   try{
    const expertProofId=await prepareExactProof({purchaseId:p.id,ownerId:user.id,keepId:k.id,revision:k.published_at,
      publishedProject:k.published_project,serviceKey:Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??""});
    return reply({expertProofId,revision:k.published_at});
   }catch{return reply({error:"The exact private film proof is not ready. Keep your draft and try again after rendering."},409);}
  }
  const expertReview=enabled&&p.sandbox_review_offer?{state:row?.data?.state??"none",source:row?.data?.source,available:true}:undefined;
  const pendingAddition=additions?.[0]?{quantity:additions[0].quantity,state:additions[0].state,checkoutCreated:!!additions[0].stripe_session_id}:null;
  const parsed=manifestSchema.safeParse(k.published_project);
  if(!parsed.success)return reply({error:"The saved film needs review. Save it again from the editor."},409);
  const project=parsed.data;
  if(project.keepOrder?.tier!==p.package_tier||f.package_tier!==p.package_tier)return reply({error:"Save your Keep with its current purchased package."},409);
  let paths:string[];try{paths=ownedPaths(project,user.id,k.id);}catch{return reply({error:"The saved film is incomplete."},409);}
  const {data:media,error:me}=await admin.storage.from("keep-media").createSignedUrls(paths,60);
  if(me||!media||media.some(m=>m.error||!m.signedUrl))return reply({error:"A saved recording or memory is missing. Return to the editor."},409);
  const main=p.package_tier!=="basic"||p.basic_engraving_upgrade===true;
  const extraLogo=f.extra_logo_cards??0,extraEngraved=f.extra_engraved_cards??0;
  if(f.included_card_engraved!==main||!Number.isInteger(extraLogo)||!Number.isInteger(extraEngraved)||extraLogo<0||extraEngraved<0||1+extraLogo+extraEngraved!==f.card_count||(!main&&extraEngraved))throw new Error("Card quantities do not match verified purchase.");
  const a=await assets();
  const variants=[{variant:"basic" as const,quantity:(main?0:1)+extraLogo},{variant:"signature" as const,quantity:(main?1:0)+extraEngraved}];
  const artworks=variants.filter(v=>v.quantity>0).map(v=>{const design=savedEngravingDesign(project,v.variant);return {design,quantity:v.quantity,artwork:buildEngravingSvg(design,a)};});
  const digest=await sha(new TextEncoder().encode(JSON.stringify({revision:k.published_at,artworks,shipping})));
  if(body.action==="preview")return reply({classification:launchQA?"simulated_order":"published_customer",revision:k.published_at,artworks,shipping,digest,approved:false,pendingAddition,expertReview,canAddCards:p.pricing_version==="2026-12-02"&&f.card_count<10001,cardStyle:main?"engraved":"classic",extraCardUnitCents:3900,maxAdditionalCards:Math.min(10,10001-f.card_count)});
  if(pendingAddition)return reply({error:"Resolve the additional card checkout before approval."},409);
  if(body.revision!==k.published_at||body.digest!==digest)return reply({error:"Your preview changed. Reload it before approving."},409);
  if(["pending","refund_pending"].includes(row?.data?.state??""))return reply({error:"Complete or cancel the expert review checkout before approval."},409);
  if(row?.data?.state==="paid"){
   if(!proofEnabled||body.expertReviewConsent!==true||!uuid(body.expertProofId))
    return reply({error:"Open and approve the exact private film proof before authorizing an expert review."},409);
   const grant=await admin.rpc("keep_sandbox_review_approve_proof",{p_purchase:p.id,p_owner:user.id,p_proof:body.expertProofId,
    p_artworks:artworks,p_shipping:shipping,p_explicit_consent:true});
   if(grant.error||grant.data!==true)return reply({error:"The exact expert review proof changed. Reload and approve the current preview."},409);
   return reply({classification:"simulated_approved",revision:k.published_at,shipping,approved:true});
  }
  const {error:approval}=await admin.rpc("keep_approve_production",{p_purchase:p.id,p_owner:user.id,p_revision:k.published_at,p_artworks:artworks,p_shipping:shipping});
  if(approval)return reply({error:"Approval could not be saved. Check your package, shipping and pending upgrades, then retry."},409);
  return reply({classification:launchQA?"simulated_approved":"production_approved",revision:k.published_at,shipping,approved:true});
 }catch(e){console.error("Keep production:",e instanceof Error?e.message:"request failed");return reply({error:"Production artwork could not be verified. Please try again or contact Keep support."},503);}
});
