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
  // Legacy physical cards retain read-only resolution. New publishing and card
  // assignment must go through the protected Keep publication/fulfillment flows.
  if(action==="publish"||action==="register") return error("Use the current Keep app to publish or assign a card.",410);
  if(action==="cards"){
    const {data,error:e}=await admin.from("keep_cards").select("card_code,status,keep_id,recipient_label").eq("creator_id",user.id).order("created_at",{ascending:false});
    return e?error(e.message):reply({cards:data});
  }
  return error("Unknown action",404);
 } catch(e){console.error("keep-card-service error",e);return error("Unable to complete request",500);}
});