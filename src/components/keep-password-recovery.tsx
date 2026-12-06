import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail } from "lucide-react";
import type { KeepSession } from "@/lib/keep-cloud";
import "./keep-customer-auth.css";

type Props = {
  initialEmail: string;
  api: (path: string, options?: RequestInit, token?: string) => Promise<any>;
  onBack: (email: string) => void;
  onAuthenticated: (session: KeepSession) => void;
};
type Step = "email" | "code" | "password" | "done";
const post = (body: object): RequestInit => ({method: "POST", body: JSON.stringify(body), signal: AbortSignal.timeout(20000)});

export function KeepPasswordRecovery({initialEmail, api, onBack, onAuthenticated}: Props) {
  const [step,setStep] = useState<Step>("email");
  const [email,setEmail] = useState(initialEmail);
  const [code,setCode] = useState("");
  const [password,setPassword] = useState("");
  const [confirm,setConfirm] = useState("");
  const [showPassword,setShowPassword] = useState(false);
  const [showConfirm,setShowConfirm] = useState(false);
  const passwordInput = useRef<HTMLInputElement>(null);
  const confirmInput = useRef<HTMLInputElement>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [resendAt,setResendAt] = useState(0);
  const [now,setNow] = useState(Date.now);
  // A recovery session never enters the application's normal session storage.
  const recovery = useRef<{token:string; userId:string; expiresAt:number}|null>(null);
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false; recovery.current=null;};},[]);
  useEffect(()=>{
    if(resendAt<=Date.now())return;
    const timer=window.setInterval(()=>setNow(Date.now()),1000);
    return()=>window.clearInterval(timer);
  },[resendAt]);
  const seconds=Math.max(0,Math.ceil((resendAt-now)/1000));
  const normalizedEmail=()=>email.trim().toLowerCase();
  const run=async(action:()=>Promise<void>)=>{
    if(pending.current)return;
    pending.current=true;setBusy(true);setError("");setNotice("");
    try{await action();}catch{if(mounted.current)setError("Something went wrong. Please try again.");}
    finally{pending.current=false;if(mounted.current)setBusy(false);}
  };
  const sendCode=()=>run(async()=>{
    const address=normalizedEmail();
    const start=Date.now();setNow(start);setResendAt(start+60000);
    try{await api("/auth/v1/recover",post({email:address}));}
    catch{
      // Do not reveal whether an address has an account, even on provider error.
      if(mounted.current)setNotice("If your email is registered, check your inbox. If nothing arrives, check spam or try again in a minute.");
    }
    if(!mounted.current)return;
    setEmail(address);setCode("");setStep("code");
  });
  const verify=()=>run(async()=>{
    try{
      const result=await api("/auth/v1/verify",post({email:normalizedEmail(),token:code,type:"recovery"}));
      if(!result?.access_token||!result?.user?.id||result.user.email?.toLowerCase()!==normalizedEmail())throw new Error("Invalid recovery");
      if(!mounted.current)return;
      recovery.current={token:result.access_token,userId:result.user.id,expiresAt:Date.now()+Math.min(Number(result.expires_in)||3600,600)*1000};
      setCode("");setStep("password");
    }catch{if(mounted.current)setError("That code is incorrect or has expired. Check your latest email or request a fresh code.");}
  });
  const reset=(newPassword:string, confirmation:string)=>run(async()=>{
    if(newPassword.length<8||newPassword!==confirmation){setError("Choose at least 8 characters and make sure both passwords match.");return;}
    const verified=recovery.current;
    if(!verified||Date.now()>=verified.expiresAt){recovery.current=null;setPassword("");setConfirm("");setShowPassword(false);setShowConfirm(false);setStep("code");setError("Your verification expired. Request a fresh code to continue.");return;}
    try{
      const result=await api("/auth/v1/user",{method:"PUT",body:JSON.stringify({password:newPassword}),signal:AbortSignal.timeout(20000)},verified.token);
      if(result?.id!==verified.userId)throw new Error("Unexpected account");
    }catch{
      if(mounted.current)setError("We couldn’t update your password. Try a different password, or return to sign in and restart recovery if your verification expired.");
      return;
    }
    recovery.current=null;
    // Revoke the one-time recovery session without signing out unrelated devices.
    try{await api("/auth/v1/logout?scope=local",{method:"POST",signal:AbortSignal.timeout(5000)},verified.token);}catch{/* Password was already updated. */}
    if(!mounted.current)return;
    setConfirm("");setShowPassword(false);setShowConfirm(false);setStep("done");
    try{
      const signedIn=await api("/auth/v1/token?grant_type=password",post({email:normalizedEmail(),password:newPassword}));
      if(!signedIn?.access_token||!signedIn?.refresh_token||signedIn?.user?.id!==verified.userId)throw new Error("Sign-in failed");
      if(mounted.current){setPassword("");onAuthenticated({...signedIn,expires_at:Math.floor(Date.now()/1000)+(Number(signedIn.expires_in)||3600)});}
    }catch{if(mounted.current){setPassword("");setNotice("Your password has been updated. Sign in with your new password to continue.");}}
  });
  const submit=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(step==="email"){if(seconds===0)void sendCode();else setStep("code");}
    else if(step==="code"&&/^\d{6,10}$/.test(code))void verify();
    else if(step==="password")void reset(passwordInput.current?.value ?? password, confirmInput.current?.value ?? confirm);
  };
  const startOver=()=>{
    recovery.current=null;setCode("");setPassword("");setConfirm("");setShowPassword(false);setShowConfirm(false);setError("");setNotice("");setStep("email");setResendAt(0);
  };
  const heading=step==="email"?"Forgot your password?":step==="code"?"Check your email.":step==="password"?"Make it yours again.":"You’re all set.";
  const description=step==="email"?"Let’s get you back to your memories. Enter the email connected to your Keep account.":step==="code"?"If there’s an account with this email, we’ve sent a one-time passcode. Enter it here to continue.":step==="password"?"Choose a new password. Your orders, creations and saved memories stay right where you left them.":"Your password has been updated.";
  return <main className="min-h-dvh bg-background text-foreground">
    <div className="mx-auto max-w-[540px] px-6 pb-12 pt-9">
      <header className="mb-7 flex items-center justify-between border-b border-border/50 pb-6"><span className="keep-wordmark">Keep</span><span className="text-xs uppercase tracking-[.16em] text-muted-foreground">Account recovery</span></header>
      <section className="keep-customer-auth" aria-labelledby="keep-recovery-heading">
        <div className="keep-auth-card">
          <div className="keep-auth-intro">
            <span className="keep-auth-seal" aria-hidden="true">{step==="code"?<Mail size={22}/>:step==="done"?<CheckCircle2 size={22}/>:<LockKeyhole size={22}/>}</span>
            <h1 id="keep-recovery-heading" className="font-display">{heading}</h1><p>{description}</p>
          </div>
          <div className="keep-auth-body">
            {step!=="done"&&<div className="mb-6" aria-label={"Recovery step "+(["email","code","password"].indexOf(step)+1)+" of 3"}><div className="flex gap-2">{["email","code","password"].map((s,i)=><span key={s} className={"h-1 flex-1 rounded "+(i<=["email","code","password"].indexOf(step)?"bg-[#524132]":"bg-[#ded5c9]")}/>)}</div></div>}
            <form className="keep-auth-form" onSubmit={submit} aria-busy={busy}>
              {step==="email"&&<label className="keep-auth-label" htmlFor="recovery-email">Email address<input id="recovery-email" type="email" name="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required maxLength={254} className="keep-auth-field" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" disabled={busy}/></label>}
              {step==="code"&&<><p className="break-all rounded-xl border border-border bg-muted/40 p-3 text-sm">Sent to <strong>{email}</strong></p><label className="keep-auth-label" htmlFor="recovery-code">Your passcode<input id="recovery-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" required className="keep-auth-field text-center font-mono tracking-[.2em]" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,"").slice(0,10))} placeholder="Enter your code" disabled={busy}/></label><p className="text-xs text-muted-foreground">Paste the full code from your email. Use the most recent code.</p></>}
              {step==="password"&&<>
                <div>
                  <label className="keep-auth-label" htmlFor="recovery-new-password">New password</label>
                  <div className="mt-[7px] flex items-stretch gap-2">
                    <input key={showPassword?"visible":"hidden"} ref={passwordInput} id="recovery-new-password" name="new-password" autoComplete={showPassword?"off":"new-password"} type={showPassword?"text":"password"} autoCapitalize="none" spellCheck={false} required minLength={8} className={"keep-auth-field min-w-0 flex-1 !mt-0"+(showPassword?" [-webkit-text-security:none]":"")} value={password} onChange={e=>setPassword(e.target.value)} onInput={e=>setPassword(e.currentTarget.value)} onBlur={e=>setPassword(e.currentTarget.value)} placeholder="At least 8 characters" disabled={busy}/>
                    <button type="button" className="flex min-h-[52px] shrink-0 items-center justify-center gap-1.5 rounded-[11px] border border-[#D9CDBF] bg-[#FAF7F2] px-3 text-xs font-semibold text-[#70543B] hover:bg-[#EEE5D9]" aria-controls="recovery-new-password" aria-pressed={showPassword} aria-label={showPassword?"Hide new password":"Show new password"} disabled={busy} onClick={()=>{setPassword(passwordInput.current?.value??password);setShowPassword(v=>!v);}}>{showPassword?<EyeOff size={18} aria-hidden="true"/>:<Eye size={18} aria-hidden="true"/>}{showPassword?"Hide":"Show"}</button>
                  </div>
                </div>
                <div>
                  <label className="keep-auth-label" htmlFor="recovery-confirm-password">Confirm new password</label>
                  <div className="mt-[7px] flex items-stretch gap-2">
                    <input key={showConfirm?"visible":"hidden"} ref={confirmInput} id="recovery-confirm-password" name="confirm-password" type={showConfirm?"text":"password"} autoComplete={showConfirm?"off":"new-password"} autoCapitalize="none" spellCheck={false} required minLength={8} className={"keep-auth-field min-w-0 flex-1 !mt-0"+(showConfirm?" [-webkit-text-security:none]":"")} value={confirm} onChange={e=>setConfirm(e.target.value)} onInput={e=>setConfirm(e.currentTarget.value)} onBlur={e=>setConfirm(e.currentTarget.value)} placeholder="Enter your new password again" disabled={busy}/>
                    <button type="button" className="flex min-h-[52px] shrink-0 items-center justify-center gap-1.5 rounded-[11px] border border-[#D9CDBF] bg-[#FAF7F2] px-3 text-xs font-semibold text-[#70543B] hover:bg-[#EEE5D9]" aria-controls="recovery-confirm-password" aria-pressed={showConfirm} aria-label={showConfirm?"Hide confirmation password":"Show confirmation password"} disabled={busy} onClick={()=>{setConfirm(confirmInput.current?.value??confirm);setShowConfirm(v=>!v);}}>{showConfirm?<EyeOff size={18} aria-hidden="true"/>:<Eye size={18} aria-hidden="true"/>}{showConfirm?"Hide":"Show"}</button>
                  </div>
                </div>
                {confirm&&confirm!==password&&<p className="text-sm text-destructive" role="status">Passwords do not match yet.</p>}
              </>}
              {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
              {notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}
              {step!=="done"&&<button type="submit" className="keep-auth-primary" disabled={busy||(step==="code"&&!/^\d{6,10}$/.test(code))}>{busy&&<LoaderCircle className="keep-auth-spinner" size={17} aria-hidden="true"/>}{busy?"One moment…":step==="email"?"Send my passcode":step==="code"?"Verify my passcode":"Reset my password"}</button>}
              {step==="done"&&<button type="button" className="keep-auth-primary" disabled={busy} onClick={()=>onBack(email)}>{busy?"Signing you in…":"Sign in with my new password"}</button>}
            </form>
            {step==="code"&&<div className="mt-6 space-y-3 text-sm text-muted-foreground"><p>Didn’t get it? Check spam, or <button type="button" className="font-semibold underline underline-offset-4 disabled:opacity-50" disabled={busy||seconds>0} onClick={()=>void sendCode()}>{seconds>0?"resend in "+seconds+"s":"send a new code"}</button>.</p><button type="button" disabled={busy} className="underline underline-offset-4" onClick={startOver}>Use a different email</button></div>}
            {step!=="done"&&<div className="keep-auth-switch"><button type="button" disabled={busy} onClick={()=>{recovery.current=null;onBack(email);}}><span className="inline-flex items-center gap-2"><ArrowLeft size={16}/> Back to sign in</span></button></div>}
          </div>
        </div>
      </section>
    </div>
  </main>;
}
