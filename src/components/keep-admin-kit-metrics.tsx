import { useEffect, useState, type FormEvent } from "react";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { keepCommerceRequest } from "@/lib/keep-commerce-client";
import type { KeepSession } from "@/lib/keep-cloud";
import { isKitMetricId, kitMetricParams, kitMetricPageSize, kitSections, showKitMetricDuration, type KitMetricFilter, type KitMetricOrder, type KitMetricsReport } from "@/lib/keep-admin-kit-metrics";

const formatCount = (value: number) => Number.isFinite(value) ? new Intl.NumberFormat().format(value) : "—";
function formatDate(value: string | null) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.valueOf()) ? new Intl.DateTimeFormat(undefined, {dateStyle:"medium",timeStyle:"short"}).format(date) : "—";
}
const filterLabels = {purchase:"Order ID",customer:"Customer ID",keep:"Keep ID"} as const;
const tierLabels: Record<string,string> = {basic:"Personal",personal:"Personal",signature:"Signature",family:"Family",deluxe:"Family"};

function MetricRow({order,onFilter}:{order:KitMetricOrder;onFilter:(filter:KitMetricFilter)=>void}) {
  const ids = { purchase:order.purchase_id, customer:order.customer_id, keep:order.keep_id };
  return <article className="keep-admin-panel px-4 py-4">
    <h3 className="font-semibold">{order.package_tier ? (tierLabels[order.package_tier] ?? "Keep") : "Keep"} order</h3>
    <dl className="grid gap-2 mt-2 text-sm sm:grid-cols-3">
      {(Object.keys(ids) as Array<keyof typeof ids>).map(kind => {
        const id=ids[kind];
        return <div key={kind} className="min-w-0"><dt className="text-muted-foreground">{filterLabels[kind]}</dt><dd className="break-all">{id && isKitMetricId(id) ? <button type="button" className="text-left underline underline-offset-2" onClick={()=>onFilter({kind,id})} aria-label={`Filter by ${filterLabels[kind]} ${id}`}>{id}</button> : "—"}</dd></div>;
      })}
      <div><dt className="text-muted-foreground">Paid</dt><dd>{formatDate(order.paid_at)}</dd></div>
      <div><dt className="text-muted-foreground">Creation started</dt><dd>{formatDate(order.started_at)}</dd></div>
      <div><dt className="text-muted-foreground">Submitted for production</dt><dd>{formatDate(order.submitted_at)}</dd></div>
      <div><dt className="text-muted-foreground">Purchase to start</dt><dd>{showKitMetricDuration(order.purchase_to_start_seconds)}</dd></div>
      <div><dt className="text-muted-foreground">Start to submission</dt><dd>{showKitMetricDuration(order.start_to_submission_seconds)}</dd></div>
      <div><dt className="text-muted-foreground">Support tickets</dt><dd>{formatCount(order.support_tickets)}</dd></div>
      <div><dt className="text-muted-foreground">Kit downloads</dt><dd>{formatCount(order.kit_downloads)}</dd></div>
      <div><dt className="text-muted-foreground">Kit section links opened</dt><dd>{formatCount(order.kit_section_opens)}</dd></div>
    </dl>
    {order.kit_sections && (Object.entries(kitSections) as [keyof typeof kitSections,string][]).some(([key])=>(order.kit_sections?.[key] ?? 0)>0) &&
      <dl className="grid gap-2 mt-4 text-sm sm:grid-cols-2">{(Object.entries(kitSections) as [keyof typeof kitSections,string][]).map(([key,label])=><div key={key}><dt className="text-muted-foreground">{label}</dt><dd>{formatCount(order.kit_sections?.[key] ?? 0)}</dd></div>)}</dl>}
  </article>;
}

export function KeepAdminKitMetrics({verifiedSession,refresh}:{verifiedSession:()=>Promise<KeepSession>; refresh:number}) {
  const [kind,setKind]=useState<KitMetricFilter["kind"]>("purchase");
  const [id,setId]=useState("");
  const [filter,setFilter]=useState<KitMetricFilter|null>(null);
  const [offset,setOffset]=useState(0);
  const [reload,setReload]=useState(0);
  const [result,setResult]=useState<{requestKey:string; report:KitMetricsReport}|null>(null);
  const [problem,setProblem]=useState<{requestKey:string}|null>(null);
  const [inputError,setInputError]=useState("");
  const requestKey=JSON.stringify([filter,offset,reload,refresh]);
  const report=result?.requestKey===requestKey ? result.report : null;
  const failed=problem?.requestKey===requestKey;
  useEffect(()=>{
    const abort=new AbortController();
    void (async()=>{
      try {
        const current=await verifiedSession();
        if (abort.signal.aborted) return;
        const body=JSON.stringify(kitMetricParams(filter,offset));
        const payload=await keepCommerceRequest<KitMetricsReport>("/rest/v1/rpc/keep_admin_creation_kit_metrics",current,{method:"POST",body,cache:"no-store",signal:abort.signal});
        if (!payload?.totals || !Array.isArray(payload?.orders) || !payload?.sections) throw new Error("Unexpected report");
        if (!abort.signal.aborted) {
          setProblem(null);
          setResult({requestKey,report:payload});
        }
      } catch {
        if (!abort.signal.aborted) setProblem({requestKey});
      }
    })();
    return()=>abort.abort();
    // verifiedSession is re-created by the parent; requestKey covers each user-initiated update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[requestKey]);
  const apply=(next:KitMetricFilter)=>{
    setId(next.id);setKind(next.kind);setInputError("");setOffset(0);setFilter(next);
  };
  const submit=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if (!isKitMetricId(id.trim())) {setInputError("Enter a full order, customer, or Keep ID.");return;}
    apply({kind,id:id.trim()});
  };
  const t=report?.totals;
  const metrics=t ? [
    ["Paid orders",formatCount(t.paid_orders)],["Orders paid since tracking began",formatCount(t.instrumented_paid_orders)],["Creation starts recorded",formatCount(t.started_orders)],["Submissions recorded",formatCount(t.submitted_orders)],["Start and submission both recorded",formatCount(t.instrumented_submitted_orders)],
    ["Average purchase to start",showKitMetricDuration(t.avg_purchase_to_start_seconds)],["Average start to submission",showKitMetricDuration(t.avg_start_to_submission_seconds)],
    ["Kit downloads",formatCount(t.kit_downloads)],["Orders with a Kit download",formatCount(t.orders_with_kit_downloads)],["Kit section links opened",formatCount(t.kit_section_opens)],["Order-linked support tickets",formatCount(t.support_tickets)],
    ...(typeof t.customer_only_support_tickets==="number"&&(!filter||filter.kind==="customer") ? [["Customer-linked support tickets without an order or Keep",formatCount(t.customer_only_support_tickets)]] : []),
  ] : [];
  return <section aria-labelledby="keep-admin-kit-metrics-title" className="keep-admin-section">
    <div className="keep-admin-section-heading">
      <div><h2 id="keep-admin-kit-metrics-title" className="font-display text-3xl">Creation metrics</h2><p className="text-sm text-muted-foreground">See where customers start, where they finish, and how they use the optional Creation Kit.</p></div>
      <button type="button" className="keep-admin-button" onClick={()=>setReload(n=>n+1)}><RefreshCw size={16} aria-hidden="true"/> Refresh</button>
    </div>
    <form onSubmit={submit} className="keep-admin-panel my-4 p-4 flex flex-wrap gap-3 items-end" aria-label="Filter creation metrics">
      <div><label className="keep-admin-field-label" htmlFor="kit-metric-kind">Filter by</label>
        <select className="keep-admin-field" id="kit-metric-kind" value={kind} onChange={e=>{setKind(e.target.value as KitMetricFilter["kind"]);setInputError("");}}>
          <option value="purchase">Order</option><option value="customer">Customer</option><option value="keep">Keep</option>
        </select>
      </div>
      <div className="grow"><label htmlFor="kit-metric-id" className="keep-admin-field-label">{filterLabels[kind]}</label>
        <input id="kit-metric-id" value={id} autoComplete="off" spellCheck={false} className="keep-admin-field" maxLength={36} aria-invalid={!!inputError} aria-describedby={inputError ? "kit-metric-filter-error" : undefined} onChange={e=>{setId(e.target.value);setInputError("");}}/>
      </div>
      <button type="submit" className="keep-admin-button keep-admin-button--primary">Apply filter</button>
      {filter && <button type="button" className="keep-admin-button" onClick={()=>{setFilter(null);setId("");setInputError("");setOffset(0);}}>Clear filter</button>}
      {inputError && <p className="basis-full text-sm" role="alert" id="kit-metric-filter-error">{inputError}</p>}
    </form>
    {failed ? <p role="alert" className="keep-admin-panel p-4">Creation metrics are unavailable. Try Refresh.</p>
      : !report ? <p role="status">Loading creation metrics…</p>
      : <>
        <p className="text-sm text-muted-foreground my-3">{report.coverage_started_at ? <>Activity tracking began {formatDate(report.coverage_started_at)}. Older orders may be missing activity.</> : "Activity tracking has not started."} A dash means no verified timestamp or duration. Averages use only orders with both timestamps.</p>
        <dl className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{metrics.map(([label,value])=><div key={label} className="keep-admin-panel p-3"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-xl font-semibold">{value}</dd></div>)}</dl>
        {t && <section className="keep-admin-panel mt-4 p-4" aria-labelledby="kit-metric-comparison">
          <h3 id="kit-metric-comparison" className="font-semibold">Recorded submissions by Kit use</h3>
          <p className="text-sm text-muted-foreground mt-1">An observational comparison of orders with a recorded start. It does not show whether the Kit caused a submission or whether the download happened first.</p>
          <dl className="grid gap-2 mt-3 text-sm sm:grid-cols-2">
            <div><dt>With a recorded download</dt><dd className="font-semibold">{formatCount(t.instrumented_submitted_with_download)} of {formatCount(t.instrumented_started_with_download)} submitted</dd></div>
            <div><dt>Without a recorded download</dt><dd className="font-semibold">{formatCount(t.instrumented_submitted_without_download)} of {formatCount(t.instrumented_started_without_download)} submitted</dd></div>
          </dl>
        </section>}
        <section className="keep-admin-panel mt-4 p-4" aria-labelledby="kit-metric-sections">
          <h3 id="kit-metric-sections" className="font-semibold">Kit section links</h3>
          <p className="text-sm text-muted-foreground mt-1">Counts reflect explicit section links opened, not pages read inside a downloaded PDF.</p>
          <dl className="grid gap-2 mt-3 text-sm sm:grid-cols-2">{(Object.entries(kitSections) as [keyof typeof kitSections,string][]).map(([key,label])=><div key={key}><dt>{label}</dt><dd className="font-semibold">{formatCount(report.sections[key] ?? 0)}</dd></div>)}</dl>
        </section>
        <div className="keep-admin-section-heading mt-5">
          <h3 className="font-semibold">Order activity</h3>
          {(report.orders.length>0 || offset>0) && <div className="flex flex-wrap items-center gap-2" aria-label="Order activity pages">
            <button type="button" className="keep-admin-button" disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-kitMetricPageSize))}><ChevronLeft size={16} aria-hidden="true"/> Previous</button>
            <span className="text-sm">{report.orders.length ? `${offset+1}–${offset+report.orders.length} of ${formatCount(t?.paid_orders ?? 0)}` : "No orders on this page"}</span>
            <button type="button" className="keep-admin-button" disabled={offset+report.orders.length>=(t?.paid_orders ?? 0)} onClick={()=>setOffset(offset+kitMetricPageSize)}>Next <ChevronRight size={16} aria-hidden="true"/></button>
          </div>}
        </div>
        <div className="grid gap-3 mt-2">{report.orders.length ? report.orders.map(order=><MetricRow key={order.purchase_id} order={order} onFilter={apply}/>) : <p>No paid orders match this view.</p>}</div>
      </>}
  </section>;
}
