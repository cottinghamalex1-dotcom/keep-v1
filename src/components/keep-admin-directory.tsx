import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Database, ExternalLink, Search } from "lucide-react";
import { listAdminDirectory, type AdminDirectorySection, type AdminDirectoryPage } from "@/lib/keep-commerce-client";
import { KeepAdminPublishedEngraving } from "@/components/keep-admin-engraving";
import type { KeepSession } from "@/lib/keep-cloud";
import { viewingLink } from "@/lib/keep-publish";

type Column = [key: string, label: string];
export const directorySections: { key: AdminDirectorySection; title: string; description: string; columns: Column[] }[] = [
  { key: "customers", title: "Customers", description: "Registered accounts, verified email status and Keep counts.", columns: [["name","Name"],["email","Email"],["verified","Verified"],["keeps","Keeps"],["joined_at","Joined"],["last_sign_in_at","Last sign in"],["id","Account ID"]] },
  { key: "keeps", title: "Keeps", description: "Published and unfinished Keeps. Viewing links are private; only share with permission.", columns: [["recipient_name","Recipient"],["occasion","Occasion"],["status","Status"],["contributors","Contributors"],["engraving","Engraving"],["published_at","Published"],["updated_at","Updated"],["viewing_token","Experience"],["id","Keep ID"],["owner_id","Owner ID"]] },
  { key: "drafts", title: "Drafts", description: "Creation progress and recently saved drafts, without exposing private interview text.", columns: [["recipient_name","Recipient"],["stage","Stage"],["updated_at","Last saved"],["owner_id","Owner ID"],["id","Draft ID"]] },
  { key: "contributors", title: "Contributors", description: "Track remote creative submissions, approval and recorded or uploaded contributions.", columns: [["contributor_name","Contributor"],["recipient_name","Recipient"],["story_status","Story"],["script_review_required","Review required"],["script_approved_at","Approved"],["recordings","Recordings"],["media","Media"],["expires_at","Expires"],["keep_id","Keep ID"]] },
  { key: "cards", title: "NFC cards", description: "Physical card registry and linked Keep ownership.", columns: [["card_code","Card code"],["recipient_label","Recipient"],["status","Status"],["keep_id","Keep ID"],["creator_id","Creator ID"],["recipient_id","Recipient ID"],["updated_at","Updated"]] },
  { key: "renders", title: "Film renders", description: "Rendering queue, provider, status and errors requiring diagnosis.", columns: [["status","Status"],["provider","Provider"],["expected_duration_seconds","Duration (s)"],["has_error","Needs attention"],["updated_at","Updated"],["keep_id","Keep ID"],["id","Job ID"]] },
  { key: "media", title: "Media", description: "Asset inventory and metadata; files stay in private storage.", columns: [["kind","Type"],["mime_type","Format"],["duration_seconds","Duration (s)"],["created_at","Uploaded"],["keep_id","Keep ID"],["id","Asset ID"]] },
  { key: "interviews", title: "Interviews", description: "Interview completion activity, answer counts and duration.", columns: [["keep_id","Keep ID"],["owner_id","Owner ID"],["answers","Answers"],["total_seconds","Duration (s)"],["updated_at","Updated"]] },
  { key: "activity", title: "Gift activity", description: "First experiences, deliveries and notification status.", columns: [["keep_id","Keep ID"],["first_experienced_at","First experience"],["delivered_at","Delivered"],["email_state","Email status"],["email_sent_at","Email sent"],["purchase_id","Order ID"]] },
];

function formatValue(key: string, value: string | number | boolean | null | undefined) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (key.endsWith("_at") && typeof value === "string") {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date.toLocaleString();
  }
  return String(value);
}

export function KeepAdminDirectory({ section, refresh, verifiedSession }: { section: AdminDirectorySection; refresh: number; verifiedSession: () => Promise<KeepSession> }) {
  const definition = directorySections.find(d => d.key === section)!;
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<AdminDirectoryPage | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(""); setData(null);
    void listAdminDirectory(section, offset, search).then(result => {
      if (active) setData(result);
    }).catch(e => { if (active) setError(e instanceof Error ? e.message : "Unable to load records."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [section, offset, search, refresh]);
  return <section className="keep-admin-section" aria-labelledby="admin-directory-title">
    <header className="keep-admin-section-heading"><span className="keep-admin-icon"><Database size={21} aria-hidden="true"/></span><div><h2 id="admin-directory-title">{definition.title}</h2><p>{definition.description}</p></div></header>
    <form className="keep-admin-directory-search" onSubmit={e => { e.preventDefault(); setOffset(0); setSearch(query.trim()); }}>
      <label className="keep-admin-search"><Search aria-hidden="true" size={18}/><input className="keep-admin-field" aria-label={"Search " + definition.title.toLowerCase()} placeholder="Search records…" value={query} maxLength={160} onChange={e => setQuery(e.target.value)}/></label>
      <button className="keep-admin-button keep-admin-button--primary">Search</button>
      {search && <button type="button" className="keep-admin-button" onClick={() => {setQuery("");setSearch("");setOffset(0);}}>Clear</button>}
    </form>
    {loading && <p role="status" className="keep-admin-panel text-sm">Loading records…</p>}
    {error && <p role="alert" className="keep-admin-error">{error}</p>}
    {data && <><p role="status" className="keep-admin-record-count">{data.total.toLocaleString()} matching records</p>
      {data.rows.length === 0 ? <div className="keep-admin-empty keep-admin-panel"><span className="keep-admin-icon"><Database size={25} aria-hidden="true"/></span><h3>No records found</h3><p>New records will appear here automatically.</p></div> :
        <div className="keep-admin-table-wrap"><table className="keep-admin-table"><thead><tr>{definition.columns.map(([key,label]) => <th scope="col" key={key} className="whitespace-nowrap px-4 py-3 font-medium">{label}</th>)}</tr></thead>
          <tbody>{data.rows.map((row,index) => (
            <tr key={String(row["id"] ?? row["keep_id"] ?? index) + index}>
              {definition.columns.map(([key]) => (
                <td key={key} className="max-w-72 whitespace-nowrap px-4 py-3">
                  {key === "engraving" && section === "keeps" ? (
                    row["status"] === "ready" && typeof row["published_at"] === "string" && typeof row["id"] === "string"
                      ? <KeepAdminPublishedEngraving key={row["id"] + ":" + row["published_at"]} keepId={row["id"]} recipient={String(row["recipient_name"] ?? "Keep")} verifiedSession={verifiedSession}/>
                      : <span className="text-xs text-[#716457]">Available once published</span>
                  ) : key === "viewing_token" && typeof row[key] === "string" && row[key] ? (
                    <a href={viewingLink(row[key])} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline">Open Keep <ExternalLink className="size-3"/></a>
                  ) : formatValue(key,row[key])}
                </td>
              ))}
            </tr>
          ))}</tbody></table></div>}
      <div className="flex items-center justify-between gap-4 text-xs text-[#716457]"><span>{data.total ? offset + 1 : 0}–{Math.min(offset+data.rows.length,data.total)} of {data.total}</span><div className="flex gap-2"><button aria-label="Previous page" disabled={!offset} onClick={() => setOffset(n=>Math.max(0,n-50))} className="keep-admin-button keep-admin-page-button"><ChevronLeft className="size-4"/></button><button aria-label="Next page" disabled={offset+50>=data.total} onClick={() => setOffset(n=>n+50)} className="keep-admin-button keep-admin-page-button"><ChevronRight className="size-4"/></button></div></div>
    </>}
  </section>;
}
