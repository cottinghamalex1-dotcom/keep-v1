import { useEffect, useState } from "react";
import { Sparkles, RefreshCw } from "lucide-react";
import { keepCommerceRequest } from "@/lib/keep-commerce-client";
import type { KeepSession } from "@/lib/keep-cloud";
import {
  repairCategoryLabel,
  repairEventLabel,
  repairStatusLabel,
  type RepairRecord,
} from "@/lib/keep-ai-repair";

type Props = {
  verifiedSession: () => Promise<KeepSession>;
  keepId?: string | undefined;
  ticketId?: string | undefined;
  onOpenTicket: (id: string) => void;
};
export function KeepAdminAiRepairs({ verifiedSession, keepId, ticketId, onOpenTicket }: Props) {
  const [rows, setRows] = useState<RepairRecord[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  useEffect(() => {
    setPage(0);
    setExpanded(null);
  }, [keepId, ticketId, filter, search]);
  useEffect(() => {
    let active = true;
    const key = search.match(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i) ? search : "";
    const queryPath = () => {
      const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
      return "/rest/v1/keep_ai_repairs?select=*&order=created_at.desc,id&limit=51&offset=" + page * 50 +
      (keepId ? "&keep_id=eq." + encodeURIComponent(keepId) : "") +
      (ticketId ? "&ticket_id=eq." + encodeURIComponent(ticketId) : "") +
      (key ? "&and=(or(keep_id.eq." + key + ",owner_id.eq." + key + ",id.eq." + key + ",ticket_id.eq." + key + "))" : "") +
      (filter === "interrupted" ? "&or=(status.eq.interrupted,and(status.eq.running,updated_at.lt." + encodeURIComponent(cutoff) + "))"
        : filter === "running" ? "&status=eq.running&updated_at.gte." + encodeURIComponent(cutoff)
        : filter !== "all" ? "&status=eq." + encodeURIComponent(filter) : "");
    };
    if (search && !key) {
      setRows([]); setMore(false); setLoading(false); setError("");
      return;
    }
    const load = async () => {
      try {
        const session = await verifiedSession();
        const result = await keepCommerceRequest<RepairRecord[]>(queryPath(), session);
        if (active) {
          setRows(result.slice(0, 50));
          setMore(result.length > 50);
          setError("");
        }
      } catch {
        if (active) setError("Repair history could not load. Try refreshing.");
      } finally {
        if (active) setLoading(false);
      }
    };
    setLoading(true);
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 10000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
    // verifiedSession is recreated by Admin render; capture it for this query.
  }, [keepId, ticketId, filter, search, refresh, page]);
  return (
    <section className="keep-admin-panel p-4 sm:p-5" aria-label="AI repair activity">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="keep-admin-icon">
            <Sparkles size={19} />
          </span>
          <div>
            <h3 className="font-semibold">AI repair activity</h3>
            <p className="text-xs text-muted-foreground">
              Automatic checks, repairs, verification and cases that need a person.
            </p>
          </div>
        </div>
        <button
          type="button"
          className="keep-admin-button"
          onClick={() => setRefresh((v) => v + 1)}
        >
          <RefreshCw size={15} /> Refresh
        </button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <select
          className="keep-admin-field"
          aria-label="AI repair status"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          {["all", "running", "checked", "repaired", "escalated", "interrupted"].map((v) => (
            <option key={v} value={v}>
              {v === "all" ? "All repair activity" : repairStatusLabel(v as RepairRecord["status"])}
            </option>
          ))}
        </select>
        {!keepId && !ticketId && (
          <input
            className="keep-admin-field min-w-0 flex-1"
            value={search}
            onChange={(e) => setSearch(e.target.value.trim())}
            aria-label="Search repair history by ID"
            placeholder="Keep, account, repair or ticket ID"
          />
        )}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-xs text-red-800">
          {error}
        </p>
      )}
      <div className="mt-3 divide-y divide-border">
        {!rows.length && (
          <p className="py-4 text-sm text-muted-foreground">
            {loading ? "Loading repairs…" : "No repair attempts match this view."}
          </p>
        )}
        {rows.map((r) => {
          const stale =
            r.status === "running" && Date.now() - Date.parse(r.updated_at) > 15 * 60 * 1000;
          return (
            <div key={r.id} className="py-3">
              <button
                type="button"
                className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
                aria-expanded={expanded === r.id}
                onClick={() => setExpanded((old) => (old === r.id ? null : r.id))}
              >
                <span>
                  <strong className="block text-sm">{repairCategoryLabel(r.category)}</strong>
                  <small className="text-xs text-muted-foreground">
                    {new Date(r.created_at).toLocaleString()} ·{" "}
                    {r.stage === "card" ? "Final touches" : r.stage === "restore" ? "File recovery" : "Editor"}
                  </small>
                </span>
                <span
                  className={
                    "rounded-full px-3 py-1 text-xs font-semibold " +
                    (r.status === "escalated"
                      ? "bg-[#f4e3d0] text-[#76502c]"
                      : r.status === "repaired"
                        ? "bg-[#e1ebdd] text-[#40573c]"
                        : "bg-[#eee7de] text-[#625448]")
                  }
                >
                  {repairStatusLabel(stale ? "interrupted" : r.status)}
                </span>
              </button>
              {expanded === r.id && (
                <div className="mt-3 space-y-2 rounded-xl bg-muted/50 p-3 text-xs">
                  <p className="break-all">
                    Keep ID: {r.keep_id} · Account ID: {r.owner_id}
                  </p>
                  <p className="break-all">Repair ID: {r.id}</p>
                  <p>Last activity: {new Date(r.updated_at).toLocaleString()}</p>
                  <p>{r.events.filter(e => e.code.startsWith("verified:")).length} verified correction(s) · {r.events.filter(e => e.code.startsWith("unresolved:")).length} remaining finding(s)</p>
                  <ol className="space-y-2 border-l border-border pl-3">
                    {r.events.map((e, i) => (
                      <li key={i}>
                        <strong>{repairEventLabel(e.code)}</strong>
                        <span className="ml-2 text-muted-foreground">
                          {new Date(e.at).toLocaleTimeString()}
                        </span>
                      </li>
                    ))}
                  </ol>
                  {stale && <p>Customer session stopped reporting activity; no verified result.</p>}
                  {r.ticket_id && (
                    <button
                      type="button"
                      className="keep-admin-button"
                      onClick={() => onOpenTicket(r.ticket_id!)}
                    >
                      Open linked support case
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          className="keep-admin-button"
          disabled={page === 0}
          onClick={() => setPage((v) => v - 1)}
        >
          Previous
        </button>
        <span className="text-xs text-muted-foreground">Page {page + 1}</span>
        <button
          type="button"
          className="keep-admin-button"
          disabled={!more}
          onClick={() => setPage((v) => v + 1)}
        >
          Next
        </button>
      </div>
    </section>
  );
}
