import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Check, Mail, Eye, EyeOff, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KeepRecipientChoice } from "@/components/keep-recipient-choice";
import { KeepOccasionChoices, chosenKeepOccasion } from "@/components/keep-occasion-and-feelings";
import { relationshipGroups, chosenKeepRecipientRelationship } from "@/lib/keep-recipient-categories";
import { readPurchaseStart, writePurchaseStart, type PurchaseStart } from "@/lib/keep-purchase-start";
import type { KeepSession } from "@/lib/keep-cloud";

type AuthRequest=(path:string,options:RequestInit)=>Promise<any>;
const inputClass="w-full rounded-xl border border-[#CBBCAE] bg-[#fffdf9] px-4 py-4 text-lg text-[#241F19] outline-none focus:ring-2 focus:ring-[#9c8064]/40";
const actionClass="keep-premium-action w-full justify-between";
export function KeepPurchaseWelcome({receipt,api,onAuthenticated}:{receipt:string;api:AuthRequest;onAuthenticated:(session:KeepSession)=>void}){
 const [draft,setDraft]=useState<PurchaseStart|null>(()=>readPurchaseStart(receipt));
 const [step,setStep]=useState(0);
 const [name,setName]=useState("");
 const [email,setEmail]=useState(()=>readPurchaseStart(receipt)?.email||"");
 const [password,setPassword]=useState("");
 const [showPassword,setShowPassword]=useState(false);
 const [returning,setReturning]=useState(false);
 const [open,setOpen]=useState(()=>readPurchaseStart(receipt)?.stage==="voices");
 const [byPassword,setByPassword]=useState(false);
 const [code,setCode]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [custom,setCustom]=useState(()=>{const r=readPurchaseStart(receipt)?.relationship||"";return chosenKeepRecipientRelationship(r)==="Someone else"&&r!=="Someone else"?r:"";});
 useEffect(()=>{if(draft?.stage==="recipient"&&draft.relationship){const id=window.requestAnimationFrame(()=>document.getElementById("purchase-recipient-details")?.scrollIntoView({behavior:"smooth",block:"nearest"}));return()=>window.cancelAnimationFrame(id);}},[draft?.stage,draft?.relationship]);
 const update=(change:Partial<PurchaseStart>)=>{
   if(!draft)return;
   const next={...draft,...change};setDraft(next);writePurchaseStart(receipt,next);
 };
 const finish=(result:any)=>{
   if(!result?.access_token||!result?.user?.id)throw new Error("Please confirm your email before continuing.");
   setPassword("");setCode("");
   onAuthenticated({...result,expires_at:Math.floor(Date.now()/1000)+(result.expires_in||3600)});
 };
 const ask=async(action:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError("");setNotice("");try{await action();}catch(e){setError(e instanceof Error?e.message:"Something went wrong. Please try again.");}finally{setBusy(false);}};
 const signIn=()=>ask(async()=>{const result=await api("/auth/v1/token?grant_type=password",{method:"POST",body:JSON.stringify({email:draft?.email||email.trim(),password})});finish(result);});
 const submit=(e:FormEvent)=>{e.preventDefault();setError("");if(returning){void signIn();return;}if(step<2){setStep(step+1);return;}void ask(async()=>{
   const cleanEmail=email.trim().toLowerCase();
   const redirect=window.location.origin+"/app?payment=success&session_id="+encodeURIComponent(receipt);
   const result=await api("/auth/v1/signup?redirect_to="+encodeURIComponent(redirect),{method:"POST",body:JSON.stringify({email:cleanEmail,password,data:{display_name:name.trim()}})});
   setPassword("");setShowPassword(false);
   if(result.access_token){finish(result);return;}
   const next:PurchaseStart={email:cleanEmail,recipientName:"",relationship:"",occasion:"",occasionDetail:"",stage:"recipient"};
   writePurchaseStart(receipt,next);setDraft(next);setOpen(false);
   window.scrollTo(0,0);
 });};
 const verify=(e:FormEvent)=>{e.preventDefault();if(byPassword){void signIn();return;}void ask(async()=>{finish(await api("/auth/v1/verify",{method:"POST",body:JSON.stringify({email:draft?.email,token:code,type:"signup"})}));});};
 const resend=()=>ask(async()=>{const redirect=window.location.origin+"/app?payment=success&session_id="+encodeURIComponent(receipt);await api("/auth/v1/resend?redirect_to="+encodeURIComponent(redirect),{method:"POST",body:JSON.stringify({type:"signup",email:draft?.email})});setNotice("If confirmation is still needed, a fresh email is on its way.");});
 const nextButton=(label:string,fn:()=>void,disabled=false)=><Button variant="keep" size="touch" className={actionClass} type="button" onClick={fn} disabled={disabled}>{label}<ArrowRight/></Button>;
 const heading=(text:string,sub?:string)=><div className="mb-8"><h1 className="keep-editorial-title">{text}</h1>{sub&&<p className="keep-page-description mt-4">{sub}</p>}</div>;
 if(!draft)return <main className="min-h-dvh bg-background text-foreground"><div className="mx-auto max-w-[540px] px-7 pb-14 pt-10">
   <div className="mb-12 flex items-center justify-between"><span className="keep-wordmark">Keep</span><span className="text-xs uppercase tracking-[.16em] text-[#77695b]">Your story begins here</span></div>
   {!returning&&<div className="mb-10"><div className="flex gap-2" aria-label={"Account setup, step "+(step+1)+" of 3"}>{[0,1,2].map(i=><span key={i} className={"h-1 flex-1 rounded "+(i<=step?"bg-[#524132]":"bg-[#ded5c9]")}/>)}</div><p className="mt-3 text-xs text-muted-foreground">{step+1} of 3</p></div>}
   {returning?heading("Welcome back.","Sign in with the email you used for your purchase."):step===0?heading("Welcome to Keep.","We can’t wait to see what you create. Let’s get to know you first."):step===1?heading("Lovely to meet you, "+name.trim().split(/\s+/)[0]+".","Where should we send your Keep updates?"):heading("Make it yours.","Choose a password so your memories stay safe.")}
   <form onSubmit={submit} className="space-y-5">
    {!returning&&step===0&&<label className="block"><span className="mb-3 block font-display text-2xl">What’s your name?</span><input className={inputClass} required maxLength={80} autoComplete="name" value={name} onChange={e=>setName(e.target.value)} placeholder="Your name" enterKeyHint="next"/></label>}
    {(returning||step===1)&&<label className="block"><span className="mb-3 block font-display text-2xl">What’s a good email?</span><input className={inputClass} required type="email" autoComplete="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" enterKeyHint="next"/><span className="mt-2 block text-xs text-muted-foreground">Use the same email you entered at checkout.</span></label>}
    {(returning||step===2)&&<label className="block"><span className="mb-3 block font-display text-2xl">{returning?"Password":"What’s a good password?"}</span><div className="relative"><input className={inputClass+" pr-12"} required minLength={returning?undefined:8} type={showPassword?"text":"password"} autoComplete={returning?"current-password":"new-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder={returning?"Your password":"At least 8 characters"}/><button type="button" aria-label={showPassword?"Hide password":"Show password"} onClick={()=>setShowPassword(v=>!v)} className="absolute right-4 top-4">{showPassword?<EyeOff/>:<Eye/>}</button></div></label>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button variant="keep" size="touch" className={actionClass} type="submit" disabled={busy||(!returning&&step===0&&!name.trim())}>{busy?"One moment…":returning?"Sign in":step===2?"Let’s begin":"Continue"}<ArrowRight/></Button>
    {!returning&&step>0&&<button className="flex items-center gap-2 text-sm text-muted-foreground" type="button" onClick={()=>{setStep(step-1);setError("");}}><ArrowLeft size={16}/> Back</button>}
   </form>
   <p className="mt-10 border-t border-border pt-6 text-sm text-muted-foreground">{returning?"New to Keep? ":"Already have an account? "}<button type="button" className="font-semibold underline underline-offset-4" onClick={()=>{setReturning(v=>!v);setPassword("");setError("");}}>{returning?"Create your account":"Sign in"}</button></p>
 </div></main>;
 const selection=chosenKeepRecipientRelationship(draft.relationship);
 const ready=!!selection&&(selection==="Myself"||!!draft.recipientName.trim())&&(selection!=="Someone else"||!!custom.trim());
 const nextRecipient=()=>{if(!ready)return;update({relationship:selection==="Someone else"?custom.trim():draft.relationship,stage:"occasion"});setOpen(false);window.scrollTo(0,0);};
 return <main className="min-h-dvh bg-background text-foreground"><div className="mx-auto max-w-[620px] px-7 pb-12 pt-8">
   <header className="mb-7 flex items-center justify-between border-b border-border pb-5"><button aria-label="Go back" className="p-2" type="button" disabled={draft.stage==="recipient"} onClick={()=>{update({stage:draft.stage==="voices"?"occasion":"recipient"});setOpen(false);window.scrollTo(0,0);}}><ArrowLeft/></button><span className="keep-wordmark !text-[28px]">Keep</span><span className="text-xs text-muted-foreground">{draft.stage==="recipient"?"01 / 05":draft.stage==="occasion"?"02 / 05":"03 / 05"}</span></header>
   {draft.stage!=="recipient"&&<div className="sticky top-0 z-20 mb-7 rounded-2xl border border-[#d7c9b9] bg-[#f4eee5] p-4 shadow-sm">
      <button className="flex w-full items-start gap-3 text-left" type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><Mail size={20} className="mt-1 shrink-0"/><span className="flex-1"><strong className="block text-sm">Don’t forget to confirm your email.</strong><span className="mt-1 block text-xs leading-5 text-muted-foreground">{draft.stage==="voices"?"Confirm to save your Keep to your account and continue.":"Keep creating for now. Confirm whenever you’re ready."}</span></span><ChevronDown className={open?"rotate-180":""} size={18}/></button>
      {open&&<div className="mt-4 space-y-3 border-t border-[#d7c9b9] pt-4"><p className="text-sm">Check <strong className="break-all">{draft.email}</strong> for a message from Keep. Your answers are saved in this tab while you confirm.</p><form className="space-y-3" onSubmit={verify}><label className="block text-sm">{byPassword?"Password":"Confirmation code"}<input className={"mt-1 "+inputClass} required type={byPassword?"password":"text"} inputMode={byPassword?undefined:"numeric"} autoComplete={byPassword?"current-password":"one-time-code"} value={byPassword?password:code} onChange={e=>byPassword?setPassword(e.target.value):setCode(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder={byPassword?"Your password":"6-digit code"} /></label><Button className="w-full" variant="keep" type="submit" disabled={busy||(!byPassword&&code.length!==6)}>{busy?"One moment…":byPassword?"Sign in & continue":"Confirm & continue"}</Button></form>
        {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{notice&&<p role="status" className="text-sm">{notice}</p>}
        <div className="flex flex-wrap justify-between gap-3 text-xs"><button type="button" disabled={busy} className="underline" onClick={()=>void resend()}>Resend email</button><button type="button" className="underline" onClick={()=>{setByPassword(v=>!v);setPassword("");setError("");}}>{byPassword?"Use a code instead":"Already confirmed? Sign in"}</button></div>
      </div>}
   </div>}
   {draft.stage==="recipient"&&<>{heading("Who is this Keep for?")}{relationshipGroups.map(group=><section className="mb-7" key={group.title}><h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[.14em] text-[#817365]">{group.title}</h2><div className="grid grid-cols-2 gap-3">{group.options.map(relationship=><KeepRecipientChoice key={relationship} relationship={relationship} selected={selection===relationship} onClick={()=>{if(relationship!=="Someone else")setCustom("");update({relationship,...(relationship==="Myself"?{recipientName:"Myself"}:selection==="Myself"?{recipientName:""}:{})});}}/>)}</div></section>)}{selection&&<div id="purchase-recipient-details" className="rounded-2xl border border-[#d7c9b9] bg-[#f2ede6] p-5 space-y-5">{selection==="Someone else"&&<label className="block text-sm">Who are they to you?<input className={"mt-2 "+inputClass} value={custom} maxLength={50} onChange={e=>setCustom(e.target.value)} placeholder="My coach"/></label>}{selection!=="Myself"&&<label className="block text-sm">What’s their name?<input className={"mt-2 "+inputClass} value={draft.recipientName} maxLength={60} onChange={e=>update({recipientName:e.target.value})} placeholder="Type their name here"/></label>}{nextButton("Continue",nextRecipient,!ready)}</div>}</>}
   {draft.stage==="occasion"&&<>{heading("What are you keeping?","Choose an occasion or moment.")}<KeepOccasionChoices occasion={draft.occasion} occasionDetail={draft.occasionDetail} onChange={update} continueButton={disabled=>nextButton("Continue",()=>{const detail=draft.occasionDetail.trim();update({occasion:chosenKeepOccasion(draft.occasion)==="Other"?detail:draft.occasion,occasionDetail:detail,stage:"voices"});setOpen(true);window.scrollTo(0,0);},disabled)}/></>}
   {draft.stage==="voices"&&<>{heading("Your Keep is taking shape.","Confirm your email above to securely save what you’ve created and continue with the voices behind your Keep.")}<div className="rounded-2xl border border-border p-5 flex items-center gap-3"><Check size={20}/><span>For {draft.recipientName} · {draft.occasion}</span></div></>}
   <p className="mt-8 text-center text-xs text-muted-foreground">Private draft · saved on this tab until email confirmation.</p>
 </div></main>;
}
