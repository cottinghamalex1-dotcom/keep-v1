import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { type KeepTier } from "@/lib/keep-pricing";
const endpoint="https://vhpnckeagwgbyvvzyjla.supabase.co";
const publicKey="sb_publishable_G8YT9GP-7dNJ_md8WVwTKg_QJwJqOPF";
const packages=[{id:"basic",name:"Basic",amount:49,voices:1,description:"Logo-only card · up to 1 minute"},{id:"signature",name:"Signature",amount:79,voices:2,description:"Personal engraving · up to 3 minutes"},{id:"deluxe",name:"Deluxe",amount:129,voices:1,description:"Personal engraving · unlimited film and contributors"}] as const;
export const Route=createFileRoute("/shop")({component:LaunchShop});
function LaunchShop(){
 const [tier,setTier]=useState<KeepTier>("signature"),[extraCards,setExtraCards]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const item=packages.find(x=>x.id===tier)!;
 async function checkout(){setBusy(true);setError("");try{
  const resp=await fetch(endpoint+"/functions/v1/keep-stripe-commerce",{method:"POST",headers:{"Content-Type":"application/json",apikey:publicKey},body:JSON.stringify({action:"checkout",tier,voiceCount:item.voices,extraCards,extraCardStyle:tier==="basic"?"classic":"engraved",engravingUpgrade:false,source:"website",checkoutIntentId:crypto.randomUUID()})});
  const result=await resp.json();if(!resp.ok||!result.sessionId?.startsWith("cs_test_")||!result.url?.startsWith("https://checkout.stripe.com/"))throw Error(result.error||"Sandbox checkout unavailable.");
  window.location.assign(result.url);
 }catch(e){setError(e instanceof Error?e.message:"Unable to open checkout");setBusy(false)}}
 return <main className="min-h-screen bg-background px-5 py-16"><div className="mx-auto max-w-xl space-y-6">
  <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Launch testing · no real charges</p>
  <h1 className="font-display text-4xl">Choose your Keep</h1><p className="text-muted-foreground">This is the isolated checkout test. Use Stripe test card numbers only. Enter HOLIDAY20 at Stripe checkout.</p>
  <div className="grid gap-3">{packages.map(p=><button type="button" key={p.id} onClick={()=>setTier(p.id)} aria-pressed={tier===p.id} className={"rounded-xl border p-4 text-left "+(tier===p.id?"border-foreground bg-muted":"border-border")}><div className="flex justify-between"><span className="text-xl font-medium">{p.name}</span><span>${p.amount}</span></div><p className="text-sm text-muted-foreground">{p.description}</p></button>)}</div>
  <label className="flex items-center justify-between">Additional cards ($39 each)<input type="number" min={0} max={10} value={extraCards} className="w-20 rounded border p-2" onChange={e=>setExtraCards(Math.max(0,Math.min(10,Math.floor(Number(e.currentTarget.value)||0))))}/></label>
  <div className="flex justify-between border-t pt-4 text-xl"><span>Subtotal</span><strong>${item.amount+extraCards*39}</strong></div>
  <p className="text-sm text-muted-foreground">Standard U.S. shipping included. Tax not enabled in this test yet.</p>
  {error&&<p role="alert" className="text-sm text-red-600">{error}</p>}
  <button type="button" disabled={busy} onClick={checkout} className="w-full rounded-full bg-foreground py-4 text-background">{busy?"Opening test checkout…":"Open sandbox checkout"}</button>
  <div className="flex gap-5 text-sm underline"><a href="/app">Creative app</a><a href="/admin">Admin dashboard</a></div>
 </div></main>
}