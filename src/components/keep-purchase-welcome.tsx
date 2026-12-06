import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Mail, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { readPurchaseStart } from "@/lib/keep-purchase-start";
import type { KeepSession } from "@/lib/keep-cloud";

type AuthRequest=(path:string,options:RequestInit)=>Promise<any>;
const inputClass="w-full rounded-xl border border-[#CBBCAE] bg-[#fffdf9] px-4 py-4 text-lg text-[#241F19] outline-none focus:ring-2 focus:ring-[#9c8064]/40";
const actionClass="keep-premium-action w-full justify-between";
const PASSCODE_LENGTH=8; // Matches the launch-testing Supabase Auth email OTP setting.
const pendingKey=(receipt?:string|null)=>"keep-pending-signup:"+(receipt||"account");
function pendingEmail(receipt?:string|null):string {
  try {const item=JSON.parse(localStorage.getItem(pendingKey(receipt))||"null");if(item&&typeof item.email==="string"&&typeof item.at==="number"&&Date.now()-item.at>=0&&Date.now()-item.at<86400000)return item.email.slice(0,254);localStorage.removeItem(pendingKey(receipt));}catch{/* storage optional */}
  return receipt?readPurchaseStart(receipt)?.email||"":"";
}
function rememberPending(receipt:string|null|undefined,email:string){try{localStorage.setItem(pendingKey(receipt),JSON.stringify({email,at:Date.now()}));}catch{/* current tab still works */}}
function forgetPending(receipt:string|null|undefined){try{localStorage.removeItem(pendingKey(receipt));}catch{/* storage unavailable */}}

export function KeepPurchaseWelcome({receipt,api,onAuthenticated,initialEmail="",initialPending=false,onForgotPassword,initialReturning=false}:{receipt?:string|null;api:AuthRequest;onAuthenticated:(session:KeepSession)=>void;initialEmail?:string;initialPending?:boolean;onForgotPassword?:(email:string)=>void;initialReturning?:boolean}){
 const [email,setEmail]=useState(()=>pendingEmail(receipt)||initialEmail);
 const [step,setStep]=useState(()=>pendingEmail(receipt)||initialPending?3:0);
 const [name,setName]=useState("");
 const [password,setPassword]=useState("");
 const [showPassword,setShowPassword]=useState(false);
 const [returning,setReturning]=useState(initialReturning);
 const [code,setCode]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [resendAt,setResendAt]=useState(0);
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{if(resendAt<=Date.now())return;const timer=window.setInterval(()=>{const t=Date.now();setNow(t);if(t>=resendAt)window.clearInterval(timer);},1000);return()=>window.clearInterval(timer);},[resendAt]);
 const seconds=Math.max(0,Math.ceil((resendAt-now)/1000));
 const redirect=()=>window.location.origin+(receipt?"/app?payment=success&session_id="+encodeURIComponent(receipt):"/app");
 const cleanEmail=()=>email.trim().toLowerCase();
 const coolDown=()=>{setNow(Date.now());setResendAt(Date.now()+60000);};
 const finish=(result:any)=>{
   if(!result?.access_token||!result?.user?.id||!result.user.email_confirmed_at)throw new Error("Please verify your email before continuing.");
   forgetPending(receipt);setPassword("");setCode("");
   onAuthenticated({...result,expires_at:Math.floor(Date.now()/1000)+(result.expires_in||3600)});
 };
 const ask=async(action:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError("");setNotice("");try{await action();}catch(e){setError(e instanceof Error?e.message:"Something went wrong. Please try again.");}finally{setBusy(false);}};
 const verifyStep=(address:string)=>{setEmail(address);rememberPending(receipt,address);setReturning(false);setPassword("");setShowPassword(false);setCode("");setStep(3);window.scrollTo(0,0);};
 const signIn=()=>ask(async()=>{
   try{finish(await api("/auth/v1/token?grant_type=password",{method:"POST",body:JSON.stringify({email:cleanEmail(),password})}));}
   catch(e){if(e instanceof Error&&/email.{0,12}not confirmed|email_not_confirmed/i.test(e.message)){verifyStep(cleanEmail());setNotice("Enter your confirmation code, or request a fresh one.");return;}throw e;}
 });
 const submit=(e:FormEvent)=>{e.preventDefault();setError("");
   if(returning){void signIn();return;}
   if(step===3){if(code.length!==PASSCODE_LENGTH)return;void ask(async()=>{try{finish(await api("/auth/v1/verify",{method:"POST",body:JSON.stringify({email:cleanEmail(),token:code,type:"signup"})}));}catch(e){if(e instanceof Error&&/expired|invalid|token|otp/i.test(e.message))throw new Error("That code is incorrect or has expired. Check the latest email or request a new code.");throw e;}});return;}
   if(step===0&&!name.trim())return;
   if(step<2){setStep(step+1);return;}
   void ask(async()=>{
     const address=cleanEmail();
     const result=await api("/auth/v1/signup?redirect_to="+encodeURIComponent(redirect()),{method:"POST",body:JSON.stringify({email:address,password,data:{display_name:name.trim()}})});
     // Never silently skip inbox verification if Auth is misconfigured.
     if(result?.access_token)throw new Error("Email verification is not configured correctly. Please contact Keep support.");
     verifyStep(address);coolDown();
   });
 };
 const resend=()=>ask(async()=>{await api("/auth/v1/resend?redirect_to="+encodeURIComponent(redirect()),{method:"POST",body:JSON.stringify({type:"signup",email:cleanEmail()})});rememberPending(receipt,cleanEmail());coolDown();setCode("");setNotice("Check your inbox for a fresh code.");});
 const heading=(text:string,sub?:string)=><div className="mb-8"><h1 className="keep-editorial-title">{text}</h1>{sub&&<p className="keep-page-description mt-4">{sub}</p>}</div>;
 return <main className="min-h-dvh bg-background text-foreground"><div className="mx-auto max-w-[540px] px-7 pb-14 pt-10">
   <div className="mb-12 flex items-center justify-between"><span className="keep-wordmark">Keep</span><span className="text-xs uppercase tracking-[.16em] text-[#77695b]">Your story begins here</span></div>
   {!returning&&<div className="mb-10"><div className="flex gap-2" aria-label={"Account setup, step "+(step+1)+" of 4"}>{[0,1,2,3].map(i=><span key={i} className={"h-1 flex-1 rounded "+(i<=step?"bg-[#524132]":"bg-[#ded5c9]")}/>)}</div><p className="mt-3 text-xs text-muted-foreground">{step+1} of 4</p></div>}
   {returning?heading("Welcome back.",receipt?"Sign in with the email you used for your purchase.":"Sign in to your Keep account."):step===0?heading("Welcome to Keep.","We can’t wait to see what you create. Let’s get to know you first."):step===1?heading("Lovely to meet you"+(name.trim()?", "+name.trim().split(/\s+/)[0]:"")+".","Where should we send your Keep updates?"):step===2?heading("Make it yours.","Choose a password so your memories stay safe."):heading("Check your email.","One last thing before we begin. Enter the eight-digit passcode so your Keep will be saved to your account and you can pick up where you leave off.")}
   {!returning&&step===3&&<div className="mb-6 flex items-center gap-3 rounded-2xl border border-[#d7c9b9] bg-[#f4eee5] p-4"><Mail size={22} strokeWidth={1.5} className="shrink-0 text-[#74614d]"/><div><span className="block text-xs uppercase tracking-wider text-muted-foreground">Sent to</span><strong className="break-all text-sm">{email}</strong></div></div>}
   <form onSubmit={submit} className="space-y-5" aria-busy={busy}>
    {!returning&&step===0&&<label className="block"><span className="mb-3 block font-display text-2xl">What’s your name?</span><input className={inputClass} required maxLength={80} autoComplete="name" value={name} onChange={e=>setName(e.target.value)} placeholder="Your name" enterKeyHint="next"/></label>}
    {(returning||step===1)&&<label className="block"><span className="mb-3 block font-display text-2xl">What’s a good email?</span><input className={inputClass} required type="email" autoComplete="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" enterKeyHint="next"/>{receipt&&<span className="mt-2 block text-xs text-muted-foreground">Use the same email you entered at checkout.</span>}</label>}
    {(returning||step===2)&&<label className="block"><span className="mb-3 block font-display text-2xl">{returning?"Password":"What’s a good password?"}</span><div className="relative"><input className={inputClass+" pr-12"} required minLength={returning?undefined:8} type={showPassword?"text":"password"} autoComplete={returning?"current-password":"new-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder={returning?"Your password":"At least 8 characters"}/><button type="button" aria-label={showPassword?"Hide password":"Show password"} onClick={()=>setShowPassword(v=>!v)} className="absolute right-4 top-4">{showPassword?<EyeOff/>:<Eye/>}</button></div></label>}
    {returning&&onForgotPassword&&<button type="button" disabled={busy} className="block ml-auto text-sm font-semibold underline underline-offset-4" onClick={()=>onForgotPassword(email)}>Forgot your password?</button>}
    {!returning&&step===3&&<label className="block"><span className="mb-3 block font-display text-2xl">Your passcode</span><input className={inputClass+" text-center font-mono text-2xl tracking-[.22em] sm:text-3xl"} type="text" inputMode="numeric" autoComplete="one-time-code" pattern={"[0-9]{"+PASSCODE_LENGTH+"}"} required value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,"").slice(0,PASSCODE_LENGTH))} placeholder={"0".repeat(PASSCODE_LENGTH)} enterKeyHint="go"/><span className="mt-2 block text-xs text-muted-foreground">Paste the code or use your phone’s autofill.</span></label>}
    {notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button variant="keep" size="touch" className={actionClass} type="submit" disabled={busy||(!returning&&step===0&&!name.trim())||(!returning&&step===3&&code.length!==PASSCODE_LENGTH)}>{busy?"One moment…":returning?"Sign in":step===3?"Let’s begin":step===2?"Send my passcode":"Continue"}<ArrowRight/></Button>
    {!returning&&step>0&&step<3&&<button className="flex items-center gap-2 text-sm text-muted-foreground" type="button" onClick={()=>{setStep(step-1);setError("");}}><ArrowLeft size={16}/> Back</button>}
   </form>
   {!returning&&step===3&&<div className="mt-6 space-y-4 text-sm text-muted-foreground"><p>Didn’t get the email? Check spam, or <button type="button" disabled={busy||seconds>0} className="font-semibold underline underline-offset-4 disabled:opacity-50" onClick={()=>void resend()}>{seconds>0?"resend in "+seconds+"s":"send a new passcode"}</button>.</p><button type="button" disabled={busy} className="underline underline-offset-4" onClick={()=>{forgetPending(receipt);setCode("");setPassword("");setStep(0);setError("");setNotice("");}}>Use a different email</button></div>}
   <p className="mt-10 border-t border-border pt-6 text-sm text-muted-foreground">{returning?"New to Keep? ":step===3?"Already confirmed your email? ":"Already have an account? "}<button type="button" className="font-semibold underline underline-offset-4" disabled={busy} onClick={()=>{setReturning(v=>!v);setPassword("");setCode("");setNotice("");setError("");}}>{returning?"Create your account":"Sign in"}</button></p>
 </div></main>;
}
