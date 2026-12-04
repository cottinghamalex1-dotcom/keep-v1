import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, CreditCard, Download, ExternalLink, Film, Gift, Headphones, Heart, Image, LockKeyhole, LogOut, MessageCircle, Package, PackageCheck, RefreshCw, Search, ShoppingBag, Truck, Users, UserRound, FileText, AlertCircle, type LucideIcon } from "lucide-react";
import { activeOrderStatuses, isKeepAdmin, keepCommerceRequest, type AdminDirectorySection, type Fulfillment, type Purchase, type SupportTicket } from "@/lib/keep-commerce-client";
import { activeKeepAdminSession, authenticateKeepAdmin, saveKeepAdminSession, signOutKeepAdmin } from "@/lib/keep-admin-auth";
import { viewingLink } from "@/lib/keep-publish";
import type { KeepSession } from "@/lib/keep-cloud";
import { KeepAdminDirectory } from "@/components/keep-admin-directory";
import { KeepDeliveryAdmin } from "@/components/keep-delivery-admin";
import { KeepAdminEngraving, KeepAdminEngravingTest } from "@/components/keep-admin-engraving";
import "@/components/keep-account.css";
import "@/components/keep-admin.css";

export const Route = createFileRoute("/admin")({ head: () => ({ meta: [{ title: "Keep — Admin Dashboard" }, { name: "robots", content: "noindex, nofollow" }] }), component: KeepAdmin });

type AdminSection = "orders" | "support" | "delivery" | AdminDirectorySection;
const navigation: { title: string; items: { key: AdminSection; title: string; icon: LucideIcon }[] }[] = [
  { title: "Operations", items: [
    { key: "orders", title: "Orders", icon: ShoppingBag },
    { key: "support", title: "Support", icon: Headphones },
    { key: "delivery", title: "Delivery", icon: Truck },
  ] },
  { title: "People & Keeps", items: [
    { key: "customers", title: "Customers", icon: UserRound },
    { key: "keeps", title: "Keeps", icon: Heart },
    { key: "drafts", title: "Drafts", icon: FileText },
    { key: "contributors", title: "Contributors", icon: Users },
  ] },
  { title: "Production & activity", items: [
    { key: "cards", title: "NFC cards", icon: CreditCard },
    { key: "renders", title: "Film renders", icon: Film },
    { key: "media", title: "Media", icon: Image },
    { key: "interviews", title: "Interviews", icon: MessageCircle },
    { key: "activity", title: "Gift activity", icon: Gift },
  ] },
];
const sections = navigation.flatMap(group => [...group.items]);
type Step = "engraving_approved" | "engraved" | "nfc_written" | "nfc_tested" | "packed" | "shipped";
const steps: { key: Step; label: string }[] = [
  { key: "engraving_approved", label: "Artwork" },
  { key: "engraved", label: "Engraved" },
  { key: "nfc_written", label: "NFC" },
  { key: "nfc_tested", label: "Tested" },
  { key: "packed", label: "Packed" },
  { key: "shipped", label: "Shipped" },
];

const encodeCsv = (value: unknown) => {
  const raw = String(value ?? "");
  // Protect spreadsheet users from formula injection in customer-provided fields.
  const safe = /^[\s]*[=+\-@]|^[\t\r\n]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replace(/"/g, '""') + '"';
};
const label = "keep-admin-field-label";
const control = "keep-admin-field";

function OrderCard({ row, purchase, keepToken, onPatch, saving, verifiedSession }: {
  row: Fulfillment; purchase?: Purchase | undefined; keepToken?: string | undefined;
  onPatch: (id:string, changes: Partial<Fulfillment>) => Promise<void>;
  saving: boolean;
  verifiedSession: () => Promise<KeepSession>;
}) {
  const [fields, setFields] = useState({
    engraving_1:row.engraving_1,
    recipient_name:row.recipient_name ?? "", shipping_name:row.shipping_name ?? "",
    shipping_address1:row.shipping_address1 ?? "",
    shipping_address2:row.shipping_address2 ?? "",
    shipping_city:row.shipping_city ?? "",
    shipping_region:row.shipping_region ?? "",
    shipping_postal_code:row.shipping_postal_code ?? "",
    shipping_country:row.shipping_country ?? "",
    shipping_carrier:row.shipping_carrier ?? "", tracking_number:row.tracking_number ?? "",
    card_url:row.card_url ?? "", admin_notes:row.admin_notes,
  });
  const set = (key: keyof typeof fields, value:string) => setFields(current => ({ ...current, [key]: value }));
  const finishedUrl = keepToken ? viewingLink(keepToken) : fields.card_url;
  const orderStatus = purchase?.status ?? "Unknown";
  const canEdit = !!purchase && activeOrderStatuses.has(purchase.status);
  const locked = saving || !canEdit;
  return <article className="keep-admin-panel keep-admin-order">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className={label}>Verified purchase · {orderStatus}</p>
        <h3 className="mt-1 font-display text-2xl">Order {row.order_reference}</h3>
        <p className="mt-1 text-xs text-[#796B5D]">{row.package_tier.toUpperCase()} · {row.card_count} card(s) · {purchase?.purchaser_email ?? row.shipping_email ?? "Email pending"}</p>
      </div>
      <span className={"rounded-full px-3 py-1 text-xs " + (row.shipped ? "bg-[#E3EFE4] text-[#34643D]" : row.issue_flag ? "bg-[#F8E1DA] text-[#A14F37]" : "bg-[#F2EAE0] text-[#6F5A44]")}>{row.shipped ? "Shipped" : row.issue_flag ? "Needs attention" : "In queue"}</span>
    </div>
    {!canEdit && <p className="mt-3 rounded-lg border border-[#D9D0C6] p-3 text-xs">This order is not active. Fulfillment controls are locked.</p>}
    <h4 className="keep-admin-subheading">Fulfillment checklist</h4>
    <div className="keep-admin-checklist">
      {steps.map(({key,label:stepLabel}) => <label key={key} className="keep-admin-check">
        <input type="checkbox" className="size-5 accent-[#4A624D]" checked={row[key]} disabled={locked} onChange={e => void onPatch(row.purchase_id, {[key]:e.target.checked})} />
        <span>{stepLabel}</span>
      </label>)}
    </div>
    <KeepAdminEngraving purchaseId={row.purchase_id} enabled={canEdit && !saving} verifiedSession={verifiedSession}/>
    <div className="keep-admin-form-grid">
      <label className={label}>Legacy engraving note (not used in SVG)
        <textarea rows={2} maxLength={80} className={control + " mt-2 normal-case tracking-normal"} value={fields.engraving_1} disabled={locked || row.engraved || !(row.engraving_required || row.package_tier!=="basic" || purchase?.basic_engraving_upgrade)} onChange={e=>set("engraving_1",e.target.value)} placeholder={row.package_tier==="basic"?"Keep logo only":"Engraved message"}/>
      </label>
      <div className="keep-admin-card-detail">
        <strong className="block text-[#2C2722]">Card quantities</strong>
        {row.card_count} total · {row.extra_logo_cards ?? 0} extra classic · {row.extra_engraved_cards ?? 0} extra engraved
        <p>{row.voice_count ?? 1} voice(s){row.stripe_total_cents != null ? " · $" + (row.stripe_total_cents / 100).toFixed(2) : ""}</p>
        {row.engraving_2 && <p>Legacy second engraving: {row.engraving_2}</p>}
      </div>
    </div>
    <div className="keep-admin-form-grid">
      {([
        ["recipient_name","Recipient"],["shipping_name","Ship to"],
        ["shipping_address1","Address"],["shipping_address2","Address line 2"],
        ["shipping_city","City"],["shipping_region","State / region"],
        ["shipping_postal_code","ZIP / postal code"],["shipping_country","Country"],
        ["shipping_carrier","Carrier"],["tracking_number","Tracking number"]
      ] as const).map(([key,title])=><label key={key} className={label}>{title}
        <input className={control+" mt-2 normal-case tracking-normal"} value={fields[key]} disabled={locked} onChange={e=>set(key,e.target.value)} />
      </label>)}
    </div>
    <label className={label+" mt-4 block"}>Permanent NFC viewing URL
      <input className={control+" mt-2 normal-case tracking-normal"} value={finishedUrl} readOnly={!!keepToken || locked} onChange={e=>set("card_url",e.target.value)} placeholder="Created after the Keep is published"/>
    </label>
    {finishedUrl && <button type="button" className="mt-2 text-xs underline" onClick={() => void navigator.clipboard.writeText(finishedUrl)}>Copy link for NFC writer</button>}
    <label className={label+" mt-4 block"}>Fulfillment notes (visible to customer)
      <textarea rows={2} className={control+" mt-2 normal-case tracking-normal"} value={fields.admin_notes} disabled={locked} onChange={e=>set("admin_notes",e.target.value)} placeholder="Quality checks, shipping problems, special instructions"/>
    </label>
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <button disabled={locked} className="keep-admin-button keep-admin-button--primary" onClick={()=>{const changes: Partial<Fulfillment> = {}; for (const [key,value] of Object.entries(fields)) {if (key==="card_url"&&keepToken) continue; if(key==="engraving_1"&&(row.engraved||!(row.engraving_required||row.package_tier!=="basic"||purchase?.basic_engraving_upgrade))) continue; const typedKey=key as keyof typeof fields; if(value!==(row[typedKey]??"")) changes[typedKey]=value;} if(Object.keys(changes).length) void onPatch(row.purchase_id,changes);}}>{saving ? "Saving…" : "Save order details"}</button>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={row.issue_flag} disabled={locked} onChange={e=>void onPatch(row.purchase_id,{issue_flag:e.target.checked})}/> Flag problem</label>
    </div>
  </article>;
}

function KeepAdmin() {
  const [session, setSession] = useState<KeepSession|null>(null);
  const [gate, setGate] = useState<"checking"|"login"|"denied"|"ready">("checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [queue, setQueue] = useState<Fulfillment[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [tokens, setTokens] = useState<Record<string,string>>({});
  const [working, setWorking] = useState<string|null>(null);
  const [error,setError] = useState("");
  const [section,setSection] = useState<AdminSection>("orders");
  const [directoryRefresh,setDirectoryRefresh] = useState(0);
  const [orderSearch,setOrderSearch] = useState("");

  const load = async (current:KeepSession) => {
    const all = async <T,>(path: string): Promise<T[]> => {
      const result: T[] = [];
      for (let offset = 0; ; offset += 500) {
        const page = await keepCommerceRequest<T[]>(path + "&limit=500&offset=" + offset,current);
        result.push(...page);
        if (page.length < 500) return result;
      }
    };
    const [orders, paid, inbox, keeps] = await Promise.all([
      all<Fulfillment>("/rest/v1/keep_fulfillment?select=*&order=created_at.desc,purchase_id"),
      all<Purchase>("/rest/v1/keep_purchases?select=id,shopify_order_id,purchaser_email,keep_id,status,paid_at,created_at,basic_engraving_upgrade,package_tier,stripe_total_cents&order=created_at.desc,id"),
      all<SupportTicket>("/rest/v1/keep_support_tickets?select=*&order=created_at.desc,id"),
      all<{id:string;recipient_token:string}>("/rest/v1/keeps?select=id,recipient_token&status=eq.ready&published_at=not.is.null&order=id"),
    ]);
    setQueue(orders);setPurchases(paid);setTickets(inbox);
    setTokens(Object.fromEntries(keeps.map(k=>[k.id,k.recipient_token])));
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
    setGate("login"); setSession(null); setQueue([]); setPurchases([]); setTickets([]); setTokens({}); setError("");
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
  const patchOrder = async(id:string,changes:Partial<Fulfillment>)=>{
    if(!session)return;setWorking(id);setError("");
    try{
      const current=await verifiedSession();
      const [purchase]=await keepCommerceRequest<Purchase[]>("/rest/v1/keep_purchases?select=id,status&id=eq."+encodeURIComponent(id),current);
      if(!purchase || !activeOrderStatuses.has(purchase.status)) throw new Error("This order is no longer active. Refresh your dashboard.");
      const [updated]=await keepCommerceRequest<Fulfillment[]>("/rest/v1/keep_fulfillment?purchase_id=eq."+encodeURIComponent(id)+"&select=*",current,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify(changes)});
      if(!updated)throw new Error("The order was not updated.");
      setQueue(old=>old.map(o=>o.purchase_id===id?updated:o));
    }catch(e){setError(e instanceof Error?e.message:"Could not update order");}
    finally{setWorking(null);}
  };
  const patchTicket = async(id:string,changes:Partial<SupportTicket>)=>{
    if(!session)return;setWorking(id);setError("");
    try{
      const current=await verifiedSession();
      const [updated]=await keepCommerceRequest<SupportTicket[]>("/rest/v1/keep_support_tickets?id=eq."+encodeURIComponent(id)+"&select=*",current,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify(changes)});
      if(!updated)throw new Error("Could not save the support case.");
      setTickets(old=>old.map(t=>t.id===id?updated:t));
    }catch(e){setError(e instanceof Error?e.message:"Could not update ticket");}
    finally{setWorking(null);}
  };
  const exportCsv=()=>{
    const headings=["Order ID","Purchase status","Package","Cards","Customer email","Recipient","Ship to","Address 1","Address 2","City","State","Postal code","Country","Engraving card 1","Engraving card 2","Approved","Engraved","NFC written","NFC tested","Packed","Shipped","NFC URL","Carrier","Tracking","Issue flagged","Notes"];
    const data=queue.map(o=>{
      const p=purchases.find(x=>x.id===o.purchase_id);
      const token = p?.keep_id ? tokens[p.keep_id] : undefined;
      return [o.order_reference,p?.status??"",o.package_tier,o.card_count,p?.purchaser_email??o.shipping_email,o.recipient_name,o.shipping_name,o.shipping_address1,o.shipping_address2,o.shipping_city,o.shipping_region,o.shipping_postal_code,o.shipping_country,o.engraving_1,o.engraving_2,o.engraving_approved,o.engraved,o.nfc_written,o.nfc_tested,o.packed,o.shipped,token ? viewingLink(token) : o.card_url,o.shipping_carrier,o.tracking_number,o.issue_flag,o.admin_notes].map(encodeCsv).join(",");
    });
    const blob=new Blob(["\uFEFF",headings.map(encodeCsv).join(","),"\r\n",data.join("\r\n")],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="keep-fulfillment-orders.csv";a.click();URL.revokeObjectURL(url);
  };
  const openTickets=tickets.filter(t=>t.status!=="resolved").length;
  const currentSection = sections.find(item => item.key === section)!;
  const CurrentIcon = currentSection.icon;
  const metrics = [
    { title: "Paid orders", value: purchases.filter(p => activeOrderStatuses.has(p.status)).length, icon: ShoppingBag },
    { title: "To fulfill", value: queue.filter(q => !q.shipped && purchases.some(p => p.id === q.purchase_id && activeOrderStatuses.has(p.status))).length, icon: Package },
    { title: "Shipped", value: queue.filter(q => q.shipped).length, icon: Truck },
    { title: "Open issues", value: openTickets, icon: AlertCircle },
  ];
  const visibleOrders = queue.filter(row => [row.order_reference, row.shipping_email, row.recipient_name, purchases.find(p => p.id === row.purchase_id)?.purchaser_email].some(v => String(v ?? "").toLowerCase().includes(orderSearch.trim().toLowerCase())));

  return <main className="keep-admin">
    <div className="keep-admin-shell">
      <header className="keep-admin-header">
        <div className="keep-admin-brand" aria-label="Keep Admin">Keep <span className="keep-admin-brand-tag">Admin</span></div>
        {gate === "ready" ? <button type="button" className="keep-admin-return" disabled={!!working} onClick={logout}><LogOut size={16} aria-hidden="true"/> Sign out</button> : <span className="keep-admin-return"><LockKeyhole size={15} aria-hidden="true"/> Private workspace</span>}
      </header>
      {gate !== "ready" ? <section className="keep-admin-gate keep-admin-panel">
        <span className="keep-admin-icon"><LockKeyhole aria-hidden="true" size={23}/></span>
        <h1>{gate === "checking" ? "Checking secure access…" : gate === "login" ? "Admin sign in required" : "Admin access unavailable"}</h1>
        <p>{gate === "login" ? "Sign in with your authorized administrator credentials. This workspace is separate from My Keeps." : "Only a verified, approved Keep administrator can view customer data."}</p>
        {error && <p role="alert" className="keep-admin-error">{error}</p>}
        {gate === "login" && <form className="keep-admin-login" onSubmit={e => void login(e)}>
          <label className={label}>Administrator email<input className={control} type="email" name="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required disabled={signingIn}/></label>
          <label className={label}>Password<input className={control} type="password" name="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required disabled={signingIn}/></label>
          <button className="keep-admin-button keep-admin-button--primary" type="submit" disabled={signingIn}>{signingIn ? "Signing in…" : "Sign in to Admin"}</button>
        </form>}
        {gate === "denied" && <button className="keep-admin-button keep-admin-button--primary" type="button" onClick={logout}>Return to admin sign in</button>}
      </section> : <>
        <div className="keep-admin-heading">
          <div>
            <h1>Admin Dashboard</h1>
            <p>Manage your customers, Keeps, orders and fulfillment.</p>
          </div>
          <div className="keep-admin-actions">
            <button type="button" onClick={() => void refresh()} disabled={!!working} className="keep-admin-button">
              <RefreshCw size={17} className={working === "refresh" ? "animate-spin" : ""} aria-hidden="true"/>{working === "refresh" ? "Refreshing…" : "Refresh"}
            </button>
            <button type="button" onClick={exportCsv} className="keep-admin-button keep-admin-button--primary"><Download size={17} aria-hidden="true"/>Export CSV</button>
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
        {error && <p role="alert" className="keep-admin-error">{error}</p>}
        <div className="keep-admin-workspace">
          <nav aria-label="Admin sections" className="keep-admin-nav">
            {navigation.map(group => <div key={group.title} className="keep-admin-nav-group">
              <p>{group.title}</p>
              {group.items.map(({ key, title, icon: Icon }) => <button key={key} type="button" aria-pressed={section === key} onClick={() => setSection(key)} className="keep-admin-nav-item">
                <Icon size={18} aria-hidden="true"/><span>{title}</span>
                {key === "support" && <span className="keep-admin-nav-count" aria-label={openTickets + " open cases"}>{openTickets}</span>}
                {section === key && <ChevronRight size={15} aria-hidden="true" className="keep-admin-nav-arrow"/>}
              </button>)}
            </div>)}
          </nav>
          <div className="keep-admin-mobile-nav">
            <label htmlFor="keep-admin-section">Workspace</label>
            <div className="keep-admin-select-wrap"><CurrentIcon size={19} aria-hidden="true"/><select id="keep-admin-section" value={section} onChange={e => setSection(e.target.value as AdminSection)}>
              {navigation.map(group => <optgroup key={group.title} label={group.title}>{group.items.map(item => <option key={item.key} value={item.key}>{item.title}{item.key === "support" ? " (" + openTickets + ")" : ""}</option>)}</optgroup>)}
            </select><ChevronDown size={17} aria-hidden="true"/></div>
          </div>
          <div className="keep-admin-content">
            {section === "orders" ? <section aria-labelledby="keep-admin-orders-title" className="keep-admin-section">
              <div className="keep-admin-section-heading">
                <span className="keep-admin-icon"><ShoppingBag size={21} aria-hidden="true"/></span>
                <div><h2 id="keep-admin-orders-title">Orders</h2><p>Review purchases and manage card fulfillment.</p></div>
              </div>
              <KeepAdminEngravingTest/>
              <label className="keep-admin-search"><span className="sr-only">Find an order</span><Search size={18} aria-hidden="true"/><input className={control} placeholder="Order number, email, recipient…" value={orderSearch} onChange={e => setOrderSearch(e.target.value)}/></label>
              {queue.length === 0 ? <AdminEmpty icon={PackageCheck} title="No orders yet" description="Verified paid purchases appear here after checkout verification."/> :
                visibleOrders.length === 0 ? <AdminEmpty icon={Search} title="No matching orders" description="Try another order number, email, or recipient."/> :
                visibleOrders.map(row => { const purchase = purchases.find(p => p.id === row.purchase_id); return <OrderCard key={row.purchase_id + ":" + row.updated_at} row={row} purchase={purchase} keepToken={purchase?.keep_id ? tokens[purchase.keep_id] : undefined} saving={working === row.purchase_id} onPatch={patchOrder} verifiedSession={verifiedSession}/>; })}
              {purchases.filter(p => !queue.some(q => q.purchase_id === p.id)).map(p => <article key={p.id} className="keep-admin-panel keep-admin-purchase"><strong>{p.purchaser_email}</strong><p>{p.status} · {p.package_tier ?? "Package pending"} · fulfillment not created</p></article>)}
            </section> : section === "support" ? <section aria-labelledby="keep-admin-support-title" className="keep-admin-section">
              <div className="keep-admin-section-heading">
                <span className="keep-admin-icon"><Headphones size={21} aria-hidden="true"/></span>
                <div><h2 id="keep-admin-support-title">Support</h2><p>Review customer reports and resolve open cases.</p></div>
              </div>
              {tickets.length === 0 ? <AdminEmpty icon={CheckCircle2} title="No support cases" description="Customer reports will appear here for review."/> : tickets.map(t => <SupportCase key={t.id} ticket={t} saving={working === t.id} onPatch={patchTicket}/>)}
            </section> : section === "delivery" ? <div className="keep-admin-section">{session && <KeepDeliveryAdmin key={session.user.id + ":" + directoryRefresh} accountId={session.user.id}/>}</div> : <KeepAdminDirectory key={section} section={section} refresh={directoryRefresh}/>}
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

function SupportCase({ticket,saving,onPatch}: {ticket:SupportTicket;saving:boolean;onPatch:(id:string,changes:Partial<SupportTicket>)=>Promise<void>}) {
  const [notes,setNotes]=useState(ticket.admin_notes);
  return <article className="keep-admin-panel keep-admin-order">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-2xl">{ticket.subject}</h2><span className="text-xs text-[#7F705F]">{new Date(ticket.created_at).toLocaleDateString()}</span></div>
    <p className="mt-3 whitespace-pre-wrap text-sm leading-6">{ticket.description}</p>
    <div className="mt-4 flex flex-wrap items-end gap-4">
      <label className={label}>Status
        <select value={ticket.status} disabled={saving} onChange={e=>void onPatch(ticket.id,{status:e.target.value as SupportTicket["status"]})} className={control+" mt-2"}><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option></select>
      </label>
      <label className={label}>Priority
        <select value={ticket.priority} disabled={saving} onChange={e=>void onPatch(ticket.id,{priority:e.target.value as SupportTicket["priority"]})} className={control+" mt-2"}><option value="normal">Normal</option><option value="urgent">Urgent</option></select>
      </label>
    </div>
    <label className={label+" mt-4 block"}>Resolution notes (visible to the customer)
      <textarea rows={2} value={notes} onChange={e=>setNotes(e.target.value)} className={control+" mt-2 normal-case tracking-normal"} />
    </label>
    <button className="keep-admin-button keep-admin-button--primary mt-3" disabled={saving} onClick={()=>void onPatch(ticket.id,{admin_notes:notes})}>Save notes</button>
  </article>;
}
