import { useState } from "react";
import { ArrowRight, Check, CreditCard, LockKeyhole, MapPin, Minus, PackagePlus, Plus, Truck } from "lucide-react";
import { productionCardCheckout, updateProductionShipping, type ProductionPreview, type ProductionShipping } from "@/lib/keep-checkout";
import { keepMoney } from "@/lib/keep-pricing";

export const premiumReviewAction="keep-home-create-cta relative flex min-h-[58px] w-full items-center justify-center gap-3 rounded-[17px] px-5 py-4 text-center text-sm font-semibold leading-5 text-[#fff9f1] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-45 disabled:pointer-events-none";
export const reviewOutlineAction="flex min-h-12 w-full items-center justify-center gap-2 rounded-[13px] border border-[#cfc3b4] bg-[#fffdf9] px-4 py-3 text-center text-sm font-medium text-[#514538] transition-colors hover:bg-[#f0e8de] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50";
const inputStyle="min-h-12 w-full rounded-[10px] border border-[#d8cfc3] bg-[#fffdf9] px-3 py-2.5 text-base text-[#231f1b] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#957b5e]";
const US_REGIONS="AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY AA AE AP AS GU MP PR VI".split(" ");
const blank:ProductionShipping={name:"",address1:"",address2:null,city:"",region:"",postalCode:"",country:"US"};
type Props={keepId:string;production:ProductionPreview;disabled:boolean;onRefresh:()=>Promise<void>;onEditing:(editing:boolean)=>void;onBusy:(busy:boolean)=>void;onInvalidate:()=>void};
export function KeepProductionChanges({keepId,production,disabled,onRefresh,onEditing,onBusy,onInvalidate}:Props){
 const [editAddress,setEditAddress]=useState(false),[addOpen,setAddOpen]=useState(false),[count,setCount]=useState(1);
 const [address,setAddress]=useState<ProductionShipping>({...blank,...production.shipping,country:"US"});
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const pending=production.pendingAddition;
 const max=Math.min(10,production.maxAdditionalCards??10);
 const locked=disabled||busy;
 const clear=()=>{setError("");setNotice("");onInvalidate();};
 const run=async(task:()=>Promise<void>)=>{setBusy(true);onBusy(true);clear();try{await task();}catch(e){setError(e instanceof Error?e.message:"Something went wrong. Please try again.");}finally{setBusy(false);onBusy(false);}};
 const checkout=(quantity:number)=>void run(async()=>{
  const result=await productionCardCheckout(keepId,"card-addition-start",{quantity});
  if(result.url&&/^https:\/\/checkout\.stripe\.com\//.test(result.url)){window.location.assign(result.url);return;}
  if(result.refresh){await onRefresh();setAddOpen(false);onEditing(false);return;}
  throw new Error("Secure checkout couldn't open. Try again.");
 });
 const refresh=(cancel=false)=>void run(async()=>{
  const response=await productionCardCheckout(keepId,"card-addition-status",cancel?{cancel:true}:{});
  await onRefresh();
  setAddOpen(false);onEditing(false);
  setNotice(response.pending?"Payment is still pending. You can continue or cancel checkout.":cancel?"Checkout resolved. Check your updated order below.":"Order details refreshed.");
 });
 const change=(key:keyof ProductionShipping,value:string)=>setAddress(a=>({...a,[key]:value}));
 const save=()=>void run(async()=>{
  if(!production.shipping)throw new Error("Reload your shipping details.");
  const result=await updateProductionShipping(keepId,address,production.shipping);
  if(!result.updated)throw new Error("Your address was not saved.");
  await onRefresh();setEditAddress(false);onEditing(false);setNotice("Delivery address updated.");
 });
 return <div className="space-y-4">
  <div className="rounded-[16px] border border-[#e0d6ca] bg-[#f7f3ec] p-4">
   <div className="flex items-start justify-between gap-3"><div><div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.18em] text-[#856e54]"><LockKeyhole className="size-3.5"/> Verified purchase</div><p className="mt-1 font-display text-2xl tracking-tight">Your physical cards</p></div><span className="grid size-10 shrink-0 place-items-center rounded-full border border-[#e1d4c4] bg-[#fffdf9] text-[#7b624b]"><PackagePlus className="size-5"/></span></div>
   <div className="mt-3 flex items-center justify-between border-t border-[#dfd5c9] pt-3 text-sm"><span>Already purchased</span><span className="font-semibold tabular-nums">{production.artworks?.reduce((total,a)=>total+a.quantity,0)??0} cards <Check className="inline size-4 text-[#5d7352]"/></span></div>
   {pending?.state==="review"?<p role="alert" className="mt-3 text-sm text-[#8c443a]">A payment needs review. Contact Keep support before sending your order to production.</p>:pending?<div className="mt-3 space-y-2 border-t border-[#dfd5c9] pt-3"><p className="text-sm font-medium">{pending.quantity} extra {pending.quantity===1?"card":"cards"} · payment pending</p><p className="text-xs leading-5 text-[#706456]">Your original card count is unchanged until payment is verified.</p><button className={premiumReviewAction} disabled={locked} type="button" onClick={()=>checkout(pending.quantity)}><CreditCard className="size-4"/> Continue checkout</button><button className={reviewOutlineAction} disabled={locked} type="button" onClick={()=>refresh()}>Check payment</button>{pending.checkoutCreated&&<button className={reviewOutlineAction} disabled={locked} type="button" onClick={()=>refresh(true)}>Cancel extra-card checkout</button>}</div>:production.canAddCards&&(!addOpen?<button type="button" disabled={locked||editAddress} className={reviewOutlineAction+" mt-3"} onClick={()=>{clear();setAddOpen(true);onEditing(true);}}><Plus className="size-4"/> Add additional cards</button>:<div className="mt-4 space-y-3 border-t border-[#dfd5c9] pt-4">
    <div className="flex items-center justify-between gap-3"><div><p className="text-sm font-semibold">{production.cardStyle==="engraved"?"Personalized":"Classic"} cards</p><p className="text-xs text-[#706456]">{keepMoney(production.extraCardUnitCents??3900)} each</p></div><div className="flex items-center overflow-hidden rounded-lg border border-[#d6c7b5] bg-[#fffdf9]"><button type="button" aria-label="Remove one extra card" className="grid size-11 place-items-center disabled:opacity-30" disabled={locked||count<=1} onClick={()=>setCount(n=>n-1)}><Minus className="size-4"/></button><output className="w-8 text-center tabular-nums" aria-live="polite">{count}</output><button type="button" aria-label="Add one extra card" className="grid size-11 place-items-center disabled:opacity-30" disabled={locked||count>=max} onClick={()=>setCount(n=>n+1)}><Plus className="size-4"/></button></div></div>
    <div className="flex items-center justify-between border-t border-[#dfd5c9] pt-3 text-sm"><span>Additional subtotal</span><strong>{keepMoney(count*(production.extraCardUnitCents??3900))}</strong></div><p className="text-xs leading-5 text-[#706456]">Same Keep, same card design. Confirm delivery in secure checkout; your original order is never charged again. Tax, if applicable, is shown at checkout.</p>
    <button type="button" className={premiumReviewAction} disabled={locked} onClick={()=>checkout(count)}><CreditCard className="size-4"/> Pay for {count} extra {count===1?"card":"cards"} <ArrowRight className="size-4"/></button><button type="button" className={reviewOutlineAction} disabled={locked} onClick={()=>{setAddOpen(false);onEditing(false);clear();}}>Keep my current cards</button>
   </div>)}
  </div>
  <div className="rounded-[16px] border border-[#e0d6ca] bg-[#f7f3ec] p-4">
   <div className="flex items-center justify-between gap-3"><div><p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.18em] text-[#856e54]"><Truck className="size-3.5"/> Delivery details</p><h3 className="mt-1 font-display text-2xl">Shipping to</h3></div>{!editAddress&&<button type="button" disabled={locked||!!pending||addOpen||!production.shipping} className="rounded-lg border border-[#d7c8b8] bg-[#fffdf9] px-3 py-2 text-xs font-medium disabled:opacity-50" onClick={()=>{clear();setAddress({...blank,...production.shipping,country:"US"});setEditAddress(true);onEditing(true);}}>Edit address</button>}</div>
   {editAddress?<form className="mt-4 space-y-3" onSubmit={e=>{e.preventDefault();save();}}>
    {([["name","Recipient / full name","shipping name",100],["address1","Street address","shipping address-line1",150],["address2","Apartment or suite (optional)","shipping address-line2",150],["city","City","shipping address-level2",100]] as const).map(([key,label,autoComplete,maxLength])=><label key={key} className="block text-xs font-medium text-[#514538]">{label}<input className={inputStyle+" mt-1"} required={key!=="address2"} maxLength={maxLength} autoComplete={autoComplete} value={address[key]??""} disabled={locked} onChange={e=>change(key,e.target.value)}/></label>)}
    <div className="grid grid-cols-2 gap-3"><label className="block text-xs font-medium text-[#514538]">State<select className={inputStyle+" mt-1"} required autoComplete="shipping address-level1" value={address.region?.toUpperCase()??""} disabled={locked} onChange={e=>change("region",e.target.value)}><option value="">Choose state</option>{US_REGIONS.map(r=><option key={r}>{r}</option>)}</select></label><label className="block text-xs font-medium text-[#514538]">ZIP code<input className={inputStyle+" mt-1"} required pattern="[0-9]{5}(-[0-9]{4})?" autoComplete="shipping postal-code" inputMode="numeric" maxLength={10} value={address.postalCode??""} disabled={locked} onChange={e=>change("postalCode",e.target.value)}/></label></div>
    <p className="flex items-center gap-2 text-xs"><MapPin className="size-4"/> United States · standard shipping</p>
    <button className={premiumReviewAction} type="submit" disabled={locked}><Check className="size-4"/> {busy?"Saving…":"Save delivery address"}</button><button type="button" className={reviewOutlineAction} disabled={locked} onClick={()=>{setEditAddress(false);onEditing(false);clear();}}>Cancel changes</button>
   </form>:<div className="mt-3 text-sm leading-6">{production.shipping?<><p className="font-medium">{production.shipping.name}</p><p>{production.shipping.address1} {production.shipping.address2}</p><p>{production.shipping.city}, {production.shipping.region} {production.shipping.postalCode}</p><p>{production.shipping.country}</p></>:<p>Shipping details unavailable.</p>}<p className="mt-3 text-xs leading-5 text-[#706456]">Ship directly to your recipient or another address. Your original billing details stay unchanged.</p></div>}
  </div>
  {error&&<p role="alert" className="rounded-lg border border-[#e6cbbd] bg-[#fff3ed] p-3 text-xs text-[#8c443a]">{error} <button className="underline" type="button" disabled={locked} onClick={()=>refresh()}>Refresh order</button></p>}
  {notice&&<p role="status" className="text-xs text-[#52634d]">{notice}</p>}
 </div>;
}
