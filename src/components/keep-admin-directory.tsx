import { useEffect, useRef, useState, type DragEvent } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Database, GripVertical, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { listAdminDirectory, type AdminDirectorySection, type AdminDirectoryPage } from "@/lib/keep-commerce-client";
import { KeepAdminLifecycle } from "@/components/keep-admin-lifecycle";
import { KeepAdminPublishedEngraving } from "@/components/keep-admin-engraving";
import type { KeepSession } from "@/lib/keep-cloud";
import { KeepAdminNfcLink } from "@/components/keep-admin-nfc-link";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

type Column = [key: string, label: string];
export const directorySections: { key: AdminDirectorySection; title: string; description: string; columns: Column[] }[] = [
  { key: "customers", title: "Customers", description: "Registered accounts, verified email status and Keep counts. Select a name or Account ID to view every linked order lifecycle.", columns: [["name","Name"],["email","Email"],["verified","Verified"],["keeps","Keeps"],["joined_at","Joined"],["last_sign_in_at","Last sign in"],["id","Account ID"]] },
  { key: "keeps", title: "Keeps", description: "Published and unfinished Keeps. Select a Keep ID or Owner ID to see the lifecycle, details and Permanent NFC Link.", columns: [["recipient_name","Recipient"],["id","Keep ID"],["owner_id","Owner ID"],["occasion","Occasion"],["status","Status"],["classification","Order classification"],["viewing_token","Permanent NFC Link"],["contributors","Contributors"],["engraving","Engraving"],["published_at","Published"],["updated_at","Updated"]] },
  { key: "drafts", title: "Drafts", description: "Creation progress and recently saved drafts, without exposing private interview text.", columns: [["recipient_name","Recipient"],["stage","Stage"],["updated_at","Last saved"],["owner_id","Owner ID"],["id","Draft ID"]] },
  { key: "contributors", title: "Contributors", description: "Track remote creative submissions, approval and recorded or uploaded contributions.", columns: [["contributor_name","Contributor"],["recipient_name","Recipient"],["story_status","Story"],["script_review_required","Review required"],["script_approved_at","Approved"],["recordings","Recordings"],["media","Media"],["expires_at","Expires"],["keep_id","Keep ID"]] },
  { key: "cards", title: "NFC cards", description: "Physical card registry and linked Keep ownership.", columns: [["card_code","Card code"],["recipient_label","Recipient"],["status","Status"],["keep_id","Keep ID"],["creator_id","Creator ID"],["recipient_id","Recipient ID"],["updated_at","Updated"]] },
  { key: "renders", title: "Film renders", description: "Rendering queue, provider, status and errors requiring diagnosis.", columns: [["status","Status"],["provider","Provider"],["expected_duration_seconds","Duration (s)"],["has_error","Needs attention"],["updated_at","Updated"],["keep_id","Keep ID"],["id","Job ID"]] },
  { key: "media", title: "Media", description: "Asset inventory and metadata; files stay in private storage.", columns: [["kind","Type"],["mime_type","Format"],["duration_seconds","Duration (s)"],["created_at","Uploaded"],["keep_id","Keep ID"],["id","Asset ID"]] },
  { key: "interviews", title: "Interviews", description: "Interview completion activity, answer counts and duration.", columns: [["keep_id","Keep ID"],["owner_id","Owner ID"],["answers","Answers"],["total_seconds","Duration (s)"],["updated_at","Updated"]] },
  { key: "activity", title: "Gift activity", description: "First experiences, deliveries and notification status.", columns: [["keep_id","Keep ID"],["first_experienced_at","First experience"],["delivered_at","Delivered"],["email_state","Email status"],["email_sent_at","Email sent"],["purchase_id","Order ID"]] },
];

// Persist only column keys, never customer records or private URLs. Scope to the admin account.
const layoutStorageKey = (accountId: string) => "keep-admin-keeps-column-order-v1:" + accountId;

function restoreColumnOrder(defaults: Column[], stored: unknown): Column[] {
  const remaining = new Map(defaults);
  const ordered: Column[] = [];
  if (Array.isArray(stored)) {
    for (const key of stored) {
      if (typeof key === "string" && remaining.has(key)) {
        ordered.push([key, remaining.get(key)!]);
        remaining.delete(key);
      }
    }
  }
  // New columns remain available, even when a layout was saved before they existed.
  return [...ordered, ...remaining.entries()];
}

function readColumnOrder(defaults: Column[], accountId: string): Column[] {
  if (!accountId || typeof window === "undefined") return defaults;
  try {
    return restoreColumnOrder(defaults, JSON.parse(localStorage.getItem(layoutStorageKey(accountId)) ?? "null"));
  } catch { return defaults; }
}

function formatValue(key: string, value: string | number | boolean | null | undefined) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (key.endsWith("_at") && typeof value === "string") {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date.toLocaleString();
  }
  return String(value);
}

type DirectoryRow = AdminDirectoryPage["rows"][number];

function KeepRecordDetails({ row, onOpenSupport, verifiedSession, refresh }: { row: DirectoryRow; onOpenSupport?: ((id:string)=>void)|undefined; verifiedSession: () => Promise<KeepSession>; refresh: number }) {
  const ownerId = typeof row.owner_id === "string" ? row.owner_id : "";
  const [owner, setOwner] = useState<DirectoryRow | null>(null);
  const [ownerState, setOwnerState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    if (!ownerId) {
      setOwnerState("missing");
      return;
    }
    setOwnerState("loading");
    setOwner(null);
    // Reuse the verified admin-only customer directory and require an exact ID match.
    void listAdminDirectory("customers", 0, ownerId).then(result => {
      if (!active) return;
      const match = result.rows.find(customer => customer.id === ownerId);
      setOwner(match ?? null);
      setOwnerState(match ? "ready" : "missing");
    }).catch(() => { if (active) setOwnerState("error"); });
    return () => { active = false; };
  }, [ownerId, attempt]);

  return <>
    <DialogTitle className="keep-admin-record-title">Keep details</DialogTitle>
    <DialogDescription className="keep-admin-record-description">
      View lifecycle progress, the linked customer account and this Keep’s Permanent NFC Link.
    </DialogDescription>
    <dl className="keep-admin-record-fields">
      <div><dt>Recipient</dt><dd>{formatValue("recipient_name", row.recipient_name)}</dd></div>
      <div><dt>Occasion</dt><dd>{formatValue("occasion", row.occasion)}</dd></div>
      <div><dt>Status</dt><dd>{formatValue("status", row.status)}</dd></div>
      <div><dt>Keep ID</dt><dd>{formatValue("id", row.id)}</dd></div>
      <div><dt>Owner ID</dt><dd>{formatValue("owner_id", row.owner_id)}</dd></div>
    </dl>
    <KeepAdminLifecycle kind="keep" id={String(row.id)} verifiedSession={verifiedSession} refresh={refresh}/>
    <div className="keep-admin-record-block">
      <h3>Keep owner</h3>
      {ownerState === "loading" && <p role="status">Loading owner details…</p>}
      {ownerState === "ready" && owner && <><p><strong>{owner.name || "Name not provided"}</strong></p><p>{formatValue("email", owner.email)}</p></>}
      {ownerState === "missing" && <p>No matching customer account was found.</p>}
      {ownerState === "error" && <><p role="alert">Could not load the owner details.</p><button type="button" className="keep-admin-button" onClick={() => setAttempt(n => n + 1)}>Try again</button></>}
    </div>
    {onOpenSupport&&<div className="keep-admin-record-block"><h3>Support conversations</h3><button type="button" className="keep-admin-button" onClick={()=>onOpenSupport(String(row["id"]))}>Open Support inbox for this Keep</button></div>}
    <div className="keep-admin-record-block">
      <h3>Permanent NFC Link</h3>
      <KeepAdminNfcLink token={row.status === "ready" && typeof row.viewing_token === "string" ? row.viewing_token : null}/>
    </div>
  </>;
}

export function KeepAdminDirectory({ section, refresh, verifiedSession, accountId, onOpenSupport, initialKeepId }: { section: AdminDirectorySection; refresh: number; verifiedSession: () => Promise<KeepSession>; accountId: string; initialKeepId?: string; onOpenSupport?: ((id:string)=>void)|undefined }) {
  const definition = directorySections.find(d => d.key === section)!;
  const customizable = section === "keeps";
  const [columns, setColumns] = useState<Column[]>(() => customizable ? readColumnOrder(definition.columns, accountId) : definition.columns);
  const [layoutOpen, setLayoutOpen] = useState(false);
  const [layoutStatus, setLayoutStatus] = useState("");
  const [draggedColumn, setDraggedColumn] = useState<string | null>(null);
  const [dropColumn, setDropColumn] = useState<string | null>(null);
  const orderedColumns = customizable ? columns : definition.columns;

  function saveLayout(next: Column[]) {
    setColumns(next);
    try {
      if (!accountId) throw new Error("No administrator account");
      localStorage.setItem(layoutStorageKey(accountId), JSON.stringify(next.map(([key]) => key)));
      setLayoutStatus("Layout saved on this device.");
    } catch {
      setLayoutStatus("Layout updated for this session. Browser storage is unavailable.");
    }
  }

  function moveColumn(key: string, target: number) {
    const index = orderedColumns.findIndex(([columnKey]) => columnKey === key);
    if (index < 0 || target < 0 || target >= orderedColumns.length || index === target) return;
    const next = [...orderedColumns];
    const [column] = next.splice(index, 1);
    next.splice(target, 0, column);
    saveLayout(next);
  }

  function beginColumnDrag(event: DragEvent<HTMLElement>, key: string) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", key);
    setDraggedColumn(key);
  }

  function endColumnDrag() {
    setDraggedColumn(null);
    setDropColumn(null);
  }

  function overColumn(event: DragEvent<HTMLElement>, key: string) {
    if (!draggedColumn) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDropColumn(key);
  }

  function dropOnColumn(event: DragEvent<HTMLElement>, index: number) {
    if (!draggedColumn) return;
    event.preventDefault();
    moveColumn(draggedColumn, index);
    endColumnDrag();
  }

  const [query, setQuery] = useState(initialKeepId ?? "");
  const [search, setSearch] = useState(initialKeepId ?? "");
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<AdminDirectoryPage | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedKeep, setSelectedKeep] = useState<DirectoryRow | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<DirectoryRow | null>(null);
  const pendingKeepId = useRef(initialKeepId);
  const detailTrigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(""); setData(null); setSelectedKeep(null); setSelectedCustomer(null);
    void listAdminDirectory(section, offset, search).then(result => {
      if (!active) return;
      setData(result);
      if (section === "keeps" && pendingKeepId.current && search === pendingKeepId.current) {
        const exact = result.rows.find(row => row.id === pendingKeepId.current);
        pendingKeepId.current = undefined;
        if (exact) setSelectedKeep(exact);
        else setError("No matching Keep is available to this admin.");
      }
    }).catch(e => { if (active) setError(e instanceof Error ? e.message : "Unable to load records."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [section, offset, search, refresh]);
  function openLinkedKeep(keepId: string, trigger: HTMLButtonElement) {
    detailTrigger.current = trigger;
    setError("");
    void listAdminDirectory("keeps", 0, keepId).then(result => {
      if (!trigger.isConnected) return;
      const exact = result.rows.find(row => row.id === keepId);
      if (exact) setSelectedKeep(exact);
      else setError("This card is not linked to an available Keep.");
    }).catch(() => {
      if (trigger.isConnected) setError("Could not load the linked Keep. Try again.");
    });
  }
  return <section className="keep-admin-section" aria-labelledby="admin-directory-title">
    <Dialog open={selectedKeep !== null || selectedCustomer !== null} onOpenChange={open => { if (!open) {setSelectedKeep(null);setSelectedCustomer(null);} }}>
      <DialogContent className="keep-admin-record-dialog" onCloseAutoFocus={event => { event.preventDefault(); detailTrigger.current?.focus(); }}>
        {selectedKeep && <KeepRecordDetails key={String(selectedKeep.id)} row={selectedKeep} onOpenSupport={onOpenSupport} verifiedSession={verifiedSession} refresh={refresh}/>}
        {selectedCustomer && <><DialogTitle className="keep-admin-record-title">Customer details</DialogTitle><DialogDescription className="keep-admin-record-description">All linked orders and Keeps for this customer.</DialogDescription><div className="keep-admin-record-block"><h3>{String(selectedCustomer.name || "Name not provided")}</h3><p>{String(selectedCustomer.email || "Email not provided")}</p></div><KeepAdminLifecycle key={String(selectedCustomer.id)} kind="customer" id={String(selectedCustomer.id)} verifiedSession={verifiedSession} refresh={refresh}/></>}
      </DialogContent>
    </Dialog>
    <header className="keep-admin-section-heading"><span className="keep-admin-icon"><Database size={21} aria-hidden="true"/></span><div><h2 id="admin-directory-title">{definition.title}</h2><p>{definition.description}</p></div></header>
    <form className="keep-admin-directory-search" onSubmit={e => { e.preventDefault(); setOffset(0); setSearch(query.trim()); }}>
      <label className="keep-admin-search"><Search aria-hidden="true" size={18}/><input className="keep-admin-field" aria-label={"Search " + definition.title.toLowerCase()} placeholder="Search records…" value={query} maxLength={160} onChange={e => setQuery(e.target.value)}/></label>
      <button className="keep-admin-button keep-admin-button--primary">Search</button>
      {search && <button type="button" className="keep-admin-button" onClick={() => {setQuery("");setSearch("");setOffset(0);}}>Clear</button>}
      {customizable && <button type="button" className="keep-admin-button" aria-expanded={layoutOpen} aria-controls="keep-admin-column-layout" onClick={() => setLayoutOpen(open => !open)}><SlidersHorizontal size={16} aria-hidden="true"/> Customize columns</button>}
    </form>
    {customizable && layoutOpen && <section id="keep-admin-column-layout" className="keep-admin-panel keep-admin-column-layout" aria-labelledby="keep-admin-column-title">
      <div className="keep-admin-column-heading">
        <div><h3 id="keep-admin-column-title">Column layout</h3><p>Change the order of your spreadsheet. Drag a column or use the arrows. The top item appears farthest left.</p></div>
        <button type="button" className="keep-admin-button" onClick={() => saveLayout(definition.columns)}><RotateCcw size={14} aria-hidden="true"/> Reset to default</button>
      </div>
      <ol className="keep-admin-column-list">
        {orderedColumns.map(([key,label], index) => <li key={key} data-drop-target={dropColumn === key && draggedColumn !== key} data-dragging={draggedColumn === key}
          onDragOver={event => overColumn(event, key)} onDrop={event => dropOnColumn(event, index)}>
          <span className="keep-admin-column-grip" draggable onDragStart={event => beginColumnDrag(event,key)} onDragEnd={endColumnDrag} title={"Drag " + label}><GripVertical size={18} aria-hidden="true"/></span>
          <span className="keep-admin-column-number" aria-hidden="true">{index + 1}</span>
          <span className="keep-admin-column-name">{label === "Engraving" ? "Engraving / SVG" : label}</span>
          <button type="button" className="keep-admin-column-arrow" aria-label={"Move " + label + " left"} title="Move left" disabled={index === 0} onClick={() => moveColumn(key,index-1)}><ArrowUp size={17} aria-hidden="true"/></button>
          <button type="button" className="keep-admin-column-arrow" aria-label={"Move " + label + " right"} title="Move right" disabled={index === orderedColumns.length - 1} onClick={() => moveColumn(key,index+1)}><ArrowDown size={17} aria-hidden="true"/></button>
        </li>)}
      </ol>
      <div className="keep-admin-column-footer"><p>{layoutStatus || "Your layout is remembered in this browser."}</p><button type="button" className="keep-admin-button keep-admin-button--primary" onClick={() => setLayoutOpen(false)}>Done</button></div>
    </section>}
    {customizable && <p className="sr-only" role="status">{layoutStatus}</p>}
    {loading && <p role="status" className="keep-admin-panel text-sm">Loading records…</p>}
    {error && <p role="alert" className="keep-admin-error">{error}</p>}
    {data && <><p role="status" className="keep-admin-record-count">{data.total.toLocaleString()} matching records</p>
      {data.rows.length === 0 ? <div className="keep-admin-empty keep-admin-panel"><span className="keep-admin-icon"><Database size={25} aria-hidden="true"/></span><h3>No records found</h3><p>New records will appear here automatically.</p></div> :
        <div className="keep-admin-table-wrap"><table className="keep-admin-table"><thead><tr>{orderedColumns.map(([key,label], index) => <th scope="col" key={key} className="whitespace-nowrap px-4 py-3 font-medium" data-drop-target={customizable && dropColumn === key && draggedColumn !== key}
          onDragOver={customizable ? event => overColumn(event,key) : undefined} onDrop={customizable ? event => dropOnColumn(event,index) : undefined}>
          {customizable ? <span className="keep-admin-draggable-header" draggable onDragStart={event => beginColumnDrag(event,key)} onDragEnd={endColumnDrag} title={"Drag to reorder " + label}><GripVertical size={13} aria-hidden="true"/>{label}</span> : label}
        </th>)}</tr></thead>
          <tbody>{data.rows.map((row,index) => (
            <tr key={String(row["id"] ?? row["keep_id"] ?? index) + index}>
              {orderedColumns.map(([key]) => (
                <td key={key} className="max-w-72 whitespace-nowrap px-4 py-3">
                  {key === "engraving" && section === "keeps" ? (
                    row["classification"] && row["classification"] !== "Internal / legacy test"
                      ? <span className="text-xs text-[#716457]">{row["classification"]==="Production approved"?"Download approved SVG from Orders":"Await customer approval"}</span>
                      : row["status"] === "ready" && typeof row["published_at"] === "string" && typeof row["id"] === "string"
                      ? <KeepAdminPublishedEngraving key={row["id"] + ":" + row["published_at"]} keepId={row["id"]} recipient={String(row["recipient_name"] ?? "Keep")} verifiedSession={verifiedSession}/>
                      : <span className="text-xs text-[#716457]">Available once published</span>
                  ) : key === "viewing_token" && typeof row[key] === "string" && row[key] ? (
                    <button type="button" className="keep-admin-record-id" onClick={event => { detailTrigger.current = event.currentTarget; setSelectedKeep(row); }}>View NFC Link <ChevronRight size={13} aria-hidden="true"/></button>
                  ) : section === "keeps" && (key === "id" || key === "owner_id") && typeof row[key] === "string" && row[key] ? (
                    <button type="button" className="keep-admin-record-id" title={row[key]} aria-label={`View ${key === "id" ? "Keep" : "owner"} details for ${row.recipient_name || row.id}: ${row[key]}`} onClick={event => { detailTrigger.current = event.currentTarget; setSelectedKeep(row); }}>{row[key].length > 14 ? row[key].slice(0, 8) + "…" + row[key].slice(-4) : row[key]} <ChevronRight size={13} aria-hidden="true"/></button>
                  ) : section === "cards" && key === "keep_id" && typeof row.keep_id === "string" && row.keep_id ? (
                    <button type="button" className="keep-admin-record-id" onClick={event => openLinkedKeep(String(row.keep_id), event.currentTarget)}>View linked Keep / NFC Link <ChevronRight size={13} aria-hidden="true"/></button>
                  ) : section === "customers" && (key === "name" || key === "id") && typeof row.id === "string" ? (
                    <button type="button" className="keep-admin-record-id" aria-label={`View customer details for ${row.name || row.email || row.id}${key==="id"?" (Account ID)":""}`} onClick={event=>{detailTrigger.current=event.currentTarget;setSelectedCustomer(row);}}>{formatValue(key,row[key])} <ChevronRight size={13} aria-hidden="true"/></button>
                  ) : formatValue(key,row[key])}
                </td>
              ))}
            </tr>
          ))}</tbody></table></div>}
      <div className="flex items-center justify-between gap-4 text-xs text-[#716457]"><span>{data.total ? offset + 1 : 0}–{Math.min(offset+data.rows.length,data.total)} of {data.total}</span><div className="flex gap-2"><button aria-label="Previous page" disabled={!offset} onClick={() => setOffset(n=>Math.max(0,n-50))} className="keep-admin-button keep-admin-page-button"><ChevronLeft className="size-4"/></button><button aria-label="Next page" disabled={offset+50>=data.total} onClick={() => setOffset(n=>n+50)} className="keep-admin-button keep-admin-page-button"><ChevronRight className="size-4"/></button></div></div>
    </>}
  </section>;
}
