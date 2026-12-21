import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { KeepExpertReviewCartOption } from "@/components/keep-expert-review-offer";
import { type KeepTier } from "@/lib/keep-pricing";
const endpoint="https://fypbcagmxsxghsuurpeg.supabase.co";
const publicKey="sb_publishable_G8YT9GP-7dNJ_md8WVwTKg_QJwJqOPF";
const QA_CART_KEY="keep-qa-shop-cart:v1";
const packages=[{id:"basic",name:"Basic",amount:49,voices:1,description:"Logo-only card · up to 1 minute"},{id:"signature",name:"Signature",amount:79,voices:2,description:"Personal engraving · up to 3 minutes"},{id:"deluxe",name:"Deluxe",amount:129,voices:1,description:"Personal engraving · unlimited film and contributors"}] as const;
export const Route=createFileRoute("/shop")({component:LaunchShop});
function LaunchShop(){
 const [tier,setTier]=useState<KeepTier>("signature"),[extraCards,setExtraCards]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState(""),[promo,setPromo]=useState(""),[applied,setApplied]=useState<{code:string;discount:number}|null>(null),[applying,setApplying]=useState(false);
 const [expertAvailable,setExpertAvailable]=useState(false),[expertSelected,setExpertSelected]=useState(false);
 const item=packages.find(x=>x.id===tier)!;
 const addReview=expertSelected&&expertAvailable;
 const subtotalCents=item.amount*100+extraCards*3900+(addReview?497:0);
 const requestIntent=useRef<{cart:string;id:string}|null>(null);
 useEffect(()=>{
  const controller=new AbortController();
  void fetch(endpoint+"/functions/v1/keep-stripe-commerce",{method:"POST",signal:controller.signal,headers:{"Content-Type":"application/json",apikey:publicKey},body:JSON.stringify({action:"availability"})}).then(r=>r.json()).then(r=>setExpertAvailable(r.sandbox===true&&r.open===true&&r.expertReviewAvailable===true)).catch(()=>{});
  try{
   const query=new URLSearchParams(window.location.search);
   const saved=query.get("resumeCart")==="1"
    ? {tier:query.get("tier"),extraCards:Number(query.get("extraCards"))}
    : JSON.parse(window.sessionStorage.getItem(QA_CART_KEY)||"null");
   const restored=packages.find(p=>p.id===saved?.tier);
   if(restored&&Number.isInteger(saved?.extraCards)&&saved.extraCards>=0&&saved.extraCards<=10){
    setTier(restored.id);setExtraCards(saved.extraCards);
   }
  }catch{/* Private browsing or corrupt temporary cart must not block checkout. */}
  return ()=>controller.abort();
 },[]);
 function clearApplied(){setApplied(null);setError("");}
 async function requestCheckout(code?:string){
  const cart=JSON.stringify([tier,extraCards,code??"",expertSelected]);
  if(requestIntent.current?.cart!==cart)requestIntent.current={cart,id:crypto.randomUUID()};
  const resp=await fetch(endpoint+"/functions/v1/keep-stripe-commerce",{method:"POST",headers:{"Content-Type":"application/json",apikey:publicKey},body:JSON.stringify({action:"checkout",tier,voiceCount:item.voices,extraCards,extraCardStyle:tier==="basic"?"classic":"engraved",engravingUpgrade:false,source:"website",expertReview:expertAvailable&&expertSelected,checkoutIntentId:requestIntent.current.id,...(code?{promoCode:code}:{})})});
  const result=await resp.json();if(!resp.ok||!result.sessionId?.startsWith("cs_test_")||!result.url?.startsWith("https://checkout.stripe.com/"))throw Error(result.error||"Sandbox checkout unavailable.");
  return result;
 }
 async function apply(){const code=promo.trim();if(!code||applying||busy)return;setApplying(true);setError("");setApplied(null);try{
  const result=await requestCheckout(code);
  if(!Number.isInteger(result.discountCents)||result.discountCents<=0)throw Error("This promotion does not discount your selected package.");
  setApplied({code:result.promoCode||code,discount:result.discountCents});
 }catch(e){setError(e instanceof Error?e.message:"Could not apply this code.")}finally{setApplying(false)}}
 async function checkout(){if(busy||applying)return;setBusy(true);setError("");try{
  const result=await requestCheckout(addReview?undefined:applied?.code||promo.trim()||undefined);
  try{window.sessionStorage.setItem(QA_CART_KEY,JSON.stringify({tier,extraCards}));}catch{/* Checkout still works without storage. */}
  requestIntent.current=null; // A later intentional purchase must not reuse a completed Checkout Session.
  window.location.assign(result.url);
 }catch(e){setError(e instanceof Error?e.message:"Unable to open checkout");setBusy(false)}}
 return <main className="min-h-screen bg-background px-5 py-16"><div className="mx-auto max-w-xl space-y-6">
  <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Sandbox pre-order · no real charges</p>
  <h1 className="font-display text-4xl">Choose your Keep</h1><p className="text-muted-foreground">This is a simulated pre-order. Use a test card and fictional contact and shipping details only. No physical card will ship.</p>
  <div className="grid gap-3">{packages.map(p=><button type="button" key={p.id} disabled={busy||applying} onClick={()=>{setTier(p.id);clearApplied()}} aria-pressed={tier===p.id} className={"rounded-xl border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#686057] "+(tier===p.id?"border-[#242322] bg-[#242322] text-[#f6f3ed] shadow-sm":"border-border")}><div className="flex items-center justify-between gap-3"><span className="text-xl font-medium">{p.name}</span><span className="flex items-center gap-2 whitespace-nowrap">{tier===p.id&&<span aria-hidden="true" className="text-sm text-[#e8e1d7]">✓</span>}${p.amount}</span></div><p className={"text-sm "+(tier===p.id?"text-[#d7d1c8]":"text-muted-foreground")}>{p.description}</p></button>)}</div>
  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#4b4844] bg-[#373532] p-4 text-[#f6f3ed]">
    <div><p id="keep-card-quantity-label">Additional cards ($39 each)</p><p className="text-xs text-[#d7d1c8]">{1+extraCards} {extraCards===0?"card":"cards"} total · 1 included</p></div>
    <div role="group" aria-labelledby="keep-card-quantity-label" className="inline-flex shrink-0 items-center overflow-hidden rounded-lg border border-[#817970] bg-[#242322]">
      <button type="button" aria-label="Remove one additional card" disabled={extraCards===0||busy||applying} onClick={()=>{setExtraCards(n=>Math.max(0,n-1));clearApplied()}} className="flex h-11 w-11 items-center justify-center text-xl hover:bg-[#45413d] focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#e8e1d7] disabled:opacity-40">−</button>
      <output aria-live="polite" aria-atomic="true" className="min-w-10 border-x border-[#817970] px-2 text-center text-base tabular-nums">{extraCards}</output>
      <button type="button" aria-label="Add one additional card" disabled={extraCards===10||busy||applying} onClick={()=>{setExtraCards(n=>Math.min(10,n+1));clearApplied()}} className="flex h-11 w-11 items-center justify-center text-xl hover:bg-[#45413d] focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#e8e1d7] disabled:opacity-40">+</button>
    </div>
  </div>
  {!addReview&&<div className="rounded-xl border border-[#4b4844] bg-[#373532] p-4 space-y-3 text-[#f6f3ed]">
    <label htmlFor="keep-promo" className="block text-sm font-semibold">Have a promo code?</label>
    <div className="flex gap-2"><input id="keep-promo" placeholder="Enter promo code" value={promo} maxLength={80} autoCapitalize="characters" autoComplete="off" spellCheck={false} disabled={busy||applying} className="min-w-0 flex-1 rounded-lg border border-[#bcb4a9] bg-[#f6f3ed] px-3 py-3 text-sm text-[#242322] placeholder:text-[#6b665f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8e1d7]" onChange={e=>{setPromo(e.target.value);clearApplied()}} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();void apply()}}}/><button className="shrink-0 rounded-lg border border-[#bcb4a9] bg-[#e8e1d7] px-4 text-sm font-medium text-[#242322] hover:bg-[#f6f3ed] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8e1d7] disabled:opacity-60" type="button" disabled={!promo.trim()||busy||applying} onClick={()=>void apply()}>{applying?"Checking…":"Apply"}</button></div>
    {applied?<div className="flex items-center justify-between gap-3 text-sm"><p role="status" className="font-medium text-[#b9e2b9]">{applied.code} applied</p><button className="underline" type="button" disabled={busy||applying} onClick={()=>{setPromo("");clearApplied()}}>Remove</button></div>:<p className="text-xs text-[#d7d1c8]">You can also enter your code at Stripe checkout. One promo per order.</p>}
    {!applied&&promo.trim()&&error&&<button type="button" className="text-sm underline" onClick={()=>{setPromo("");clearApplied()}}>Clear code and enter it at checkout</button>}
  </div>}
  {addReview&&<p className="text-sm text-muted-foreground">This sandbox test does not combine promo codes with expert review.</p>}
  <div className="space-y-2 border-t pt-4">
    {addReview&&<div className="flex justify-between text-sm"><span>Expert review</span><span>$4.97</span></div>}
    <div className="flex justify-between text-base"><span>Subtotal</span><span>${(subtotalCents/100).toFixed(2)}</span></div>
    {applied&&<div className="flex justify-between text-green-700 text-sm"><span>Promotion</span><span>−${(applied.discount/100).toFixed(2)}</span></div>}
    <div className="flex justify-between pt-2 text-xl"><span>Estimated total</span><strong>${((subtotalCents-(addReview?0:applied?.discount??0))/100).toFixed(2)}</strong></div>
  </div>
  <p className="text-sm text-muted-foreground">Standard U.S. shipping included. Tax not enabled in this test yet.</p>
  {error&&<p role="alert" className="text-sm text-red-600">{error}</p>}
  <KeepExpertReviewCartOption available={expertAvailable} selected={expertSelected} onChange={selected=>{if(!busy&&!applying){clearApplied();setExpertSelected(selected);}}}/>
  <button type="button" disabled={busy||applying} onClick={checkout} className="w-full rounded-full bg-foreground py-4 text-background">{busy?"Opening test checkout…":"Open sandbox checkout"}</button>
 </div></main>
}