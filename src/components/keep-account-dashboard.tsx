import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, BookOpen, CheckCircle2, ChevronDown, Download, Gift, Heart, LockKeyhole, LogOut, Mail, ShieldCheck, UserRound } from "lucide-react";
import { Link } from "@tanstack/react-router";
import "./keep-account.css";

type Props = {
  displayName: string; email: string;
  created: number; published: number; drafts: number; given: number; received: number;
  onSaveName: (name: string) => Promise<void>;
  onChangePassword: (password: string) => Promise<void>;
  onExport: () => void;
  onSignOut: () => void;
  children?: ReactNode;
};

type Feedback = { kind: "error" | "success"; text: string };
function AccountFeedback({ feedback }: { feedback: Feedback | null }) {
  if (!feedback) return null;
  return <p role={feedback.kind === "error" ? "alert" : "status"} className={`keep-account-feedback keep-account-feedback--${feedback.kind}`}>
    {feedback.kind === "success" && <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />}{feedback.text}
  </p>;
}
const questions = [
  ["Can I update a Keep after sharing it?", "Yes. Open your creation, make your edits and finish again. The same permanent link stays connected."],
  ["Can I remove a Keep?", "Yes. Open its arrow menu under Your Creations or My Keeps and choose Delete this Keep. Deleting is permanent and disables shared links."],
  ["How do NFC cards work?", "Program your Keep's permanent viewing link onto the NFC card. Tapping the card opens the recipient's experience in their browser."],
];

export function KeepAccountDashboard({ displayName, email, created, published, drafts, given, received, onSaveName, onChangePassword, onExport, onSignOut, children }: Props) {
  const [name, setName] = useState(displayName);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [editingPassword, setEditingPassword] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [nameFeedback, setNameFeedback] = useState<Feedback | null>(null);
  const [passwordFeedback, setPasswordFeedback] = useState<Feedback | null>(null);
  useEffect(() => { setName(displayName); }, [displayName]);
  const initials = displayName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => Array.from(part)[0]).join("").toUpperCase();
  const saveName = async (event: FormEvent) => {
    event.preventDefault();
    const value = name.trim();
    if (!value || value === displayName || savingName) return;
    setSavingName(true); setNameFeedback(null);
    try { await onSaveName(value); setName(value); setNameFeedback({ kind: "success", text: "Display name updated." }); }
    catch (e) { setNameFeedback({ kind: "error", text: e instanceof Error ? e.message : "Your name couldn't be saved." }); }
    finally { setSavingName(false); }
  };
  const savePassword = async (event: FormEvent) => {
    event.preventDefault(); setPasswordFeedback(null);
    if (savingPassword) return;
    if (password.length < 8) { setPasswordFeedback({ kind: "error", text: "Use at least 8 characters." }); return; }
    if (password !== confirm) { setPasswordFeedback({ kind: "error", text: "The new passwords do not match." }); return; }
    setSavingPassword(true);
    try { await onChangePassword(password); setPasswordFeedback({ kind: "success", text: "Password updated." }); setPassword(""); setConfirm(""); setEditingPassword(false); }
    catch (e) { setPasswordFeedback({ kind: "error", text: e instanceof Error ? e.message : "Couldn't update your password." }); }
    finally { setSavingPassword(false); }
  };

  return <div className="keep-account">
    <div className="keep-account-heading">
      <p className="keep-account-eyebrow">Your personal space</p>
      <h1 className="keep-editorial-title">Your account</h1>
      <p>Manage your Keeps, orders and personal details.</p>
    </div>
    <section className="keep-account-hero" aria-labelledby="keep-account-profile">
      <div className="keep-account-profile">
        <div className="keep-account-avatar" aria-hidden="true">{initials || <UserRound className="size-6" />}</div>
        <div className="min-w-0 flex-1">
          <p className="keep-account-eyebrow">Your profile</p>
          <h2 id="keep-account-profile" className="font-display">{displayName || "Your Keep account"}</h2>
          {email && <p className="keep-account-profile-email">{email}</p>}
        </div>
      </div>
      <div className="keep-account-overview">
        <p className="keep-account-eyebrow">Your Keeps at a glance</p>
        <dl className="keep-account-stats">
          {[["Creations", created], ["Shared", published], ["Drafts", drafts]].map(([label, count]) => <div key={label} className="keep-account-stat">
            <dt>{label}</dt><dd className="font-display">{count}</dd>
          </div>)}
        </dl>
        <Link to="/my-keeps" className="keep-account-hero-action">Manage all my Keeps <ArrowRight className="size-4 shrink-0" aria-hidden="true" /></Link>
      </div>
    </section>
    {children}
    <section className="keep-account-panel" aria-labelledby="keep-account-settings">
      <div className="keep-account-panel-header">
        <span className="keep-account-icon"><UserRound className="size-5" aria-hidden="true" /></span>
        <div><p className="keep-account-eyebrow">Personal information</p><h2 id="keep-account-settings" className="keep-account-title">Your details</h2></div>
      </div>
      <form onSubmit={e => void saveName(e)} className="keep-account-form">
        <label className="keep-account-label">Display name
          <input type="text" autoComplete="name" value={name} maxLength={80} onChange={e => { setName(e.target.value); setNameFeedback(null); }} className="keep-account-field" placeholder="Your name" />
        </label>
        <button type="submit" disabled={savingName || !name.trim() || name.trim() === displayName} className="keep-account-primary">
          {savingName ? "Saving…" : "Save name"} <ArrowRight className="size-4" aria-hidden="true" />
        </button>
        <AccountFeedback feedback={nameFeedback} />
      </form>
      <div className="keep-account-divided keep-account-email">
        <span className="keep-account-icon keep-account-icon--small"><Mail className="size-4" aria-hidden="true" /></span>
        <div className="min-w-0"><p className="keep-account-label">Login email</p><p className="keep-account-email-value">{email}</p><p className="keep-account-copy">Used to sign in and manage your Keeps.</p></div>
      </div>
    </section>
    <section className="keep-account-panel" aria-labelledby="keep-account-security">
      <div className="keep-account-panel-header">
        <span className="keep-account-icon"><ShieldCheck className="size-5" aria-hidden="true" /></span>
        <div><p className="keep-account-eyebrow">Privacy &amp; access</p><h2 id="keep-account-security" className="keep-account-title">Security</h2></div>
      </div>
      <p className="keep-account-copy">Only you can manage your saved Keeps. Anyone with a recipient's permanent viewing link can open that gift.</p>
      <button type="button" aria-expanded={editingPassword} aria-controls="keep-account-password-form" disabled={savingPassword} onClick={() => {
        setEditingPassword(value => !value); setPasswordFeedback(null); setPassword(""); setConfirm("");
      }} className="keep-account-action-row">
        <span><LockKeyhole className="size-4" aria-hidden="true" />Change password</span><ChevronDown className={`size-4 transition-transform ${editingPassword ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {editingPassword && <form id="keep-account-password-form" onSubmit={e => void savePassword(e)} className="keep-account-form">
        <label className="keep-account-label">New password
          <input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 8 characters" className="keep-account-field" />
        </label>
        <label className="keep-account-label">Confirm new password
          <input type="password" autoComplete="new-password" minLength={8} required value={confirm} onChange={e => setConfirm(e.target.value)} placeholder="Enter your new password again" className="keep-account-field" />
        </label>
        <button type="submit" disabled={savingPassword} className="keep-account-primary">{savingPassword ? "Updating…" : "Update password"} <ArrowRight className="size-4" aria-hidden="true" /></button>
      </form>}
      <AccountFeedback feedback={passwordFeedback} />
    </section>
    <section className="keep-account-panel" aria-labelledby="keep-account-data">
      <div className="keep-account-panel-header">
        <span className="keep-account-icon"><Gift className="size-5" aria-hidden="true" /></span>
        <div><p className="keep-account-eyebrow">Memories to hold onto</p><h2 id="keep-account-data" className="keep-account-title">Your Keeps &amp; data</h2></div>
      </div>
      <dl className="keep-account-card-counts">
        <div><Gift className="size-4 shrink-0" aria-hidden="true" /><dt>Physical cards given</dt><dd className="font-display">{given}</dd></div>
        <div><Heart className="size-4 shrink-0" aria-hidden="true" /><dt>Physical cards received</dt><dd className="font-display">{received}</dd></div>
      </dl>
      <p className="keep-account-copy">Your Keeps are saved in your account. Share their permanent viewing links with the people you choose. Deleting a published Keep disables its viewing link and any NFC card programmed with it.</p>
      <button type="button" onClick={onExport} className="keep-account-action-row"><span><Download className="size-4" aria-hidden="true" />Download my Keep details</span><ArrowRight className="size-4 shrink-0" aria-hidden="true" /></button>
      <p className="keep-account-note">Downloads a JSON copy of your metadata and written transcripts, including your current saved draft. Photos, videos and recorded audio are not included.</p>
    </section>
    <section className="keep-account-panel" aria-labelledby="keep-account-support">
      <div className="keep-account-panel-header">
        <span className="keep-account-icon"><BookOpen className="size-5" aria-hidden="true" /></span>
        <div><p className="keep-account-eyebrow">We're here for you</p><h2 id="keep-account-support" className="keep-account-title">Questions &amp; support</h2></div>
      </div>
      <div className="keep-account-faq">
        {questions.map(([question, answer]) => <details key={question}>
          <summary>{question}<ChevronDown className="size-4 shrink-0" aria-hidden="true" /></summary><p>{answer}</p>
        </details>)}
      </div>
      <a href="/support" className="keep-account-primary"><span>Contact Keep support</span><ArrowRight className="size-4" aria-hidden="true" /></a>
      <a href="mailto:support@keep.com?subject=Keep%20Support" className="keep-account-text-action"><Mail className="size-4" aria-hidden="true" /> Email support</a>
    </section>
    <div className="keep-account-footer">
      <button type="button" onClick={onSignOut} className="keep-account-sign-out"><LogOut className="size-4" aria-hidden="true" /> Sign out</button>
      <p className="font-display">Some things are worth keeping.</p>
    </div>
  </div>;
}
