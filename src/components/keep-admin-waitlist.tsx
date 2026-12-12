import { useEffect, useState } from "react";
import { ClipboardList, RefreshCw } from "lucide-react";
import { keepCommerceRequest } from "@/lib/keep-commerce-client";
import type { KeepSession } from "@/lib/keep-cloud";

const pageSize = 50;
const waitlistPath = "/rest/v1/rpc/keep_admin_waitlist_list";
const dateFormat = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

type WaitlistEntry = {
  email: string;
  subscribed_at: string;
  unsubscribed_at: string | null;
  launch_notified_at: string | null;
};
type Page = { total: number; rows: WaitlistEntry[] };

function displayDate(value: string): string {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? dateFormat.format(date) : "—";
}

export function KeepAdminWaitlist({ verifiedSession, refresh }: {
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
        const result = await keepCommerceRequest<Page>(waitlistPath, session, {
          method: "POST",
          cache: "no-store",
          signal: abort.signal,
          body: JSON.stringify({ p_limit: pageSize, p_offset: offset }),
        });
        if (!current) return;
        if (!result || !Number.isSafeInteger(result.total) || result.total < 0 || !Array.isArray(result.rows)) {
          throw new Error("Invalid waitlist response");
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

  return <section aria-labelledby="keep-admin-waitlist-title" className="keep-admin-section">
    <div className="keep-admin-section-heading">
      <span className="keep-admin-icon"><ClipboardList size={21} aria-hidden="true"/></span>
      <div><h2 id="keep-admin-waitlist-title">Waitlist</h2><p>Opt-in signups for Keep’s launch. Only administrators can see this list.</p></div>
    </div>
    <div className="keep-admin-ship-bar">
      <div aria-live="polite">
        <strong>{page ? `${page.total.toLocaleString()} total ${page.total === 1 ? "signup" : "signups"}` : "Waitlist signups"}</strong>
        <p className="text-xs">{page ? "Includes people who later unsubscribed. Dates are shown in UTC." : "The count appears once the waitlist is loaded."}</p>
      </div>
      <button type="button" className="keep-admin-button" disabled={busy} onClick={() => setRevision(old => old + 1)}>
        <RefreshCw size={16} aria-hidden="true"/> Refresh waitlist
      </button>
    </div>
    {busy && <p role="status">Loading waitlist…</p>}
    {failed && <p className="keep-admin-error" role="alert">Could not load the waitlist. Try refreshing.</p>}
    {!busy && !failed && page?.total === 0 && <div className="keep-admin-panel keep-admin-empty">
      <span className="keep-admin-icon"><ClipboardList size={25} aria-hidden="true"/></span>
      <h3>No signups yet</h3><p>New signups will appear here.</p>
    </div>}
    {!busy && !failed && page && page.rows.length > 0 && <div className="keep-admin-panel keep-admin-waitlist-table">
      <table>
        <caption className="sr-only">Keep launch waitlist signups</caption>
        <thead><tr><th scope="col">Email</th><th scope="col">Signed up</th><th scope="col">Status</th></tr></thead>
        <tbody>{page.rows.map(entry => {
          const status = entry.unsubscribed_at ? "Unsubscribed" : entry.launch_notified_at ? "Launch email sent" : "On waitlist";
          const statusDate = entry.unsubscribed_at ?? entry.launch_notified_at;
          return <tr key={entry.email}>
            <td>{entry.email}</td>
            <td><time dateTime={entry.subscribed_at}>{displayDate(entry.subscribed_at)}</time></td>
            <td>{status}{statusDate && <time className="keep-admin-waitlist-status-date" dateTime={statusDate}>{displayDate(statusDate)}</time>}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
    {page && page.total > pageSize && <nav aria-label="Waitlist pages" className="keep-admin-waitlist-pagination">
      <button type="button" className="keep-admin-button" disabled={busy || offset === 0} onClick={() => setOffset(old => Math.max(0, old - pageSize))}>Previous</button>
      <span>Page {Math.floor(offset / pageSize) + 1} of {Math.ceil(page.total / pageSize)}</span>
      <button type="button" className="keep-admin-button" disabled={busy || offset + pageSize >= page.total} onClick={() => setOffset(old => old + pageSize)}>Next</button>
    </nav>}
  </section>;
}
