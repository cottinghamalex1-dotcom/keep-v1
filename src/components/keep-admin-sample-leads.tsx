import { useEffect, useState } from "react";
import { ClipboardList, RefreshCw } from "lucide-react";
import { keepCommerceRequest } from "@/lib/keep-commerce-client";
import type { KeepSession } from "@/lib/keep-cloud";

const pageSize = 50;
const sampleLeadsPath = "/rest/v1/rpc/keep_admin_sample_leads_list";
const dateFormat = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

type SampleLead = {
  email: string;
  signed_up_at: string;
  source: "homepage_inline" | "site_popup";
  marketing_opt_in_recorded: boolean;
};
type Page = { total: number; rows: SampleLead[] };

function displayDate(value: string): string {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? dateFormat.format(date) : "—";
}

export function KeepAdminSampleLeads({ verifiedSession, refresh }: {
  verifiedSession: () => Promise<KeepSession>;
  refresh: number;
}) {
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState<Page | null>(null);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    const abort = new AbortController();
    setBusy(true);
    setFailed(false);
    void (async () => {
      try {
        const session = await verifiedSession();
        if (!current) return;
        const result = await keepCommerceRequest<Page>(sampleLeadsPath, session, {
          method: "POST",
          cache: "no-store",
          signal: abort.signal,
          body: JSON.stringify({ p_limit: pageSize, p_offset: offset }),
        });
        if (!current) return;
        if (!result || !Number.isSafeInteger(result.total) || result.total < 0 || !Array.isArray(result.rows)) {
          throw new Error("Invalid sample leads response");
        }
        if (offset > 0 && offset >= result.total) {
          setPage(null);
          setOffset(Math.floor(Math.max(0, result.total - 1) / pageSize) * pageSize);
        } else {
          setPage(result);
          setBusy(false);
        }
      } catch {
        if (!current) return;
        setPage(null);
        setFailed(true);
        setBusy(false);
      }
    })();
    return () => { current = false; abort.abort(); };
    // The route's verifiedSession is recreated on render; re-read only for explicit navigation or refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offset, revision, refresh]);

  return <section aria-labelledby="keep-admin-sample-leads-title" className="keep-admin-section">
    <div className="keep-admin-section-heading">
      <span className="keep-admin-icon"><ClipboardList size={21} aria-hidden="true"/></span>
      <div><h2 id="keep-admin-sample-leads-title">Sample Leads</h2><p>Free sample signups, separate from the launch waitlist. Only administrators can see this list.</p></div>
    </div>
    <div className="keep-admin-ship-bar">
      <div aria-live="polite">
        <strong>{page ? `${page.total.toLocaleString()} total ${page.total === 1 ? "signup" : "signups"}` : "Sample signups"}</strong>
        <p className="text-xs">{page ? "One entry per email. Dates shown in UTC." : "The count appears after sample leads load."}</p>
      </div>
      <button type="button" className="keep-admin-button" disabled={busy} onClick={() => setRevision(old => old + 1)}>
        <RefreshCw size={16} aria-hidden="true"/> Refresh sample leads
      </button>
    </div>
    {busy && <p role="status">Loading sample leads…</p>}
    {failed && <p className="keep-admin-error" role="alert">Could not load sample leads. Try refreshing.</p>}
    {!busy && !failed && page?.total === 0 && <div className="keep-admin-panel keep-admin-empty">
      <span className="keep-admin-icon"><ClipboardList size={25} aria-hidden="true"/></span>
      <h3>No signups yet</h3><p>Emails submitted for a free sample will appear here.</p>
    </div>}
    {!busy && !failed && page && page.rows.length > 0 && <div className="keep-admin-panel keep-admin-waitlist-table">
      <table>
        <caption className="sr-only">Keep free sample signups</caption>
        <thead><tr><th scope="col">Email</th><th scope="col">First signup (UTC)</th><th scope="col">Source</th><th scope="col">Marketing consent</th></tr></thead>
        <tbody>{page.rows.map(entry => <tr key={entry.email}>
          <td>{entry.email}</td>
          <td><time dateTime={entry.signed_up_at}>{displayDate(entry.signed_up_at)}</time></td>
          <td>{entry.source === "site_popup" ? "Site pop-up" : "Homepage form"}</td>
          <td>{entry.marketing_opt_in_recorded ? "Opt-in recorded" : "No opt-in recorded"}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    {page && page.total > pageSize && <nav aria-label="Sample lead pages" className="keep-admin-waitlist-pagination">
      <button type="button" className="keep-admin-button" disabled={busy || offset === 0} onClick={() => setOffset(old => Math.max(0, old - pageSize))}>Previous</button>
      <span>Page {Math.floor(offset / pageSize) + 1} of {Math.ceil(page.total / pageSize)}</span>
      <button type="button" className="keep-admin-button" disabled={busy || offset + pageSize >= page.total} onClick={() => setOffset(old => old + pageSize)}>Next</button>
    </nav>}
  </section>;
}
