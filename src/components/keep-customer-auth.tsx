import { useState, type FormEvent } from "react";
import { Eye, EyeOff, Gift, LoaderCircle, LockKeyhole } from "lucide-react";
import "./keep-customer-auth.css";

type Props = {
  register: boolean;
  vault?: boolean;
  busy: boolean;
  email: string;
  password: string;
  name: string;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onNameChange: (value: string) => void;
  onToggleRegister: () => void;
  onForgotPassword?: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

export function KeepCustomerAuth({
  register, vault=false, busy, email, password, name, onEmailChange, onPasswordChange,
  onNameChange, onToggleRegister, onForgotPassword, onSubmit,
}: Props) {
  const [showPassword, setShowPassword] = useState(false);
  const toggleRegister = () => {
    setShowPassword(false);
    onToggleRegister();
  };

  return (
    <section className={`keep-customer-auth${vault?" keep-customer-auth--recipient":""}`} aria-labelledby="keep-auth-heading">
      <div className="keep-auth-card">
        <div className="keep-auth-intro">
          <span className="keep-auth-seal" aria-hidden="true">
            <LockKeyhole size={21} strokeWidth={1.5} />
          </span>
          <h1 id="keep-auth-heading" className="font-display">
            {vault ? register ? <>Create your <em>account.</em></> : <>Welcome to <em>Keep.</em></> : register ? "Create your account" : "Welcome back"}
          </h1>
          <p>
            {vault ? "A free account to save the Keeps you receive and revisit them anytime." : register
              ? "Create an account to save and revisit your Keeps. During prelaunch, checkout and purchase verification are not yet active."
              : "Return to your Keeps and pick up right where you left off."}
          </p>
        </div>
        <div className="keep-auth-body">
          <form onSubmit={onSubmit} className="keep-auth-form" aria-busy={busy}>
            {register && (
              <label className="keep-auth-label" htmlFor="keep-auth-name">
                Your name
                <input id="keep-auth-name" name="name" className="keep-auth-field" value={name}
                  onChange={event => onNameChange(event.target.value)} autoComplete="name"
                  placeholder="First and last name" required />
              </label>
            )}
            <label className="keep-auth-label" htmlFor="keep-auth-email">
              Email address
              <input id="keep-auth-email" name="email" type="email" className="keep-auth-field"
                value={email} onChange={event => onEmailChange(event.target.value)}
                autoComplete="email" autoCapitalize="none" spellCheck={false}
                placeholder="you@example.com" required />
            </label>
            <div>
              <label className="keep-auth-label" htmlFor="keep-auth-password">Password</label>
              <div className="keep-auth-password">
                <input id="keep-auth-password" name="password" type={showPassword ? "text" : "password"}
                  className="keep-auth-field" minLength={6} value={password}
                  onChange={event => onPasswordChange(event.target.value)}
                  autoComplete={register ? "new-password" : "current-password"}
                  autoCapitalize="none" spellCheck={false}
                  placeholder={register ? "At least 6 characters" : "Enter your password"} required />
                <button type="button" className="keep-auth-visibility"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword(value => !value)}>
                  {showPassword ? <EyeOff size={19} strokeWidth={1.65} aria-hidden="true" /> : <Eye size={19} strokeWidth={1.65} aria-hidden="true" />}
                </button>
              </div>
            </div>
            {!register && onForgotPassword && <button type="button" disabled={busy} className="self-end text-sm font-semibold text-[#705A44] underline underline-offset-4" onClick={onForgotPassword}>Forgot your password?</button>}
            <button type="submit" disabled={busy} className="keep-auth-primary">
              {busy && <LoaderCircle className="keep-auth-spinner" size={17} aria-hidden="true" />}
              {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
            </button>
          </form>
          <div className="keep-auth-switch">
            <p>{register ? "Already have an account?" : "Need an account?"}</p>
            <button type="button" disabled={busy} onClick={toggleRegister}>
              {register ? "Sign in" : "Create an account"}
            </button>
          </div>
          {vault&&<aside className="keep-auth-recipient-note" aria-label="Account verification guidance">
            <LockKeyhole size={16} strokeWidth={1.6} aria-hidden="true"/>
            <div><p><strong>Creating an account?</strong> Confirm your email, then return to sign in.</p>
            <p>If you can’t save your gift, simply tap your physical Keep Card again. No need to create another account.</p></div>
          </aside>}
        </div>
      </div>

      {!vault&&<aside className="keep-auth-discover" aria-labelledby="keep-auth-discover-heading">
        <div className="keep-auth-discover-heading">
          <span className="keep-auth-gift" aria-hidden="true"><Gift size={20} strokeWidth={1.5} /></span>
          <h2 id="keep-auth-discover-heading" className="font-display">New to Keep?</h2>
        </div>
        <p>Choose your Keep card to get started. After checkout, you can create an account and make your Keep.</p>
        <a href="https://mykeepcard.com/shop" className="keep-auth-secondary">
          Explore Keep packages
        </a>
      </aside>}
    </section>
  );
}
