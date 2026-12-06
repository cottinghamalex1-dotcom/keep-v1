import { useState, type FormEvent } from "react";
import { Eye, EyeOff, Gift, LoaderCircle, LockKeyhole } from "lucide-react";
import "./keep-customer-auth.css";

type Props = {
  register: boolean;
  purchaseHandoff?: boolean;
  confirmationSent?: boolean;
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
  register, purchaseHandoff=false, confirmationSent=false, busy, email, password, name, onEmailChange, onPasswordChange,
  onNameChange, onToggleRegister, onForgotPassword, onSubmit,
}: Props) {
  const [showPassword, setShowPassword] = useState(false);
  const toggleRegister = () => {
    setShowPassword(false);
    onToggleRegister();
  };

  return (
    <section className="keep-customer-auth" aria-labelledby="keep-auth-heading">
      <div className="keep-auth-card">
        <div className="keep-auth-intro">
          <span className="keep-auth-seal" aria-hidden="true">
            {purchaseHandoff?<Gift size={21} strokeWidth={1.5}/>:<LockKeyhole size={21} strokeWidth={1.5} />}
          </span>
          <h1 id="keep-auth-heading" className="font-display">
            {purchaseHandoff ? (register?"Let’s create your Keep":"Sign in to your purchased Keep") : register ? "Create your account" : "Welcome back"}
          </h1>
          <p>
            {purchaseHandoff ? "Your purchase is waiting for you. Use the same email you entered at checkout to securely create and save your Keep." : register ? "Create an account to save your progress and revisit your Keeps whenever you like." : "Return to your Keeps and pick up right where you left off."}
          </p>
        </div>
        <div className="keep-auth-body">
          {purchaseHandoff&&<p className="mb-4 rounded-xl border border-border bg-muted/40 p-3 text-sm leading-6 text-muted-foreground"><strong className="text-foreground">One last step.</strong> Your account keeps your words, photos and recordings safe while you create.</p>}
          {confirmationSent&&<p role="status" className="mb-4 rounded-xl border border-border bg-muted/40 p-3 text-sm leading-6">Check your email for a confirmation link. Once confirmed, return here and sign in using your checkout email. Your purchase will be waiting.</p>}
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
              {busy ? "Please wait…" : register ? "Create my account" : "Sign in"}
            </button>
          </form>
          <div className="keep-auth-switch">
            <p>{register ? "Already have an account?" : "Need an account?"}</p>
            <button type="button" disabled={busy} onClick={toggleRegister}>
              {register ? "Sign in" : "Create an account"}
            </button>
          </div>
        </div>
      </div>

      {!purchaseHandoff&&<aside className="keep-auth-discover" aria-labelledby="keep-auth-discover-heading">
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
