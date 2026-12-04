import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.0";

const url = Deno.env.get("SUPABASE_URL")!;
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const publishable = Deno.env.get("SUPABASE_ANON_KEY")!;
const admin = createClient(url, service, { auth: { persistSession: false } });
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization,apikey,content-type", "Access-Control-Allow-Methods": "POST,OPTIONS" };
const reply = (data: unknown, status=200) => new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control":"no-store" } });
const error = (message: string,status=400) => reply({error:message},status);
const short = (v: unknown,n=120) => typeof v==="string" ? v.trim().slice(0,n) : "";
const permitted = (v: unknown) => typeof v==="string" && /^[a-z0-9_-]{2,70}$/i.test(v);
Deno.serve(async (req) => {
 if (req.method==="OPTIONS") return new Response(null,{headers:cors});
 if (req.method!=="POST") return error("Method not allowed",405);
 try {
  const body=await req.json();
  const action=short(body?.action,30);
  if (action==="resolve") {
    const code=short(body?.code,100);
    if(!permitted(code)) return error("Invalid card",404);
    const {data:card,error:ce}=await admin.from("keep_cards").select("id,card_code,status,keep_id,card_url_token").eq("card_url_token",code).maybeSingle();
    if(ce||!card) return error("Card not found",404);
    if(!card.keep_id||!["activated","gifted","claimed"].includes(card.status)) return reply({status:"unactivated"});
    const {data:keep,error:ke}=await admin.from("keeps").select("recipient_token,status").eq("id",card.keep_id).single();
    if(ke||!keep||keep.status!=="ready"||!keep.recipient_token) return reply({status:"unactivated"});
    // Older registered cards exchange their credential for the same expiring
    // viewer URL. Do not return a second, longer-lived copy of the manifest.
    const response=await fetch(url+"/functions/v1/keep-publish",{
      method:"POST",headers:{apikey:publishable,"Content-Type":"application/json"},
      body:JSON.stringify({action:"exchange-card",token:keep.recipient_token}),
      signal:AbortSignal.timeout(12000),
    });
    if(!response.ok)return error("Your Keep could not open. Tap the card again.",response.status);
    const grant=await response.json();
    return reply({status:"ready",token:grant.token,expiresAt:grant.expiresAt,viewingUrl:"https://open.mykeepcard.com/recipient?view="+encodeURIComponent(grant.token)});
  }
  const auth=req.headers.get("Authorization");
  if(!auth?.startsWith("Bearer ")) return error("Sign in required",401);
  const userClient=createClient(url,publishable,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
  const {data:{user},error:ue}=await userClient.auth.getUser(auth.slice(7));
  if(ue||!user) return error("Session expired. Sign in again.",401);
  if(action==="publish"){
    const id=short(body?.keepId,70);
    const title=short(body?.recipientName,70);
    if(!title) return error("Recipient name is required");
    const values={owner_id:user.id,recipient_name:title,relationship:short(body?.relationship,80),occasion:short(body?.occasion,80),message_paragraphs:Array.isArray(body?.project?.messageParagraphs)?body.project.messageParagraphs.slice(0,50).map((p:unknown)=>short(p,5000)):[],music_mood:short(body?.project?.musicMood,80),caption_style:short(body?.project?.captionStyle,80),visual_style:short(body?.project?.visualStyle,80),experience:body?.experience??{},published_project:body?.project??{},published_at:new Date().toISOString(),status:"ready"};
    let result;
    if(id){const {data,error:e}=await admin.from("keeps").update(values).eq("id",id).eq("owner_id",user.id).select("id").maybeSingle();if(e) return error(e.message); if(!data) return error("Keep not found",404);result=data;}
    else {const {data,error:e}=await admin.from("keeps").insert(values).select("id").single();if(e) return error(e.message);result=data;}
    return reply({keepId:result.id});
  }
  if(action==="register"){
    const keepId=short(body?.keepId,70), code=short(body?.code,100);
    if(!permitted(code)) return error("Enter a valid card code");
    const {data:keep}=await admin.from("keeps").select("id").eq("id",keepId).eq("owner_id",user.id).eq("status","ready").maybeSingle();
    if(!keep) return error("Publish this Keep first",403);
    const {data:existing,error:ee}=await admin.from("keep_cards").select("id,creator_id,keep_id,status,card_code").eq("card_code",code).maybeSingle();
    if(ee) return error(ee.message);
    if(existing && existing.creator_id!==user.id) return error("This card is already registered",409);
    if(existing && existing.keep_id && existing.keep_id!==keepId) return error("This card is already linked to another Keep",409);
    const {data:other}=await admin.from("keep_cards").select("id").eq("keep_id",keepId).not("status","in","(lost,replaced)").maybeSingle();
    if(other && other.id!==existing?.id) return error("This Keep is already linked to a card",409);
    const patch={creator_id:user.id,keep_id:keepId,recipient_label:short(body?.label,80),status:"activated",updated_at:new Date().toISOString()};
    const {data:card,error:ce}=existing ? await admin.from("keep_cards").update(patch).eq("id",existing.id).eq("creator_id",user.id).select("card_code").single() : await admin.from("keep_cards").insert({...patch,card_code:code}).select("card_code").single();
    if(ce) return error(ce.message);
    const {data:tokenRow}=await admin.from("keep_cards").select("card_url_token").eq("card_code",card.card_code).single();
    return reply({code:tokenRow?.card_url_token});
  }
  if(action==="cards"){
    const {data,error:e}=await admin.from("keep_cards").select("card_code,status,keep_id,recipient_label").eq("creator_id",user.id).order("created_at",{ascending:false});
    return e?error(e.message):reply({cards:data});
  }
  return error("Unknown action",404);
 } catch(e){console.error("keep-card-service error",e);return error("Unable to complete request",500);}
});