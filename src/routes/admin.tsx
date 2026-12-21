import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, ClipboardList, CreditCard, Download, ExternalLink, Gift, Headphones, Inbox, Heart, Image, LockKeyhole, LogOut, Package, PackageCheck, RefreshCw, Search, ShoppingBag, Truck, Users, UserRound, FileText, AlertCircle, Wallet, type LucideIcon } from "lucide-react";
import { activeOrderStatuses, isKeepAdmin, keepCommerceRequest, type AdminDirectorySection, type Fulfillment, type Purchase, type SupportTicket } from "@/lib/keep-commerce-client";
import { activeKeepAdminSession, authenticateKeepAdmin, saveKeepAdminSession, signOutKeepAdmin } from "@/lib/keep-admin-auth";
import { orderStage, productionStages, stageLabels, stageActions, addressComplete, parcelComplete, shipmentComplete, pirateShipEligible, shippingCsvHeadings, shippingCsvRow, type PublishedKeep, type OrderStage } from "@/lib/keep-fulfillment-workflow";
import { KeepAdminNfcLink, checkAdminNfcLink, adminNfcUrl } from "@/components/keep-admin-nfc-link";
import type { KeepSession } from "@/lib/keep-cloud";
import { KeepAdminSignIn } from "@/components/keep-admin-sign-in";
import { KeepAdminLifecycle } from "@/components/keep-admin-lifecycle";
import { KeepAdminDirectory } from "@/components/keep-admin-directory";
import { KeepAdminKitMetrics } from "@/components/keep-admin-kit-metrics";
import { KeepAdminInbox, inboxUnread } from "@/components/keep-admin-inbox";
import { KeepAdminSampleLeads } from "@/components/keep-admin-sample-leads";
import { KeepAdminWaitlist } from "@/components/keep-admin-waitlist";
import { KeepAdminSupport } from "@/components/keep-admin-support";
import { KeepAdminFinance } from "@/components/keep-admin-finance";
import { KeepDeliveryAdmin } from "@/components/keep-delivery-admin";
import { KeepAdminEngraving, KeepAdminEngravingTest } from "@/components/keep-admin-engraving";
import "@/components/keep-account.css";
import "@/components/keep-admin.css";

export const Route = createFileRoute("/admin")({ head: () => ({ meta: [{ title: "Keep — Admin Dashboard" }, { name: "robots", content: "noindex, nofollow" }] }), component: KeepAdmin });

const kitMetricsEnabled = import.meta.env.VITE_KEEP_ADMIN_KIT_METRICS === "true";
type AdminSection = "creation-metrics" | "testing" | "finance" | "orders" | "support" | "inbox" | "delivery" | "waitlist" | "sample-leads" | AdminDirectorySection;
const navigation: { title: string; items: { key: AdminSection; title: string; icon: LucideIcon }[] }[] = [
  { title: "Operations", items: [
    { key: "orders", title: "Orders", icon: ShoppingBag },
    { key: "inbox", title: "Inbox", icon: Inbox },
    { key: "support", title: "Support", icon: Headphones },
    { key: "delivery", title: "Delivery", icon: Truck },
  ] },
  { title: "Business", items: [{ key: "finance", title: "Financials", icon: Wallet }, ...(kitMetricsEnabled ? [{ key: "creation-metrics" as const, title: "Creation metrics", icon: ClipboardList }] : []), { key: "waitlist", title: "Waitlist", icon: ClipboardList }, { key: "sample-leads", title: "Sample Leads", icon: Users }] },
  { title: "People & Keeps", items: [
    { key: "customers", title: "Customers", icon: UserRound },
    { key: "keeps", title: "Keeps", icon: Heart },
    { key: "drafts", title: "Drafts", icon: FileText },
    { key: "contributors", title: "Contributors", icon: Users },
  ] },
  { title: "Production & activity", items: [
    { key: "cards", title: "NFC cards", icon: CreditCard },
    { key: "testing", title: "Testing & equipment", icon: PackageCheck },
    { key: "media", title: "Media", icon: Image },
    { key: "activity", title: "Gift activity", icon: Gift },
  ] },
];
const sections = navigation.flatMap(group => [...group.items]);
const encodeCsv = (value: unknown) => {
  const raw = String(value ?? "");
  // Protect spreadsheet users from formula injection in customer-provided fields.
  const safe = /^[\s]*[=+\-@]|^[\t\r\n]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replace(/"/g, '""') + '"';
};
const label = "keep-admin-field-label";
const control = "keep-admin-field";

type PatchOrder = (id: string, changes: Partial<Fulfillment>) => Promise<void>;
const addressFields = [
  ["shipping_name","Ship to"],["shipping_address1","Address line 1"],["shipping_address2","Address line 2"],
  ["shipping_city","City"],["shipping_region","State / region"],["shipping_postal_code","ZIP / postal code"],["shipping_country","Country"],
] as const;
const parcelFields = [
  ["parcel_weight_oz","Weight (oz)"],["parcel_length_in","Length (in)"],["parcel_width_in","Width (in)"],["parcel_height_in","Height (in)"],
] as const;
const trackingFields = [["shipping_carrier","Carrier"],["tracking_number","Tracking number"]] as const;

function OrderCard({ row, purchase, keep, onPatch, saving, verifiedSession, expanded, onToggle, onExport, onReturn, lifecycleRefresh }: {
  row: Fulfillment; purchase?: Purchase | undefined; keep?: PublishedKeep | undefined;
  onPatch: PatchOrder; saving: boolean;
  verifiedSession: () => Promise<KeepSession>; expanded: boolean; onToggle: () => void; onExport: () => void; onReturn?: () => Promise<void>; lifecycleRefresh: number;
}) {
  const stage = orderStage(row,purchase,keep);
  const editable = stage!=="inactive" && stage!=="shipped";
  const locked = saving || !editable;
  const [fields,setFields] = useState(() => Object.fromEntries([...addressFields,...parcelFields,...trackingFields,["admin_notes","Notes"]].map(([key])=>[key,String(row[key as keyof Fulfillment]??"")])) as Record<string,string>);
  const [handoff,setHandoff] = useState(false);
  const [restart,setRestart] = useState(false);
  const [playbackConfirmed,setPlaybackConfirmed] = useState(false);
  const [readBackUrl,setReadBackUrl] = useState("");
  const [fieldError,setFieldError] = useState("");
  const [returnConfirmed,setReturnConfirmed]=useState(false);
  const dirty = Object.entries(fields).some(([k,v])=>v!==String(row[k as keyof Fulfillment]??""));
  const action = stage in stageActions ? stageActions[stage as keyof typeof stageActions] : undefined;
  const nextIndex = productionStages.indexOf(stage as typeof productionStages[number]);
  const finishedUrl = keep ? adminNfcUrl(keep.recipient_token) : "";
  const nfcCheck = finishedUrl ? checkAdminNfcLink(finishedUrl) : null;
  const readBackMatches = Boolean(nfcCheck?.ok && readBackUrl.trim() === finishedUrl);
  const nfcBlocked = (stage === "program" || stage === "test") && (!nfcCheck?.ok || (stage === "test" && (!playbackConfirmed || !readBackMatches)));
  const set = (key:string,value:string)=>setFields(old=>({...old,[key]:value}));
  const patch = (changes:Partial<Fulfillment>)=>onPatch(row.purchase_id,changes);
  const save = async () => {
    setFieldError("");
    const changes:Record<string,unknown>={};
    for (const [key,value] of Object.entries(fields)) {
      if (value===String(row[key as keyof Fulfillment]??"")) continue;
      if (parcelFields.some(([k])=>k===key)) {
        const n=Number(value);
        if (value.trim() && (!Number.isFinite(n)||n<=0)) {setFieldError("Parcel measurements must be positive numbers.");return;}
        changes[key]=value.trim()?n:null;
      } else changes[key]=value.trim();
    }
    if (Object.keys(changes).length) await patch(changes as Partial<Fulfillment>);
  };
  const changedAfterEngraving = stage==="artwork" && row.engraved && row.artwork_revision!==keep?.published_at;
  return <article className="keep-admin-panel keep-admin-order">
    <button type="button" className="keep-admin-order-toggle" aria-expanded={expanded} onClick={onToggle}>
      <div className="min-w-0">
        <p className={label}>{row.package_tier} · {row.card_count} {row.card_count===1?"card":"cards"}</p>
        <h3 className="mt-1 font-display text-xl">Order {row.order_reference}</h3>
        <p className="mt-1 text-xs text-[#796B5D] break-all">{row.shipping_name || row.recipient_name || purchase?.purchaser_email || "Recipient pending"}</p>
      </div>
      <span className={"keep-admin-stage-badge "+(stage==="shipped"?"keep-admin-stage-done":stage==="hold"?"keep-admin-stage-hold":"")}>{stage==="waiting"&&!keep?"Awaiting creation":stage==="waiting"?"Awaiting final approval":stageLabels[stage]}</span>
      {expanded?<ChevronDown size={18}/>:<ChevronRight size={18}/>}
    </button>
    {expanded && <div className="keep-admin-order-body">
      <p className="text-xs text-[#796B5D]">Purchase: {purchase?.status??"Unknown"} · {purchase?.purchaser_email??row.shipping_email??"Email pending"}</p>
      <KeepAdminLifecycle kind="order" id={row.purchase_id} verifiedSession={verifiedSession} refresh={lifecycleRefresh}/>
      {stage!=="program"&&stage!=="test"&&keep?.published_at&&<details className="keep-admin-order-details"><summary>Permanent NFC Link</summary><KeepAdminNfcLink token={keep.recipient_token}/></details>}
      {stage==="inactive" ? <p className="keep-admin-workflow-note">This purchase is not active. Fulfillment is locked.</p> : stage==="waiting" ? <p className="keep-admin-workflow-note">Waiting for verified payment, a published Keep and the creator’s approval. You can review saved shipping details, but cannot start production.</p> : <>
        <ol className="keep-admin-progress" aria-label="Fulfillment progress">
          {productionStages.map((s,i)=><li key={s} className={stage==="shipped"||nextIndex>i?"complete":s===stage?"current":""}>{stage==="shipped"||nextIndex>i?<CheckCircle2 size={16}/>:<span className="keep-admin-step-number">{i+1}</span>}<span>{stageLabels[s]}</span></li>)}
        </ol>
        {stage==="hold" && <div className="keep-admin-workflow-note"><strong>Order on hold</strong><p>Resolve the issue before continuing. If any cards need rework, restart all production checks so no failed card can be shipped.</p>
          <button className="keep-admin-button mt-3" disabled={saving} onClick={()=>void patch({issue_flag:false})}>Resume order</button>
          <button className="keep-admin-button mt-3 ml-2" disabled={saving} onClick={()=>setRestart(!restart)}>Restart checks</button>
          {restart && <div className="mt-3"><p className="text-xs">This clears the artwork, engraving, NFC, packing and parcel checks, but keeps the order on hold.</p><button className="keep-admin-button mt-2" disabled={saving} onClick={()=>void patch({artwork_reviewed_at:null,artwork_revision:null,engraved:false,card_quality_checked:false,nfc_written:false,nfc_tested:false,nfc_playback_confirmed_at:null,packed:false,card_url:null,parcel_weight_oz:null,parcel_length_in:null,parcel_width_in:null,parcel_height_in:null,shipping_carrier:null,tracking_number:null})}>Yes, restart production checks</button></div>}
        </div>}
        {changedAfterEngraving && <p className="keep-admin-workflow-note">The published design changed after engraving. Put the order on hold, then restart checks before re-engraving.</p>}
        {stage==="artwork"&&!row.artwork_reviewed_at&&!row.engraved&&purchase?.status==="approved"&&onReturn&&<details className="keep-admin-order-details"><summary>Return to creator for corrections</summary><p className="text-xs py-2">Only before any production work starts. Retains the original approved SVG for audit.</p><label className="keep-admin-check"><input type="checkbox" checked={returnConfirmed} onChange={e=>setReturnConfirmed(e.target.checked)}/> Confirm return to editing</label><button className="keep-admin-button mt-2" disabled={!returnConfirmed||saving} onClick={()=>void onReturn().catch(e=>setFieldError(e instanceof Error?e.message:"Unable to return order."))}>Return to editing</button></details>}
        {["artwork","engrave"].includes(stage) && <KeepAdminEngraving purchaseId={row.purchase_id} enabled={!locked && !changedAfterEngraving} verifiedSession={verifiedSession} reviewed={stage==="engrave"} onReview={stage==="artwork"&&!dirty?revision=>patch({artwork_revision:revision,artwork_reviewed_at:new Date().toISOString()}):undefined}/>}
        {action && <div className="keep-admin-next-action">
          <p className={label}>Next step</p><h4 className="font-display text-xl">{stageLabels[stage]}</h4><p>{action.instruction}</p>
          {(stage==="program"||stage==="test") && <KeepAdminNfcLink token={keep?.recipient_token}/>}
          {stage==="test" && nfcCheck?.ok && <div className="mt-3">
            <label className={label}>URL read back from the card<input type="text" autoComplete="off" spellCheck={false} className={control+" mt-2 normal-case tracking-normal"} value={readBackUrl} disabled={locked} onChange={event=>{setReadBackUrl(event.target.value);setPlaybackConfirmed(false);}}/></label>
            <p>Use an NFC reader to copy the stored URL. Do not paste the temporary address from the browser after the card opens.</p>
            {readBackUrl && !readBackMatches && <p role="alert">The card URL must match this Keep’s Permanent NFC Link exactly.</p>}
            <label className="keep-admin-check"><input type="checkbox" checked={playbackConfirmed} disabled={locked||!readBackMatches} onChange={event=>setPlaybackConfirmed(event.target.checked)}/> I tapped every card on an NFC-enabled phone and confirmed the correct film opens and plays.</label>
          </div>}
          <div className="flex flex-wrap gap-2 mt-3">
            <button className="keep-admin-button keep-admin-button--primary" disabled={locked||dirty||nfcBlocked} onClick={()=>void patch({[action.field]:true,...(stage==="program"?{card_url:finishedUrl}:stage==="test"?{card_url:readBackUrl.trim(),nfc_playback_confirmed_at:new Date().toISOString()}:{})})}>{saving?"Saving…":action.label}</button>
            <button className="keep-admin-button" disabled={locked||dirty} onClick={()=>void patch({issue_flag:true})}><AlertCircle size={15}/> {stage==="quality"||stage==="test"?"Failed check — hold order":"Hold order"}</button>
          </div>
        </div>}
        {stage==="shipped" && <div className="keep-admin-next-action"><h4 className="font-display text-xl">Shipped</h4><p>{row.shipping_carrier} · {row.tracking_number}</p><p>Confirm actual delivery in the Delivery workspace when it arrives.</p></div>}
      </>}
      <details className="keep-admin-order-details" open={stage==="ship"||undefined}>
        <summary>Shipping address & parcel details {addressComplete(row)?"":"· address incomplete"}</summary>
        <div className="keep-admin-form-grid mt-3">
          {addressFields.map(([key,title])=><label key={key} className={label}>{title}<input className={control+" mt-2 normal-case tracking-normal"} value={fields[key]} disabled={locked} onChange={e=>set(key,e.target.value)}/></label>)}
        </div>
        <h4 className="keep-admin-subheading">Finished parcel</h4><p className="text-xs">Weigh the fully packed box in ounces; measure the outside dimensions in inches.</p>
        <div className="keep-admin-form-grid mt-3">{parcelFields.map(([key,title])=><label className={label} key={key}>{title}<input type="number" min="0.01" step="any" className={control+" mt-2 normal-case tracking-normal"} value={fields[key]} disabled={locked} onChange={e=>set(key,e.target.value)}/></label>)}</div>
        <h4 className="keep-admin-subheading">Tracking</h4>
        <div className="keep-admin-form-grid">{trackingFields.map(([key,title])=><label key={key} className={label}>{title}<input className={control+" mt-2 normal-case tracking-normal"} value={fields[key]} placeholder={key==="shipping_carrier"?"USPS or UPS":""} disabled={locked} onChange={e=>set(key,e.target.value)}/></label>)}</div>
        {editable && <button type="button" disabled={saving||!dirty} className="keep-admin-button keep-admin-button--primary mt-3" onClick={()=>void save()}>Save shipping details</button>}
      </details>
      {stage==="ship" && <div className="keep-admin-next-action">
        <p className={label}>Next step · shipping</p><h4 className="font-display text-xl">Buy and print the label</h4>
        <ol className="list-decimal pl-5 text-sm space-y-1"><li>Save the complete shipping address and actual parcel measurements above.</li><li>Export this address to Pirate Ship and enter the saved weight/dimensions when buying postage.</li><li>Print the 4 × 6 inch label. Save the carrier and tracking number above.</li><li>Hand the parcel to the carrier, then confirm shipment below.</li></ol>
        <div className="flex flex-wrap gap-2 mt-3"><button className="keep-admin-button" disabled={saving||dirty||!pirateShipEligible(row,stage)} onClick={onExport}><Download size={16}/> Export address CSV</button><a className="keep-admin-button" href="https://ship.pirateship.com/" target="_blank" rel="noreferrer">Open Pirate Ship <ExternalLink size={14}/></a></div>
        {!addressComplete(row)||!parcelComplete(row)?<p className="text-xs mt-2">Save a complete address and positive parcel measurements to enable export.</p>:row.tracking_number?<p className="text-xs mt-2">Tracking already recorded. Avoid purchasing a duplicate label.</p>:null}
        <label className="keep-admin-check mt-3"><input type="checkbox" checked={handoff} disabled={locked||dirty||!shipmentComplete(row)} onChange={e=>setHandoff(e.target.checked)}/> I have handed this parcel to the carrier.</label>
        <button className="keep-admin-button keep-admin-button--primary mt-3" disabled={locked||dirty||!shipmentComplete(row)||!handoff} onClick={()=>void patch({shipped:true})}>Mark shipped</button>
      </div>}
      <details className="keep-admin-order-details"><summary>Order notes & issues</summary>
        <label className={label+" mt-3 block"}>Fulfillment notes (visible to customer)<textarea rows={2} className={control+" mt-2 normal-case tracking-normal"} value={fields["admin_notes"]} disabled={locked} onChange={e=>set("admin_notes",e.target.value)}/></label>
        {editable && <button type="button" disabled={saving||!dirty} className="keep-admin-button mt-3 mr-2" onClick={()=>void save()}>Save notes</button>}
        {editable && stage!=="hold" && <button className="keep-admin-button mt-3" disabled={saving||dirty} onClick={()=>void patch({issue_flag:true})}><AlertCircle size={16}/> Put order on hold</button>}
      </details>
      {fieldError && <p role="alert" className="keep-admin-error">{fieldError}</p>}
      {dirty && <div className="keep-admin-unsaved"><span>Unsaved details. Save or discard before advancing.</span><button disabled={saving} className="keep-admin-button keep-admin-button--primary" onClick={()=>void save()}>Save details</button><button disabled={saving} className="keep-admin-button" onClick={()=>setFields(Object.fromEntries(Object.keys(fields).map(k=>[k,String(row[k as keyof Fulfillment]??"")])))}>Discard edits</button></div>}
    </div>}
  </article>;
}

function KeepAdmin() {
  const [session, setSession] = useState<KeepSession|null>(null);
  const [gate, setGate] = useState<"checking"|"login"|"denied"|"ready">("checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [productionAlerts,setProductionAlerts]=useState<number|null>(null);
  const [queue, setQueue] = useState<Fulfillment[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [mailUnread,setMailUnread]=useState<number|null>(null);
  const [tokens, setTokens] = useState<Record<string,PublishedKeep>>({});
  const [working, setWorking] = useState<string|null>(null);
  const [error,setError] = useState("");
  const [initialKeepId] = useState(() => {
    if (typeof window === "undefined") return undefined;
    const value = new URLSearchParams(window.location.search).get("keep") ?? "";
    return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value) ? value : undefined;
  });
  const [section,setSection] = useState<AdminSection>(initialKeepId ? "keeps" : "orders");
  const [supportKeepId,setSupportKeepId]=useState("");
  const [directoryRefresh,setDirectoryRefresh] = useState(0);
  const [orderSearch,setOrderSearch] = useState("");
  const [orderFilter,setOrderFilter] = useState(()=>typeof window!=="undefined"&&new URLSearchParams(window.location.search).has("order")?"all":"active");
  const [expandedOrder,setExpandedOrder] = useState<string|null>(()=>typeof window!=="undefined"?new URLSearchParams(window.location.search).get("order"):null);

  const load = async (current:KeepSession) => {
    const all = async <T,>(path: string): Promise<T[]> => {
      const result: T[] = [];
      for (let offset = 0; ; offset += 500) {
        const page = await keepCommerceRequest<T[]>(path + "&limit=500&offset=" + offset,current);
        result.push(...page);
        if (page.length < 500) return result;
      }
    };
    const [orders, paid, inbox] = await Promise.all([
      all<Fulfillment>("/rest/v1/keep_fulfillment?select=*&order=created_at.desc,purchase_id"),
      all<Purchase>("/rest/v1/keep_purchases?select=id,shopify_order_id,purchaser_email,keep_id,status,paid_at,created_at,basic_engraving_upgrade,package_tier,stripe_total_cents,stripe_checkout_session_id&order=created_at.desc,id"),
      all<SupportTicket>("/rest/v1/keep_support_tickets?select=*&order=created_at.desc,id"),
    ]);
    const keepIds = Array.from(new Set(paid.flatMap(p => p.keep_id ? [p.keep_id] : [])));
    const keeps: Array<{id:string;recipient_token:string;published_at:string}> = [];
    for (let i = 0; i < keepIds.length; i += 100) {
      keeps.push(...await keepCommerceRequest<typeof keeps>("/rest/v1/rpc/keep_admin_nfc_links", current, {
        method: "POST", body: JSON.stringify({p_ids:keepIds.slice(i,i+100)}), cache:"no-store",
      }));
    }
    setQueue(orders);setPurchases(paid);setTickets(inbox.filter(t=>t.source!=="email"));setProductionAlerts(null);
    const published=Object.fromEntries(keeps.map(k=>[k.id,{recipient_token:k.recipient_token,published_at:k.published_at}]));
    setTokens(published);
    return {orders,paid,published};
  };
  useEffect(()=>{
    let cancelled=false;
    void (async()=>{
      try {
        const current=await activeKeepAdminSession();
        if(cancelled)return;
        if(!current){setGate("login");return;}
        setSession(current);
        if(await isKeepAdmin(current)!==true){await signOutKeepAdmin();setSession(null);setGate("login");return;}
        await load(current);
        if(!cancelled)setGate("ready");
      }catch(e){if(!cancelled){setError(e instanceof Error?e.message:"Could not load the admin dashboard");setGate("denied");}}
    })();
    return ()=>{cancelled=true;};
  },[]);
  const login = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (signingIn) return;
    setSigningIn(true); setError("");
    try {
      const current = await authenticateKeepAdmin(email, password);
      if (await isKeepAdmin(current) !== true) throw new Error("This account is not authorized for Keep Admin.");
      saveKeepAdminSession(current); setSession(current);
      await load(current); setGate("ready");
    } catch (e) {
      await signOutKeepAdmin(); setSession(null);
      setError(e instanceof Error ? e.message : "Could not sign in.");
      setGate("login");
    } finally { setPassword(""); setSigningIn(false); }
  };
  const logout = () => {
    // Remove the private dashboard immediately, even if network logout is slow.
    setGate("login"); setSession(null); setQueue([]); setPurchases([]); setTickets([]); setMailUnread(null); setProductionAlerts(null); setTokens({}); setError("");
    void signOutKeepAdmin();
  };
  const verifiedSession = async () => {
    const current = await activeKeepAdminSession();
    if (!current || current.user.id !== session?.user.id || await isKeepAdmin(current)!==true) {setGate("denied");throw new Error("Your administrator session has expired.");}
    setSession(current); return current;
  };
  const refresh = async()=>{
    if(!session)return;
    try{setWorking("refresh");await load(await verifiedSession());setDirectoryRefresh(n=>n+1);setError("");}
    catch(e){setError(e instanceof Error?e.message:"Refresh failed");}
    finally{setWorking(null);}
  };
  useEffect(()=>{if(gate!=="ready"||section!=="support")return;let active=true;const timer=window.setInterval(()=>{if(document.visibilityState!=="visible")return;void (async()=>{try{const s=await verifiedSession(),rows:SupportTicket[]=[];for(let i=0;;i+=500){const page=await keepCommerceRequest<SupportTicket[]>("/rest/v1/keep_support_tickets?select=*&order=created_at.desc,id&limit=500&offset="+i,s);rows.push(...page);if(page.length<500)break;}if(active)setTickets(rows.filter(t=>t.source!=="email"));}catch{/* Manual refresh reports failures. */}})();},15000);return()=>{active=false;window.clearInterval(timer);};
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[gate,section,session?.user.id]);
  useEffect(()=>{
    if(gate!=="ready")return;
    let active=true;
    const update=async()=>{try{const count=await inboxUnread(await verifiedSession());if(active)setMailUnread(count);}catch{if(active)setMailUnread(null);}};
    void update();const timer=window.setInterval(()=>{if(document.visibilityState==="visible")void update();},15000);
    return()=>{active=false;window.clearInterval(timer);};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[gate,session?.user.id,directoryRefresh]);
  useEffect(()=>{
    if(gate!=="ready")return;
    let active=true;
    const update=async()=>{try{
      const current=await verifiedSession();
      const rows=await keepCommerceRequest<{purchase_id:string}[]>("/rest/v1/keep_fulfillment?select=purchase_id&engraving_approved=eq.true&approved_revision=not.is.null&artwork_reviewed_at=is.null&issue_flag=eq.false&shipped=eq.false",current,{cache:"no-store"});
      if(active)setProductionAlerts(rows.length);
    }catch{/* The loaded queue remains available for manual refresh. */}};
    const timer=window.setInterval(()=>{if(document.visibilityState==="visible")void update();},15000);
    return()=>{active=false;window.clearInterval(timer);};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[gate,session?.user.id,directoryRefresh]);
  const patchOrder = async(id:string,changes:Partial<Fulfillment>)=>{
    if(!session||working)return;setWorking(id);setError("");
    try{
      const current=await verifiedSession();
      const original=queue.find(o=>o.purchase_id===id);
      if(!original)throw new Error("Refresh before editing this order.");
      const [purchase]=await keepCommerceRequest<Purchase[]>("/rest/v1/keep_purchases?select=id,status&id=eq."+encodeURIComponent(id),current);
      if(!purchase || !activeOrderStatuses.has(purchase.status)) throw new Error("This order is no longer active. Refresh your dashboard.");
      const [updated]=await keepCommerceRequest<Fulfillment[]>("/rest/v1/keep_fulfillment?purchase_id=eq."+encodeURIComponent(id)+"&updated_at=eq."+encodeURIComponent(original.updated_at)+"&select=*",current,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify(changes)});
      if(!updated)throw new Error("This order changed since you opened it. Refresh before retrying.");
      setQueue(old=>old.map(o=>o.purchase_id===id?updated:o));setProductionAlerts(null);
      const [fresh]=await keepCommerceRequest<Purchase[]>("/rest/v1/keep_purchases?select=id,status&id=eq."+encodeURIComponent(id),current);
      if(fresh)setPurchases(old=>old.map(p=>p.id===id?{...p,status:fresh.status}:p));
    }catch(e){setError(e instanceof Error?e.message:"Could not update order");}
    finally{setWorking(null);}
  };
  const contextFor = (row:Fulfillment) => {
    const purchase=purchases.find(p=>p.id===row.purchase_id);
    const keep=purchase?.keep_id?tokens[purchase.keep_id]:undefined;
    return {purchase,keep,stage:orderStage(row,purchase,keep)};
  };
  const readyToExport=queue.filter(row=>pirateShipEligible(row,contextFor(row).stage));
  const exportShippingCsv=async(rows:Fulfillment[])=>{
    if(working||!rows.length)return;
    setWorking("export");setError("");
    try {
      // Revalidate the queue before exporting; a hold, republish, or refund may have
      // arrived since the operator opened the order.
      const {orders,paid,published}=await load(await verifiedSession());
      const selected=new Set(rows.map(r=>r.purchase_id));
      const eligible=orders.filter(row=>{
        if(!selected.has(row.purchase_id))return false;
        const p=paid.find(p=>p.id===row.purchase_id);
        return pirateShipEligible(row,orderStage(row,p,p?.keep_id?published[p.keep_id]:undefined));
      });
      if(!eligible.length)throw new Error("No selected orders are still eligible for shipping. Review the refreshed queue.");
      const body=[shippingCsvHeadings,...eligible.map(shippingCsvRow)].map(r=>r.map(encodeCsv).join(",")).join("\r\n");
      const blob=new Blob(["\uFEFF",body],{type:"text/csv;charset=utf-8"});
      const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="keep-pirateship-addresses.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      if(eligible.length!==selected.size)setError("Some orders changed and were excluded. Review the refreshed queue before buying labels.");
    }catch(e){setError(e instanceof Error?e.message:"Could not export shipping addresses.");}
    finally{setWorking(null);}
  };
  const exportCsv=()=>{
    const headings=["Order ID","Purchase status","Package","Cards","Customer email","Recipient","Ship to","Address 1","Address 2","City","State","Postal code","Country","Engraving card 1","Engraving card 2","Approved","Engraved","NFC written","NFC tested","Packed","Shipped","Carrier","Tracking","Issue flagged","Notes"];
    const data=queue.map(o=>{
      const p=purchases.find(x=>x.id===o.purchase_id);
      return [o.order_reference,p?.status??"",o.package_tier,o.card_count,p?.purchaser_email??o.shipping_email,o.recipient_name,o.shipping_name,o.shipping_address1,o.shipping_address2,o.shipping_city,o.shipping_region,o.shipping_postal_code,o.shipping_country,o.engraving_1,o.engraving_2,o.engraving_approved,o.engraved,o.nfc_written,o.nfc_tested,o.packed,o.shipped,o.shipping_carrier,o.tracking_number,o.issue_flag,o.admin_notes].map(encodeCsv).join(",");
    });
    const blob=new Blob(["\uFEFF",headings.map(encodeCsv).join(","),"\r\n",data.join("\r\n")],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="keep-fulfillment-orders.csv";a.click();URL.revokeObjectURL(url);
  };
  const newProductionCount=productionAlerts??queue.filter(q=>q.engraving_approved&&q.approved_revision&&!q.artwork_reviewed_at&&!q.issue_flag&&!q.shipped&&purchases.some(p=>p.id===q.purchase_id&&["approved","in_production"].includes(p.status))).length;
  const openTickets=tickets.filter(t=>t.status!=="resolved").length;
  const currentSection = sections.find(item => item.key === section)!;
  const CurrentIcon = currentSection.icon;
  const metrics = [
    { title: "Paid orders", value: purchases.filter(p => activeOrderStatuses.has(p.status)).length, icon: ShoppingBag },
    { title: "To fulfill", value: queue.filter(q => !q.shipped && !q.issue_flag && q.engraving_approved && purchases.some(p => p.id === q.purchase_id && ["approved","in_production"].includes(p.status))).length, icon: Package },
    { title: "Shipped", value: queue.filter(q => q.shipped).length, icon: Truck },
    { title: "On hold", value: queue.filter(q=>q.issue_flag&&!q.shipped).length, icon: AlertCircle },
  ];
  const filters = [
    {key:"active",label:"Open orders",match:(s:OrderStage)=>!["shipped","inactive"].includes(s)},
    {key:"production",label:"Production",match:(s:OrderStage)=>["artwork","engrave","quality","program","test","pack"].includes(s)},
    {key:"shipping",label:"Ready to ship",match:(s:OrderStage)=>s==="ship"},
    {key:"waiting",label:"Waiting",match:(s:OrderStage)=>s==="waiting"},
    {key:"hold",label:"On hold",match:(s:OrderStage)=>s==="hold"},
    {key:"shipped",label:"Shipped",match:(s:OrderStage)=>s==="shipped"},
    {key:"all",label:"All orders",match:()=>true},
  ];
  const visibleOrders = queue.filter(row => filters.find(f=>f.key===orderFilter)!.match(contextFor(row).stage) && [row.order_reference,row.shipping_name, row.shipping_email, row.recipient_name, purchases.find(p => p.id === row.purchase_id)?.purchaser_email].some(v => String(v ?? "").toLowerCase().includes(orderSearch.trim().toLowerCase())));


  return <main className={gate === "ready" ? "keep-admin" : "keep-admin keep-admin--auth"}>
    <div className="keep-admin-shell">
      <header className="keep-admin-header">
        <div className="keep-admin-brand" aria-label="Keep Admin">
          <span className="keep-wordmark" aria-hidden="true">Keep</span>
          <span className="keep-admin-brand-tag">Admin</span>
        </div>
        {gate === "ready" ? <button type="button" className="keep-admin-button keep-admin-sign-out" disabled={!!working} onClick={logout}><LogOut size={16} aria-hidden="true"/> Sign out</button> : <span className="keep-admin-secure-badge"><LockKeyhole size={13} strokeWidth={1.7} aria-hidden="true"/> Private access</span>}
      </header>
      {gate !== "ready" ? <KeepAdminSignIn gate={gate} email={email} password={password} busy={signingIn} error={error}
        onEmailChange={setEmail} onPasswordChange={setPassword} onSubmit={e => void login(e)} onReturn={logout}/> : <>
        <div className="keep-admin-heading">
          <div>
            <h1>Admin Dashboard</h1>
            <p>Manage your customers, Keeps, orders, finances and fulfillment.</p>
          </div>
          <div className="keep-admin-actions">
            <button type="button" onClick={() => void refresh()} disabled={!!working} className="keep-admin-button">
              <RefreshCw size={17} className={working === "refresh" ? "animate-spin" : ""} aria-hidden="true"/>{working === "refresh" ? "Refreshing…" : "Refresh"}
            </button>
            <button type="button" onClick={exportCsv} disabled={!!working} className="keep-admin-button"><Download size={17} aria-hidden="true"/> Export all order records</button>
          </div>
        </div>
        <section className="keep-admin-overview" aria-labelledby="keep-admin-overview-title">
          <h2 id="keep-admin-overview-title">Operations at a glance</h2>
          <dl className="keep-admin-metrics">
            {metrics.map(({ title, value, icon: Icon }) => <div className="keep-admin-metric" key={title}>
              <Icon size={20} aria-hidden="true"/>
              <dt>{title}</dt><dd>{value.toLocaleString()}</dd>
            </div>)}
          </dl>
        </section>
        {newProductionCount>0&&<div className="keep-admin-ship-bar" role="status"><div><strong><PackageCheck size={18} className="mr-2 inline-block" aria-hidden="true"/>{newProductionCount} {newProductionCount===1?"Keep ready for production":"Keeps ready for production"}</strong><p className="text-xs">Customer approval received. Exact SVG artwork is locked and waiting for your review.</p></div><button type="button" className="keep-admin-button keep-admin-button--primary" disabled={!!working} onClick={()=>{setSection("orders");setOrderFilter("production");setOrderSearch("");void refresh();}}>Review production queue</button></div>}
        {error && <p role="alert" className="keep-admin-error">{error}</p>}
        <div className="keep-admin-workspace">
          <nav aria-label="Admin sections" className="keep-admin-nav">
            {navigation.map(group => <div key={group.title} className="keep-admin-nav-group">
              <p>{group.title}</p>
              {group.items.map(({ key, title, icon: Icon }) => <button key={key} type="button" aria-pressed={section === key} onClick={() => {setSupportKeepId("");setSection(key);}} className="keep-admin-nav-item">
                <Icon size={18} aria-hidden="true"/><span>{title}</span>
                {key === "orders" && newProductionCount>0 && <span className="keep-admin-nav-count" aria-label={newProductionCount+" new production approvals"}>{newProductionCount}</span>}
                {key === "inbox" && mailUnread!==null && <span className="keep-admin-nav-count" aria-label={mailUnread+" unread emails"}>{mailUnread}</span>}
                {key === "support" && <span className="keep-admin-nav-count" aria-label={openTickets + " open cases"}>{openTickets}</span>}
                {section === key && <ChevronRight size={15} aria-hidden="true" className="keep-admin-nav-arrow"/>}
              </button>)}
            </div>)}
          </nav>
          <div className="keep-admin-mobile-nav">
            <label htmlFor="keep-admin-section">Workspace</label>
            <div className="keep-admin-select-wrap"><CurrentIcon size={19} aria-hidden="true"/><select id="keep-admin-section" value={section} onChange={e => {setSupportKeepId("");setSection(e.target.value as AdminSection);}}>
              {navigation.map(group => <optgroup key={group.title} label={group.title}>{group.items.map(item => <option key={item.key} value={item.key}>{item.title}{item.key === "orders" && newProductionCount>0 ? " ("+newProductionCount+")" : item.key === "support" ? " (" + openTickets + ")" : item.key === "inbox" && mailUnread!==null ? " ("+mailUnread+")" : ""}</option>)}</optgroup>)}
            </select><ChevronDown size={17} aria-hidden="true"/></div>
          </div>
          <div className="keep-admin-content">
            {section === "orders" ? <section aria-labelledby="keep-admin-orders-title" className="keep-admin-section">
              <div className="keep-admin-section-heading">
                <span className="keep-admin-icon"><ShoppingBag size={21} aria-hidden="true"/></span>
                <div><h2 id="keep-admin-orders-title">Orders</h2><p>Review purchases and manage card fulfillment.</p></div>
              </div>

              <div className="keep-admin-ship-bar"><div><strong>{readyToExport.length} {readyToExport.length===1?"order":"orders"} ready for label export</strong><p className="text-xs">Only packed, checked orders with saved addresses and measurements.</p></div><button disabled={!!working||!readyToExport.length} className="keep-admin-button keep-admin-button--primary" onClick={()=>void exportShippingCsv(readyToExport)}><Download size={16}/> Pirate Ship CSV</button></div>
              <div className="keep-admin-order-filters" aria-label="Filter orders">{filters.map(f=><button type="button" key={f.key} aria-pressed={orderFilter===f.key} onClick={()=>setOrderFilter(f.key)} className="keep-admin-filter">{f.label} <span>{queue.filter(row=>f.match(contextFor(row).stage)).length}</span></button>)}</div>
              <label className="keep-admin-search"><span className="sr-only">Find an order</span><Search size={18} aria-hidden="true"/><input className={control} placeholder="Order number, email, recipient…" value={orderSearch} onChange={e => setOrderSearch(e.target.value)}/></label>
              {queue.length === 0 ? <AdminEmpty icon={PackageCheck} title="No orders yet" description="Verified paid purchases appear here after checkout verification."/> :
                visibleOrders.length === 0 ? <AdminEmpty icon={Search} title="No matching orders" description="Choose another filter or try a different order number, email, or recipient."/> :
                visibleOrders.map(row => { const {purchase,keep}=contextFor(row); return <OrderCard key={row.purchase_id + ":" + row.updated_at} row={row} purchase={purchase} keep={keep} saving={!!working} onPatch={patchOrder} verifiedSession={verifiedSession} expanded={expandedOrder===row.purchase_id} onToggle={()=>setExpandedOrder(old=>old===row.purchase_id?null:row.purchase_id)} onExport={()=>void exportShippingCsv([row])} lifecycleRefresh={directoryRefresh} onReturn={async()=>{await keepCommerceRequest("/functions/v1/keep-production",await verifiedSession(),{method:"POST",body:JSON.stringify({action:"return",purchaseId:row.purchase_id})});await refresh();}}/>; })}

              {purchases.filter(p => !queue.some(q => q.purchase_id === p.id)).map(p => <article key={p.id} className="keep-admin-panel keep-admin-purchase"><button type="button" className="keep-admin-order-toggle" aria-expanded={expandedOrder===p.id} onClick={()=>setExpandedOrder(old=>old===p.id?null:p.id)}><div><strong>{p.purchaser_email}</strong><p>{p.status} · {p.package_tier ?? "Package pending"} · fulfillment not created</p></div>{expandedOrder===p.id?<ChevronDown size={18}/>:<ChevronRight size={18}/>}</button>{expandedOrder===p.id&&<KeepAdminLifecycle kind="order" id={p.id} verifiedSession={verifiedSession} refresh={directoryRefresh}/>}</article>)}
            </section> : section === "testing" ? <section className="keep-admin-section"><h2 className="font-display text-3xl">Testing &amp; equipment</h2><p className="text-sm text-muted-foreground my-3">Internal commissioning only. No purchase or customer fulfillment is created.</p><KeepAdminEngravingTest/></section> : section === "inbox" ? <KeepAdminInbox verifiedSession={verifiedSession} onUnread={setMailUnread} refresh={directoryRefresh}/> : section === "support" ? <KeepAdminSupport initialKeepId={supportKeepId} tickets={tickets} verifiedSession={verifiedSession} onTicket={updated=>setTickets(old=>old.map(t=>t.id===updated.id?updated:t))} onRefresh={refresh}/> : section === "waitlist" ? <KeepAdminWaitlist verifiedSession={verifiedSession} refresh={directoryRefresh}/> : section === "sample-leads" ? <KeepAdminSampleLeads key={session?.user.id} verifiedSession={verifiedSession} refresh={directoryRefresh}/> : section === "creation-metrics" ? (kitMetricsEnabled ? <KeepAdminKitMetrics key={session?.user.id} verifiedSession={verifiedSession} refresh={directoryRefresh}/> : null) : section === "finance" ? <KeepAdminFinance key={directoryRefresh} purchases={purchases} queue={queue} verifiedSession={verifiedSession}/> : section === "delivery" ? <div className="keep-admin-section">{session && <KeepDeliveryAdmin key={session.user.id + ":" + directoryRefresh} accountId={session.user.id}/>}</div> : <KeepAdminDirectory key={section + ":" + session?.user.id} section={section} {...(section==="keeps"&&initialKeepId?{initialKeepId}:{})} refresh={directoryRefresh} verifiedSession={verifiedSession} accountId={session?.user.id ?? ""} onOpenSupport={id=>{setSupportKeepId(id);setSection("support");}}/>}
          </div>
        </div>
        <footer className="keep-admin-footer">
          <p>Payment verification and carrier labels are handled separately.</p>
          <a href="https://supabase.com/dashboard/project/lwkzhpwugtosbidxvdcr" target="_blank" rel="noreferrer">Database console <ExternalLink size={13} aria-hidden="true"/></a>
        </footer>
      </>}
    </div>
  </main>;
}

function AdminEmpty({icon: Icon, title, description}: {icon: LucideIcon; title: string; description: string}) {
  return <div className="keep-admin-empty keep-admin-panel">
    <span className="keep-admin-icon"><Icon size={25} aria-hidden="true"/></span>
    <h3>{title}</h3><p>{description}</p>
  </div>;
}

