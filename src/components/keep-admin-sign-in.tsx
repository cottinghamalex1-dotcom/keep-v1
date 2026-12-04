import { useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, LoaderCircle, LockKeyhole, ShieldCheck } from "lucide-react";
import "./keep-customer-auth.css";

type Props = {
  gate: "checking" | "login" | "denied";
  email: string;
  password: string;
  busy: boolean;
  error: string;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onReturn: () => void;
};

export function KeepAdminSignIn({
  gate, email, password, busy, error, onEmailChange, onPasswordChange, onSubmit, onReturn,
}: Props) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <section className="keep-admin-auth keep-customer-auth" aria-labelledby="keep-admin-sign-in-heading">
      <div className="keep-auth-card">
        <div className="keep-auth-intro keep-admin-auth-intro">
          <span className="keep-auth-seal" aria-hidden="true">
            {gate === "checking" ? <LoaderCircle className="keep-auth-spinner" size={21} strokeWidth={1.5}/> : <LockKeyhole size={21} strokeWidth={1.5}/>}
          </span>
          <p className="keep-admin-auth-eyebrow">Keep · Administration</p>
          <h1 id="keep-admin-sign-in-heading" className="font-display">
            {gate === "checking" ? "Checking secure access…" : gate === "login" ? "Welcome back." : "Admin access unavailable"}
          </h1>
          <p>
            {gate === "checking" ? "Getting your private workspace ready." : gate === "login"
              ? "A dedicated space to manage Keep."
              : "Only approved administrators can access this workspace."}
          </p>
        </div>
        <div className="keep-auth-body keep-admin-auth-body">
          {gate === "checking" ? (
            <p className="keep-admin-auth-status" role="status">Verifying your administrator session.</p>
          ) : <>
            {error && <p role="alert" className="keep-admin-error">{error}</p>}
            {gate === "login" ? (
              <form className="keep-auth-form" aria-busy={busy} onSubmit={event => { setShowPassword(false); onSubmit(event); }}>
                <label className="keep-auth-label" htmlFor="keep-admin-email">
                  Administrator email
                  <input id="keep-admin-email" className="keep-auth-field" type="email" name="email"
                    autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="Email address"
                    value={email} onChange={e => onEmailChange(e.target.value)} required disabled={busy}/>
                </label>
                <div>
                  <label className="keep-auth-label" htmlFor="keep-admin-password">Password</label>
                  <div className="keep-auth-password">
                    <input id="keep-admin-password" className="keep-auth-field" type={showPassword ? "text" : "password"}
                      name="password" autoComplete="current-password" autoCapitalize="none" spellCheck={false}
                      placeholder="Enter your password" value={password}
                      onChange={e => onPasswordChange(e.target.value)} required disabled={busy}/>
                    <button type="button" className="keep-auth-visibility" disabled={busy}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword(value => !value)}>
                      {showPassword ? <EyeOff size={19} strokeWidth={1.65} aria-hidden="true"/> : <Eye size={19} strokeWidth={1.65} aria-hidden="true"/>}
                    </button>
                  </div>
                </div>
                <button className="keep-auth-primary keep-admin-auth-submit" type="submit" disabled={busy}>
                  {busy ? <><LoaderCircle className="keep-auth-spinner" size={17} aria-hidden="true"/> Signing in…</> : <>Sign in to Admin <ArrowRight size={18} strokeWidth={1.7} aria-hidden="true"/></>}
                </button>
              </form>
            ) : (
              <button type="button" className="keep-auth-primary" onClick={onReturn}>Return to admin sign in</button>
            )}
          </>}
        </div>
      </div>
      <div className="keep-admin-auth-trust">
        <ShieldCheck size={17} strokeWidth={1.65} aria-hidden="true"/>
        <p>Private workspace <span>·</span> Authorized administrators only</p>
      </div>
    </section>
  );
}
