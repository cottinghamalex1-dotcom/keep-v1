import { createClient } from "npm:@supabase/supabase-js@2.57.0";
import { mapSessions } from "./finance.ts";

const url=Deno.env.get("SUPABASE_URL")??"";
const anon=Deno.env.get("SUPABASE_ANON_KEY")??"";
const stripeKey=Deno.env.get("KEEP_STRIPE_REPORTING_KEY")??Deno.env.get("STRIPE_SECRET_KEY")??"";
const origins=new Set(["https://admin.mykeepcard.com","https://app.mykeepcard.com","https://keep-v1.vercel.app","http://localhost:5173","http://localhost:3000"]);
Deno.serve(async(req:Request)=>{
  const origin=req.headers.get("origin")??"";
  const headers={"Access-Control-Allow-Origin":origins.has(origin)?origin:"https://admin.mykeepcard.com","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"private, no-store","Vary":"Origin"};
  const reply=(data:unknown,status=200)=>Response.json(data,{status,headers});
  if(origin&&!origins.has(origin))return reply({error:"Origin is not authorized."},403);
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(req.method!=="POST")return reply({error:"Method not allowed."},405);
  const authorization=req.headers.get("authorization");
  if(!authorization?.startsWith("Bearer ") || !url || !anon)return reply({error:"Administrator sign-in required."},401);
  try{
    const client=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
    const {data:user,error:authError}=await client.auth.getUser(authorization.slice(7));
    if(authError||!user.user)return reply({error:"Administrator sign-in required."},401);
    const {data:allowed,error}=await client.rpc("keep_is_admin");
    if(error||allowed!==true)return reply({error:"Administrator access required."},403);
    if(!/^[sr]k_(live|test)_/.test(stripeKey))return reply({error:"Stripe reporting is not configured."},503);
    const mode=stripeKey.includes("_live_")?"live":"test";
    const sessions:any[]=[];
    // Stripe gives reverse chronological pages. Refuse to return silent partial totals.
    let cursor:string|undefined;
    let includeFees=true;
    for(let page=0;page<100;page++){
      const params=new URLSearchParams({limit:"100"});
      params.append("expand[]",includeFees?"data.payment_intent.latest_charge.balance_transaction":"data.payment_intent.latest_charge");
      if(cursor)params.set("starting_after",cursor);
      const read=()=>fetch("https://api.stripe.com/v1/checkout/sessions?"+params,{headers:{Authorization:"Bearer "+stripeKey},signal:AbortSignal.timeout(20000)});
      let res=await read();
      // A restricted key may not grant Balance Transactions read. Retain exact payments
      // and refunds, but leave the fee metric explicitly unavailable.
      if(!res.ok && includeFees && (res.status===400||res.status===403)){
        includeFees=false;params.set("expand[]","data.payment_intent.latest_charge");res=await read();
      }
      if(!res.ok)return reply({error:"Stripe reporting could not be read. Check the connection and read permissions."},502);
      const body=await res.json();
      if(!Array.isArray(body.data))return reply({error:"Stripe reporting returned an invalid response."},502);
      sessions.push(...body.data);
      if(!body.has_more)return reply(mapSessions(sessions,Math.floor(Date.now()/1000),mode));
      cursor=body.data.at(-1)?.id;
      if(!cursor)break;
    }
    return reply({error:"Reporting is too large to load completely; no partial totals are shown."},503);
  }catch{return reply({error:"Financial reporting is temporarily unavailable. Please refresh."},503);}
});
