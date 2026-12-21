import { useKeepProductionOrders } from "@/lib/keep-production-orders";
import { qaAccountUrl } from "@/lib/keep-qa-origin";
import { useKeepDesktopWorkspace } from "@/lib/keep-desktop-workspace";
import { loadKeepLibraryThumbnails } from "@/lib/keep-cover-photo";
import { COLLABORATION_SIGN_IN_TOKEN, keepSignInReturn, keepResumePath } from "@/lib/keep-entry-intent";
import { keepCommerceRequest } from "@/lib/keep-commerce-client";
import { KeepAccountCommerce } from "@/components/keep-account-commerce";
import { useKeepGiftActivities } from "@/components/keep-gift-activity";
import { activeKeepSession, readKeepSession, type KeepSession } from "@/lib/keep-cloud";
import { resolveKeepAccountName } from "@/lib/keep-account-name";
import { KeepAppMenu } from "@/components/keep-app-menu";
import { copyTemporaryViewingLink } from "@/lib/keep-publish";
import { KeepLibraryCard, type KeepLibraryItem } from "@/components/keep-library-card";
import { additionalContributorLabel } from "@/lib/keep-library-contributors";
import { KeepDraftActions } from "@/components/keep-library-actions";
import { KeepCreateCTA } from "@/components/keep-create-cta";
import { KeepPhoneTip } from "@/components/keep-phone-tip";
import { KeepLoadingScreen } from "@/components/keep-loading-screen";
import { KeepCardCollection } from "@/components/keep-card-collection";
import { KeepAccountDashboard } from "@/components/keep-account-dashboard";
import { KeepCustomerAuth } from "@/components/keep-customer-auth";
import { KeepPasswordRecovery } from "@/components/keep-password-recovery";
import { KeepCreationKit } from "@/components/keep-creation-kit";
import { KeepPurchaseGuide } from "@/components/keep-purchase-guide";
import { KeepPurchaseWelcome } from "@/components/keep-purchase-welcome";
import { tierCommerce, validCheckoutId, type PaidCheckout } from "@/lib/keep-tier-commerce";
import { deleteOwnedKeep, keepDeleteConfirmation } from "@/lib/keep-delete";
import { clearDraft, loadDraft, projectBlobIds, type KeepProject } from "@/lib/keep-project";
import { deleteBlobs } from "@/lib/keep-media-store";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Gift, ChevronDown } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/app")({
  head: () => ({ meta: [
    { title: "Keep — Your creations" },
    { name: "description", content: "Sign in to privately create, edit, and revisit your Keeps." },
    { name: "robots", content: "noindex, nofollow" },
  ] }),
  component: KeepDashboard,
});
const endpoint = "https://lwkzhpwugtosbidxvdcr.supabase.co";
const publicKey = "sb_publishable_K8_SWJByLhV78h7gY4NySw_4sgjEVTi";
type Session = KeepSession;
type Card = { id: string; card_code: string; recipient_label: string | null; status: string; creator_id: string | null; recipient_id: string | null; keep_id: string | null };
type Keep = KeepLibraryItem;
const sessionKey = "keep-app-session";
function readSession(): Session | null { try { const s = localStorage.getItem(sessionKey); return s ? JSON.parse(s) as Session : null; } catch { return null; } }
function KeepDashboard() {
  const desktop = useKeepDesktopWorkspace();
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [accountLoadedFor, setAccountLoadedFor] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [register, setRegister] = useState(false);
  const [recovering,setRecovering]=useState(false);
  const [recoveryReturning,setRecoveryReturning]=useState(false);
  const [purchaseHandoffId,setPurchaseHandoffId]=useState<string|null>(null);
  const [paidHandoff,setPaidHandoff]=useState<PaidCheckout|null>(null);
  const [handoffError,setHandoffError]=useState("");
  const [handoffRetry,setHandoffRetry]=useState(0);
  const [showGuide,setShowGuide]=useState(false);
  const [confirmationSent,setConfirmationSent]=useState(false);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"home" | "given" | "received" | "account">("home");
  const [expandedKeep, setExpandedKeep] = useState<string | null>(null);
  const [copiedKeep, setCopiedKeep] = useState<string | null>(null);
  const [deletingKeep, setDeletingKeep] = useState<string | null>(null);
  const [deletingDraft, setDeletingDraft] = useState(false);
  const [expandedDraft, setExpandedDraft] = useState(false);
  const [thumbnails, setThumbnails] = useState<Record<string,string>>({});
  const clearMatchingLocalDraft = (publicationId?: string) => {
    // Do not delete a different Keep's local edits.
    const local = loadDraft(publicationId);
    if (local && (publicationId ? local.publicationId === publicationId : !local.publicationId)) {
      clearDraft(publicationId);
      void deleteBlobs(projectBlobIds(local));
    }
  };
  const removeStandaloneDraft = async () => {
    if (!session || deletingDraft || !cloudDraft?.active || keeps.some(k => k.id === cloudDraft.publicationId)) return;
    if (!window.confirm(`Delete your unfinished Keep for ${cloudDraft.recipientName || "someone special"}? This draft cannot be recovered.`)) return;
    setDeletingDraft(true);
    try {
      const response = await api("/rest/v1/keep_drafts?owner_id=eq." + encodeURIComponent(session.user.id) + "&select=project", {}, session.access_token);
      if (!Array.isArray(response)) throw new Error("Your draft could not be verified. Refresh before deleting.");
      if (response[0]?.project?.publicationId === cloudDraft.publicationId) {
        await api("/rest/v1/keep_drafts?owner_id=eq." + encodeURIComponent(session.user.id), { method: "DELETE" }, session.access_token);
      } else {
        const local = loadDraft(cloudDraft.publicationId);
        if (!local || local.draftOwnerId !== session.user.id) throw new Error("Your draft changed. Refresh before deleting.");
      }
      clearMatchingLocalDraft(cloudDraft.publicationId);
      setCloudDraft(null);
      toast.success("Draft deleted");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not delete this draft"); }
    finally { setDeletingDraft(false); }
  };
  const removeKeep = async (keep: Keep) => {
    if (!session || deletingKeep) return;
    const published = keep.status === "ready" && !!keep.published_at;
    const hasCard = cards.some(c => c.keep_id === keep.id);
    if (!window.confirm(keepDeleteConfirmation(keep.recipient_name, published, hasCard))) return;
    setDeletingKeep(keep.id);
    try {
      const result = await deleteOwnedKeep(keep.id, session.access_token);
      // The server deletes only the matching recent draft. Never erase another creation.
      if (cloudDraft?.publicationId === keep.id) setCloudDraft(null);
      clearMatchingLocalDraft(keep.id);
      setKeeps(prev => prev.filter(k => k.id !== keep.id));
      setThumbnails(prev => {const copy={...prev};delete copy[keep.id];return copy;});
      setCards(prev => prev.map(card => card.keep_id === keep.id ? { ...card, keep_id: null } : card));
      if (expandedKeep === keep.id) setExpandedKeep(null);
      if (result.mediaCleanupPending) {
        toast.warning("Keep deleted and viewing link disabled, but some media cleanup needs attention.");
      } else {
        toast.success(published ? "Keep permanently deleted. Viewing link disabled." : "Keep deleted.");
      }
    } catch(e) { toast.error(e instanceof Error ? e.message : "Could not delete this Keep"); }
    finally { setDeletingKeep(null); }
  };
  useEffect(() => { const hash = window.location.hash.slice(1); if (["home","given","received","account"].includes(hash)) setTab(hash as "home" | "given" | "received" | "account"); }, []);
  const navigate = (next: "home" | "given" | "received" | "account") => { setTab(next); window.history.replaceState(null, "", next === "home" ? "/app" : "/app#" + next); };
  const [creationAccess,setCreationAccess]=useState<{requirePayment:boolean;internalTest:boolean}>({requirePayment:false,internalTest:false});
  useEffect(()=>{if(!session)return;let active=true;void keepCommerceRequest<{requirePayment:boolean;internalTest:boolean}>("/rest/v1/rpc/keep_creation_access",session,{method:"POST",body:"{}"}).then(a=>{if(active&&typeof a?.requirePayment==="boolean")setCreationAccess(a);}).catch(()=>{});return()=>{active=false;};},[session?.access_token]);
  const [cards, setCards] = useState<Card[]>([]);
  const [keeps, setKeeps] = useState<Keep[]>([]);
  const productionOrders=useKeepProductionOrders(session?.user.id);
  const gift = useKeepGiftActivities(session ? keeps.filter(k=>k.status==="ready"&&k.published_at).map(k=>k.id) : []);
  const [cloudDraft, setCloudDraft] = useState<Partial<Pick<KeepProject, "recipientName" | "stage" | "publicationId" | "active" | "voiceMode" | "contributors" | "collaborativeCreative">> | null>(null);
  const draftContributorLabel = additionalContributorLabel(cloudDraft?.voiceMode, cloudDraft?.contributors, cloudDraft?.collaborativeCreative);
  const [displayName, setDisplayName] = useState("");
  const api = useCallback(async (path: string, options: RequestInit = {}, token?: string) => {
    const res = await fetch(endpoint + path, { ...options, headers: { apikey: publicKey, "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}), ...options.headers } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.msg || data.error_description || data.message || data.error || "Request failed");
    return data;
  }, []);
  const signOut = useCallback(() => { localStorage.removeItem(sessionKey); setSession(null); setPaidHandoff(null); setHandoffError(""); setShowGuide(false); setAccountLoadedFor(null); setCards([]); setKeeps([]); setThumbnails({}); setCloudDraft(null); setDisplayName(""); setTab("home"); }, []);
  useEffect(() => {
    const params=new URLSearchParams(window.location.search);
    const resume=new URLSearchParams(params.get("resumeSearch")??"");
    const direct=params.get("payment")==="success"?params.get("session_id"):params.get("next")==="keep"&&resume.get("create")==="1"?resume.get("session_id"):null;
    let receipt:string|null=validCheckoutId(direct)?direct:null;
    try{if(receipt)sessionStorage.setItem("keep-purchased-handoff",receipt);else if(window.location.hash!=="#creation-kit"){const stored=sessionStorage.getItem("keep-purchased-handoff");if(validCheckoutId(stored))receipt=stored;}}catch{/* URL stays valid */}
    if(receipt){setPurchaseHandoffId(receipt);setRegister(true);}
    setSession(readSession());setReady(true);
  }, []);
  useEffect(()=>{
    if(!session||!purchaseHandoffId)return;
    let cancelled=false;setPaidHandoff(null);setHandoffError("");
    void tierCommerce<PaidCheckout>(session,{action:"status",sessionId:purchaseHandoffId}).then(result=>{
      if(cancelled)return;
      if(!result.paid){setHandoffError("We’re still verifying this payment. Please try again shortly.");return;}
      setPaidHandoff(result);
      // The creator enters only after selecting the explicit Start button.
      // Keep resume independent of the optional Creation Kit.
    }).catch(e=>{if(!cancelled)setHandoffError(e instanceof Error?e.message:"Couldn’t verify payment. Please retry.");});
    return()=>{cancelled=true;};
  },[session?.access_token,purchaseHandoffId,handoffRetry]);
  const closeGuide=()=>{setShowGuide(false);try{if(session&&purchaseHandoffId)sessionStorage.setItem("keep-guide:"+session.user.id+":"+purchaseHandoffId,"seen")}catch{/* guide can be reopened */}};
  const purchasedKeepPath=paidHandoff?.paid&&purchaseHandoffId?(paidHandoff.keepId?keepResumePath(paidHandoff.keepId):"/?create=1&session_id="+encodeURIComponent(purchaseHandoffId)):undefined;
  useEffect(() => {
    if (!session || accountLoadedFor !== session.access_token) return;
    const params = new URLSearchParams(window.location.search);
    if(purchaseHandoffId)return;
    const returnPath = keepSignInReturn(window.location.search);
    if (returnPath) { window.location.replace(returnPath); return; }
    const destination = new URLSearchParams(window.location.search).get("next");
    // The My Keeps entry opens this same sign-in card, then returns to the collection.
    if (destination === "my-keeps") { window.location.replace("/my-keeps"); return; }
    if (destination === "support") window.location.replace("/" + destination);
    if (destination === "collaboration") {
      const token = sessionStorage.getItem(COLLABORATION_SIGN_IN_TOKEN);
      sessionStorage.removeItem(COLLABORATION_SIGN_IN_TOKEN);
      if (token) window.location.replace("/contribute?invite=" + encodeURIComponent(token));
    }
  }, [session?.access_token, accountLoadedFor, purchaseHandoffId]);
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    const loadingSessionToken = session.access_token;
    const load = async () => {
      try {
        const current = await activeKeepSession();
        if (cancelled) return;
        if (!current) { setSession(readKeepSession()); return; }
        if (current.user.id !== session.user.id) return;
        if (current.access_token !== session.access_token) { setSession(current); return; }
        const [cs, ks, ps, drafts] = await Promise.all([
          api("/rest/v1/keep_cards?select=id,card_code,recipient_label,status,creator_id,recipient_id,keep_id&order=created_at.desc", {}, current.access_token),
          api("/rest/v1/keeps?select=id,recipient_name,status,published_at,created_at,occasion,published_project,cover_photo_id,collaborative:draft_project->collaborativeCreative,recording_location:draft_project->>voiceRecordingLocation,voice_mode:draft_project->>voiceMode,draft_contributors:draft_project->contributors&owner_id=eq." + encodeURIComponent(current.user.id) + "&order=updated_at.desc", {}, current.access_token),
          api("/rest/v1/keep_profiles?select=display_name&user_id=eq." + encodeURIComponent(current.user.id), {}, current.access_token),
          api("/rest/v1/keep_drafts?select=project&owner_id=eq." + encodeURIComponent(current.user.id) + "&limit=1", {}, current.access_token)
        ]);
        if (!cancelled) { setCards(cs); setKeeps(ks); setDisplayName(ps?.[0]?.display_name || ""); const local = loadDraft();
          const cloud = drafts?.[0]?.project;
          setCloudDraft(local?.active && local.draftOwnerId === current.user.id && (!cloud || (local.draftSavedAt ?? 0) > (cloud.draftSavedAt ?? 0)) ? local : cloud || null); }
        if (!cancelled) {
          setThumbnails({});
          void loadKeepLibraryThumbnails(ks as Keep[], (id, url) => {
            setThumbnails(prev => id in prev ? prev : {...prev, [id]:url});
          }, () => cancelled);
        }
      } catch (err) { if (!cancelled) toast.error(err instanceof Error ? err.message : "Couldn't load your account"); }
    };
    void load().finally(() => { if (!cancelled) setAccountLoadedFor(loadingSessionToken); });
    return () => { cancelled = true; };
  }, [session?.access_token, api]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      if (register) {
        const redirect=qaAccountUrl(purchaseHandoffId);
        const result = await api("/auth/v1/signup?redirect_to="+encodeURIComponent(redirect), { method: "POST", body: JSON.stringify({ email, password, data: { display_name: name } }) });
        if (result.access_token) {
          const next = { ...result, expires_at: Math.floor(Date.now() / 1000) + result.expires_in };
          localStorage.setItem(sessionKey, JSON.stringify(next)); setSession(next);
          if (name.trim()) await api("/rest/v1/keep_profiles", { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify({ user_id: next.user.id, display_name: name.trim() }) }, next.access_token);
        } else {setConfirmationSent(true);setRegister(false);setPassword("");toast.success("Check your email to confirm your account, then sign in.");}
      } else {
        const result = await api("/auth/v1/token?grant_type=password", { method: "POST", body: JSON.stringify({ email, password }) });
        const next = { ...result, expires_at: Math.floor(Date.now() / 1000) + result.expires_in };
        localStorage.setItem(sessionKey, JSON.stringify(next)); setSession(next);
      }
    } catch (err) { if(!register&&err instanceof Error&&/email.{0,12}not confirmed|email_not_confirmed/i.test(err.message)){setConfirmationSent(true);setPassword("");}else toast.error(err instanceof Error ? err.message : "Couldn\'t sign in"); }
    finally { setBusy(false); }
  };
  if (!ready) return <KeepLoadingScreen />;
  if (!session&&recovering) return <KeepPasswordRecovery initialEmail={email} api={api} onBack={address=>{setEmail(address);setPassword("");setRegister(false);setRecovering(false);setConfirmationSent(false);setRecoveryReturning(true);}} onAuthenticated={next=>{localStorage.setItem(sessionKey,JSON.stringify(next));setSession(next);setPassword("");setRegister(false);setRecovering(false);setConfirmationSent(false);setRecoveryReturning(false);toast.success("Password updated. Welcome back!");}}/>;
  if (!session&&(purchaseHandoffId||register||confirmationSent)) return <KeepPurchaseWelcome key={purchaseHandoffId||"account"} receipt={purchaseHandoffId} api={api} initialEmail={email} initialPending={confirmationSent} initialReturning={recoveryReturning} onForgotPassword={address=>{setEmail(address);setPassword("");setRecovering(true);}} onAuthenticated={next=>{localStorage.setItem(sessionKey,JSON.stringify(next));setSession(next);setConfirmationSent(false);setRegister(false);}}/>;
  if (purchaseHandoffId&&session&&paidHandoff?.paid&&purchasedKeepPath) return <main className="min-h-dvh bg-background text-foreground">
    <div className="mx-auto max-w-[540px] space-y-5 px-7 py-12 sm:px-8">
      <a href="/app#creation-kit" className="keep-wordmark">Keep</a>
      <h1 className="keep-editorial-title mt-8">{paidHandoff.keepId?"Your Keep is waiting for you.":"Your Keep is ready to create."}</h1>
      <p className="text-sm leading-6 text-muted-foreground">Your payment is confirmed. Start when you’re ready.</p>
      <a href={paidHandoff.keepId?purchasedKeepPath:purchasedKeepPath+"&start=1"} className="keep-premium-action inline-flex min-h-12 items-center justify-center px-5">{paidHandoff.keepId?"Resume My Keep":"Start My Keep"}</a>
      <KeepCreationKit key={session.user.id} session={session} sessionId={purchaseHandoffId}/>
    </div>
  </main>;
  if (purchaseHandoffId&&session) return <main className="min-h-dvh bg-background text-foreground"><div className="mx-auto max-w-[540px] px-7 py-12"><span className="keep-wordmark">Keep</span><h1 className="keep-editorial-title mt-12">Let’s begin.</h1><p className="mt-5 text-muted-foreground" role="status">{handoffError||"Connecting your verified purchase to your Keep…"}</p>{handoffError&&<div className="mt-6 flex flex-wrap gap-5"><button className="underline" onClick={()=>setHandoffRetry(i=>i+1)}>Try again</button><button className="underline" onClick={signOut}>Use another email</button></div>}</div></main>;
  if (session && accountLoadedFor !== session.access_token) return <KeepLoadingScreen />;
  const hasCreations = keeps.length > 0 || !!cloudDraft?.active;
  return <main className="min-h-dvh bg-background text-foreground"><div className={`mx-auto min-h-dvh px-6 pb-12 pt-9 ${session && tab === "account" ? "max-w-[660px]" : "max-w-[540px]"} ${session && desktop ? "keep-desktop-workspace" : ""}`}>
    <header className={`relative flex items-center justify-between border-b border-border/50 pb-6 ${!session || tab === "account" || tab === "home" ? "mb-7" : "mb-12"}`}><button onClick={() => navigate("home")} aria-label="Home" className="keep-wordmark">Keep</button><KeepAppMenu onHome={() => navigate("home")} onAccount={() => navigate("account")} /></header>
    {!session ? <KeepCustomerAuth
      register={register} purchaseHandoff={!!purchaseHandoffId} confirmationSent={confirmationSent} busy={busy} email={email} password={password} name={name}
      onEmailChange={setEmail} onPasswordChange={setPassword} onNameChange={setName}
      onToggleRegister={() => setRegister(!register)} onForgotPassword={()=>{setPassword("");setRecovering(true);}} onSubmit={e => void submit(e)}
    /> : <>
      {tab === "home" && <>
        <section className="mb-9 pt-5 text-center sm:mb-11 sm:pt-7">
          <h1 className="keep-editorial-title text-[#29241F]">Say what matters.<span className="mt-1 block italic">Keep it forever.</span></h1>
          <p className="mx-auto mt-5 max-w-[40ch] text-[15px] leading-7 text-[#6E6256]">Turn your words and moments into a beautiful, lasting keepsake they can hold onto forever.</p>
        </section>
        <KeepPhoneTip />
        <div className={`grid items-start gap-8 ${desktop ? "lg:grid-cols-[minmax(0,1.45fr)_minmax(320px,1fr)] lg:gap-12" : ""}`}>
          <div className="min-w-0 space-y-8">
            <section aria-labelledby="your-creations-heading" className="relative isolate rounded-[22px] border border-[#8B765F] bg-[radial-gradient(ellipse_at_top_right,rgba(179,149,111,.18),transparent_65%),linear-gradient(135deg,#171613,#24201C_65%,#30281F)] p-4 shadow-[0_12px_32px_rgba(42,32,22,.15)] before:pointer-events-none before:absolute before:inset-[6px] before:rounded-[16px] before:border before:border-white/15 before:content-[''] sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-medium uppercase tracking-[.15em] text-[#C1AC94]">Made with love</p>
                  <h2 id="your-creations-heading" className="mt-1 font-display text-[29px] font-normal leading-tight tracking-[-.03em] text-[#FFFAF3]">Your creations</h2>
                </div>
                {hasCreations && <Link to="/my-keeps" className="flex min-h-11 shrink-0 items-center gap-1.5 text-xs font-medium text-[#E2D2BF] transition-colors hover:text-[#FFFAF3] focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A68B6D]">View all <ArrowRight className="size-4" aria-hidden="true" /></Link>}
              </div>
              {hasCreations ? <div className="grid gap-3">
            {cloudDraft?.active && !keeps.some(k=>k.id===cloudDraft.publicationId) &&
              <article className="overflow-hidden rounded-[18px] border border-[#DFD7CD] bg-[#FFFDF9] shadow-[0_5px_18px_rgba(39,28,18,.035)]">
                <button type="button" onClick={()=>setExpandedDraft(!expandedDraft)} aria-label="Options for unfinished draft" aria-description={draftContributorLabel} aria-expanded={expandedDraft} className="flex w-full items-center gap-4 p-4 text-left">
                  <span className="flex h-24 w-[76px] shrink-0 items-center justify-center rounded-lg border border-border/70 bg-[#E8E0D5]"><Gift className="size-6 text-[#7D6A56]"/></span>
                  <span className="min-w-0 flex-1"><span className="block break-words font-display text-[27px] leading-tight text-[#29241F]">For {cloudDraft.recipientName||"someone special"}</span><span className="mt-2 block text-xs text-[#796957]">Unfinished draft</span>{draftContributorLabel && <span className="mt-1.5 block break-words text-[10px] leading-4 text-[#796957] [overflow-wrap:anywhere]">{draftContributorLabel}</span>}</span>
                  <ChevronDown className={`size-5 shrink-0 text-[#685747] transition-transform ${expandedDraft?"rotate-180":""}`}/>
                </button>
                {expandedDraft && <div className="border-t border-border/75 px-5 py-5">
                  <KeepDraftActions editHref={cloudDraft.publicationId ? keepResumePath(cloudDraft.publicationId) : "/?resume=1"}
                    deleting={deletingDraft} onDelete={()=>void removeStandaloneDraft()} discloseDelete={false} />
                </div>}
              </article>}
            {keeps.map(keep=><div key={keep.id}><KeepLibraryCard keep={{...keep,productionStatus:productionOrders[keep.id]}} thumbnail={thumbnails[keep.id]} activity={gift.activities[keep.id]} activityFailed={gift.failed}
              expanded={expandedKeep===keep.id} copied={copiedKeep===keep.id} deleting={deletingKeep===keep.id}
              onToggle={()=>setExpandedKeep(expandedKeep===keep.id?null:keep.id)}
              onCopy={()=>void (async()=>{try{const result=await copyTemporaryViewingLink(keep.id);if(!result.copied){window.prompt("Copy this private link — it expires in 10 minutes.",result.url);return;}setCopiedKeep(keep.id);toast.success("10-minute viewing link copied");}catch{toast.error("Could not create a viewing link. Please try again.");}})()}
              onDelete={()=>void removeKeep(keep)}
              onCoverChange={choice=>{
                setKeeps(items=>items.map(item=>item.id===keep.id?{...item,cover_photo_id:choice.id}:item));
                setThumbnails(items=>({...items,[keep.id]:choice.url}));
                toast.success("Cover photo updated.");
              }}/>
            </div>)}
              </div> : <p className="rounded-[15px] border border-white/15 bg-white/[.06] px-5 py-6 text-[13px] leading-6 text-[#E0D2C1]">Your creations will live here as you bring your stories to life.</p>}
            </section>
          </div>
          <div className="min-w-0 space-y-7">
            <KeepAccountCommerce key={session.user.id} accountId={session.user.id} readyKeepIds={keeps.filter(k=>k.status==="ready"&&k.published_at&&productionOrders[k.id]==="awaiting").map(k=>k.id)} />
            <KeepCreationKit key={"kit:"+session.user.id} session={session}/>
            {purchaseHandoffId&&!paidHandoff?.paid?<div className="mt-8 rounded-2xl border border-border bg-muted/40 p-5 text-left" role="status"><strong>Connecting your purchase</strong><p className="mt-2 text-sm leading-6 text-muted-foreground">{handoffError||"We’re looking up your verified payment. Your Keep will be ready in a moment."}</p>{handoffError&&<div className="mt-3 flex flex-wrap gap-4 text-sm"><button className="underline" type="button" onClick={()=>setHandoffRetry(i=>i+1)}>Retry</button><button className="underline" type="button" onClick={signOut}>Use another email</button></div>}</div>:<>{purchasedKeepPath&&<KeepCreateCTA {...creationAccess} purchasedKeepPath={purchasedKeepPath} resumePurchase={!!paidHandoff?.keepId}/>} {purchasedKeepPath&&!paidHandoff?.keepId&&<div className="mx-auto mt-3 flex items-center justify-center gap-2 text-sm text-muted-foreground"><span aria-hidden="true">↑</span><button type="button" className="underline underline-offset-4" onClick={()=>setShowGuide(true)}>Start here · show me how</button></div>}</>}
          </div>
        </div>
        <div className="mt-8 space-y-4">
          {creationAccess.internalTest && <a href="/?create=1" className="block text-center text-sm font-medium text-[#705A44] underline underline-offset-4">Create an internal test Keep</a>}
          <KeepCreateCTA newPurchase />
        </div>
      </>}
      {(tab === "given" || tab === "received") && <KeepCardCollection
        kind={tab}
        cards={cards.filter(card => tab === "given" ? card.creator_id === session.user.id : card.recipient_id === session.user.id)}
        keeps={keeps}
        onBack={() => navigate("home")}
      />}
      {tab === "account" && <KeepAccountDashboard key={session.user.id}
        displayName={resolveKeepAccountName(displayName, session.user.user_metadata)} email={session.user.email ?? ""}
        created={keeps.length + (cloudDraft?.active&&!keeps.some(k=>k.id===cloudDraft.publicationId)?1:0)}
        published={keeps.filter(k=>k.status==="ready"&&!!k.published_at).length}
        drafts={keeps.filter(k=>k.status!=="ready"||!k.published_at).length + (cloudDraft?.active&&!keeps.some(k=>k.id===cloudDraft.publicationId)?1:0)}
        given={cards.filter(c=>c.creator_id===session.user.id).length}
        received={cards.filter(c=>c.recipient_id===session.user.id).length}
        onSaveName={async value=>{await api("/rest/v1/keep_profiles?on_conflict=user_id",{method:"POST",headers:{Prefer:"resolution=merge-duplicates"},body:JSON.stringify({user_id:session.user.id,display_name:value})},session.access_token);setDisplayName(value);}}
        onChangePassword={async password=>{await api("/auth/v1/user",{method:"PUT",body:JSON.stringify({password})},session.access_token);}}
        onExport={()=>{
          const payload={exportedAt:new Date().toISOString(),account:{email:session.user.email,displayName},
            keeps:keeps.map(k=>({id:k.id,recipient:k.recipient_name,occasion:k.occasion,status:k.status,createdAt:k.created_at,publishedAt:k.published_at,openingMessage:k.published_project?.openingMessage,transcript:k.published_project?.messageParagraphs})),
            activeDraft:cloudDraft?{recipient:(cloudDraft as {recipientName?:string}).recipientName,stage:(cloudDraft as {stage?:string}).stage,messageParagraphs:(cloudDraft as {messageParagraphs?:string[]}).messageParagraphs}:null,
            note:"This export contains metadata and written words, not your photos, videos, audio, or full account archive."};
          const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}));
          const anchor=document.createElement("a");anchor.href=url;anchor.download="my-keep-details.json";document.body.appendChild(anchor);anchor.click();anchor.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
          toast.success("Keep details downloaded");
        }}
        onSignOut={signOut}>
        <KeepAccountCommerce key={session.user.id} accountId={session.user.id} readyKeepIds={keeps.filter(k=>k.status==="ready"&&k.published_at&&productionOrders[k.id]==="awaiting").map(k=>k.id)} />
      </KeepAccountDashboard>}
    </>}
    {session&&showGuide&&purchasedKeepPath&&!paidHandoff?.keepId&&<KeepPurchaseGuide onClose={closeGuide} createPath={purchasedKeepPath}/>}
  </div>
  </main>;
}
