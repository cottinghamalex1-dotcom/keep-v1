import { useEffect, useState } from "react";
import { ArrowUpRight, Download, ExternalLink, RefreshCw, Wallet } from "lucide-react";
import { keepCommerceRequest, type Purchase, type Fulfillment } from "@/lib/keep-commerce-client";
import type { KeepSession } from "@/lib/keep-cloud";
import { financeDay, financeMoney as money, financeTotals, fulfillmentValue, monthKeys, selectPayments, type FinancePeriod, type FinanceSnapshot } from "@/lib/keep-admin-finance";

const periodOptions: {key:FinancePeriod;label:string}[]=[{key:"month",label:"This month"},{key:"last",label:"Last month"},{key:"year",label:"This year"},{key:"all",label:"All time"}];
const format=(n:number|null)=>n===null?"—":money(n);
const titleCase=(s:string)=>s.charAt(0).toUpperCase()+s.slice(1);
const monthLabel=(key:string)=>new Intl.DateTimeFormat("en-US",{month:"short",year:"2-digit",timeZone:"UTC"}).format(new Date(key+"-01T00:00:00Z"));
const csvCell=(value:unknown)=>'"'+String(value??"").replace(/^[\s]*[=+\-@]|^[\t\r\n]/,m=>"'"+m).replace(/"/g,'""')+'"';

/** A clearly labelled order-ledger view, not a substitute for Stripe reconciliation. */
function RecordedFinance({purchases,queue,error}:{purchases:Purchase[];queue:Fulfillment[];error:string}){
  const now=new Date();
  const [period,setPeriod]=useState<FinancePeriod>("month");
  const verified=purchases.filter(p=>p.stripe_checkout_session_id?.startsWith("cs_live_") && p.paid_at && Number.isFinite(Date.parse(p.paid_at)) && ["paid","reserved","approved","in_production","shipped","refunded"].includes(p.status));
  const unknown=verified.filter(p=>typeof p.stripe_total_cents!=="number"||!Number.isSafeInteger(p.stripe_total_cents)||p.stripe_total_cents<0);
  const rows=verified.filter(p=>!unknown.includes(p));
  const month=monthKeys(now,2);
  const total=(list:Purchase[])=>list.reduce((sum,p)=>sum+(p.stripe_total_cents??0),0);
  const current=rows.filter(p=>financeDay(p.paid_at!).startsWith(month[1]!));
  const selected=rows.filter(p=>{
    const day=financeDay(p.paid_at!);
    return period==="all"||(period==="month"&&day.startsWith(month[1]!))||(period==="last"&&day.startsWith(month[0]!))||(period==="year"&&day.startsWith(month[1]!.slice(0,4)));
  });
  const open=rows.filter(p=>["paid","reserved","approved","in_production"].includes(p.status)&&!queue.some(q=>q.purchase_id===p.id&&q.shipped));
  const trend=monthKeys(now).map(key=>({key,total:total(rows.filter(p=>financeDay(p.paid_at!).startsWith(key)))}));
  const max=Math.max(1,...trend.map(t=>t.total));
  return <>
    <div className="keep-admin-panel"><h3>Connect live Stripe reporting</h3><p className="keep-finance-note" role="alert">{error} Showing recorded Keep orders instead. Live checkout activity, refunds, fees, and bank payouts cannot be verified from these records.</p><a className="keep-admin-button mt-3" href="https://dashboard.stripe.com/" target="_blank" rel="noreferrer">Open Stripe dashboard <ExternalLink size={14}/></a></div>
    {unknown.length>0&&<p className="keep-admin-error">{unknown.length} recorded payment(s) have missing amounts and are excluded from money totals.</p>}
    <div className="keep-finance-hero"><div><p className="keep-finance-eyebrow">Recorded collection · all time</p><strong>{money(total(rows))}</strong><p>{verified.length} verified live order record(s) · before refunds</p></div><div><p className="keep-finance-eyebrow">Recorded orders · this month</p><strong>{money(total(current))}</strong><p>Grouped by original payment date</p></div></div>
    <div className="keep-finance-grid">
      <div className="keep-admin-panel keep-finance-stat"><p>Unpaid checkout pipeline</p><strong>—</strong><small>Live Stripe connection required</small></div>
      <div className="keep-admin-panel keep-finance-stat"><p>Recorded paid orders awaiting fulfillment</p><strong>{money(total(open))}</strong><small>{open.length} open order(s) · recorded gross, already collected</small></div>
      <div className="keep-admin-panel keep-finance-stat"><p>Live refunds & fees</p><strong>—</strong><small>Live Stripe connection required</small></div>
    </div>
    <div className="keep-admin-panel"><h3>Recorded orders over time</h3><p className="keep-finance-note">Six months by original payment date. Upgrades may be included in the original order total.</p><div className="keep-finance-bars">{trend.map(t=><div className="keep-finance-bar" key={t.key}><span>{money(t.total)}</span><div className="keep-finance-bar-track" style={{height:110}}><div className="keep-finance-bar-gross" style={{height:(t.total/max*100)+"%",background:"#8a7055"}}/></div><small>{monthLabel(t.key)}</small></div>)}</div></div>
    <div className="keep-finance-panel-title"><div><h3>Recorded sales by package</h3><p>Original payment dates · Eastern time</p></div><label><span className="sr-only">Reporting period</span><select className="keep-admin-field" value={period} onChange={e=>setPeriod(e.target.value as FinancePeriod)}>{periodOptions.map(o=><option key={o.key} value={o.key}>{o.label}</option>)}</select></label></div>
    <div className="keep-admin-panel"><ul className="keep-finance-list">{["basic","signature","deluxe","other"].map(tier=>{const group=selected.filter(p=>tier==="other"?!["basic","signature","deluxe"].includes(p.package_tier??""):p.package_tier===tier);return <li key={tier}><span>{titleCase(tier)}<small>{group.length} recorded order(s)</small></span><strong>{money(total(group))}</strong></li>;})}</ul><p className="keep-finance-note">Historical gross order totals are not adjusted for partial refunds, fees, or expenses and are not bank balances or profit.</p></div>
  </>;
}

export function KeepAdminFinance({purchases,queue,verifiedSession}:{purchases:Purchase[];queue:Fulfillment[];verifiedSession:()=>Promise<KeepSession>}){
  const [snapshot,setSnapshot]=useState<FinanceSnapshot|null>(null);
  const [error,setError]=useState("");
  const [attempt,setAttempt]=useState(0);
  const [period,setPeriod]=useState<FinancePeriod>("month");
  const [page,setPage]=useState(0);
  const [showPipeline,setShowPipeline]=useState(false);
  useEffect(()=>{
    let cancelled=false;
    setSnapshot(null);setError("");
    void (async()=>{
      try{
        const session=await verifiedSession();
        const report=await keepCommerceRequest<FinanceSnapshot>("/functions/v1/keep-admin-finance",session,{method:"POST",body:"{}",cache:"no-store"});
        if(!report||!Array.isArray(report.payments)||!Array.isArray(report.pipeline))throw new Error("Invalid financial response.");
        if(!cancelled)setSnapshot(report);
      }catch(e){if(!cancelled)setError(e instanceof Error?e.message:"Could not load financial reporting.");}
    })();
    return()=>{cancelled=true;};
    // The parent remounts this view on its explicit refresh; session verification itself is not a refresh signal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[attempt]);
  const now=snapshot?new Date(snapshot.updatedAt):new Date();
  const payments=snapshot?.mode==="live"?snapshot.payments:[];
  const pipeline=snapshot?.mode==="live"?snapshot.pipeline:[];
  const selected=selectPayments(payments,period,now);
  const totals=financeTotals(selected),all=financeTotals(payments),month=financeTotals(selectPayments(payments,"month",now));
  const previous=financeTotals(selectPayments(payments,"last",now));
  const paidPipeline=fulfillmentValue(payments,purchases,queue);
  const openAmount=pipeline.reduce((sum,p)=>sum+(p.amount??0),0);
  const unknownPipeline=pipeline.filter(p=>p.amount===null).length;
  const months=monthKeys(now).map(key=>({key,...financeTotals(payments.filter(p=>financeDay(p.paidAt).startsWith(key)))}));
  const max=Math.max(1,...months.map(m=>m.gross));
  const tiers=["basic","signature","deluxe","Upgrade","Other"].map(tier=>({tier,...financeTotals(selected.filter(p=>p.tier===tier))}));
  const sorted=[...selected].sort((a,b)=>b.paidAt.localeCompare(a.paidAt));
  const exportCsv=()=>{
    const rows=[["Payment date (Eastern)","Checkout ID","Payment ID","Type","Package","Gross USD","Refunded USD","Retained USD","Initial Stripe fee USD","Tax charged USD","Discount USD","Disputed"],...sorted.map(p=>[financeDay(p.paidAt),p.id,p.paymentId,p.kind,p.tier,(p.gross/100).toFixed(2),(p.refunds/100).toFixed(2),((p.gross-p.refunds)/100).toFixed(2),p.fee===null?"":(p.fee/100).toFixed(2),p.tax===null?"":(p.tax/100).toFixed(2),p.discount===null?"":(p.discount/100).toFixed(2),p.disputed?"Yes":"No"])];
    const url=URL.createObjectURL(new Blob(["\uFEFF",rows.map(row=>row.map(csvCell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download="keep-payments-"+period+"-"+financeDay(now)+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  return <section className="keep-admin-section keep-finance" aria-labelledby="keep-finance-title">
    <div className="keep-admin-section-heading"><span className="keep-admin-icon"><Wallet size={21}/></span><div><h2 id="keep-finance-title">Financials</h2><p>Keep’s sales, payment pipeline and business performance.</p></div></div>
    <div className="keep-finance-source"><span><span className={"keep-finance-dot "+(snapshot?.mode==="live"?"live":"")}/>{snapshot?.mode==="live"?"Live Stripe · Updated "+new Intl.DateTimeFormat("en-US",{hour:"numeric",minute:"2-digit",timeZone:"America/Detroit",timeZoneName:"short"}).format(now):error?"Recorded-order view · Stripe unavailable":snapshot?"Stripe test mode":"Connecting to Stripe…"}</span><button className="keep-admin-button" onClick={()=>setAttempt(n=>n+1)} disabled={!snapshot&&!error}><RefreshCw size={15}/> Refresh financials</button></div>
    {error?<RecordedFinance purchases={purchases} queue={queue} error={error}/>:!snapshot?<div role="status" className="keep-admin-panel">Loading verified payments and active checkouts…</div>:snapshot.mode!=="live"?<RecordedFinance purchases={purchases} queue={queue} error="Stripe is in test mode; test charges are not real money."/>:<>
      {snapshot.unresolved>0&&<p role="alert" className="keep-admin-error">{snapshot.unresolved} paid checkout(s) could not be reconciled. Payment amounts below exclude these records until Stripe supplies a verified charge.</p>}
      <div className="keep-finance-hero">
        <div><p className="keep-finance-eyebrow">All-time money collected</p><strong>{money(all.gross)}</strong><p>Actual successful payments · includes sales tax · before refunds and fees</p></div>
        <div><p className="keep-finance-eyebrow">Collected this month</p><strong>{money(month.gross)}</strong><p>{money(previous.gross)} last full month</p></div>
      </div>
      <div className="keep-finance-grid">
        <div className="keep-admin-panel keep-finance-stat"><p>Money after refunds · all time</p><strong>{money(all.retained)}</strong><small>{money(all.refunds)} refunded to date</small></div>
        <div className="keep-admin-panel keep-finance-stat"><p>Unpaid checkout pipeline</p><strong>{money(openAmount)}{unknownPipeline>0?" +":""}</strong><small>{pipeline.length} active checkout{pipeline.length===1?"":"s"} · not collected{unknownPipeline>0?" · "+unknownPipeline+" total pending":""}</small><button className="keep-finance-link" onClick={()=>setShowPipeline(b=>!b)} aria-expanded={showPipeline}>{showPipeline?"Hide":"View"} pipeline <ArrowUpRight size={14}/></button></div>
        <div className="keep-admin-panel keep-finance-stat"><p>Paid, awaiting fulfillment</p><strong>{money(paidPipeline.retained)}</strong><small>{paidPipeline.count} open purchase{paidPipeline.count===1?"":"s"} · already collected{paidPipeline.matched<paidPipeline.count?" · "+paidPipeline.matched+" matched to live payments":""}</small></div>
      </div>
      {showPipeline&&<div className="keep-admin-panel"><h3>Active unpaid checkouts</h3><p className="keep-finance-note">Checkout totals are estimates and may change with tax, discounts or selections. Expired checkouts are excluded. Retried or abandoned checkouts may never convert.</p>{pipeline.length===0?<p className="keep-finance-note">No active unpaid checkouts.</p>:<ul className="keep-finance-list">{pipeline.map(p=><li key={p.id}><span>{titleCase(p.tier)} · {p.state==="open"?"Checkout open":"Payment processing"}<small>{financeDay(p.createdAt)}</small></span><strong>{format(p.amount)}</strong></li>)}</ul>}</div>}
      <div className="keep-admin-panel keep-finance-chart"><div className="keep-finance-panel-title"><div><h3>Money collected over time</h3><p>Six months · gross payments and amount after refunds</p></div><span className="keep-finance-legend"><i/> After refunds <i/> Gross</span></div>
        {payments.length===0?<p className="keep-finance-note">Your first live payment will appear here.</p>:null}
        <div className="keep-finance-bars" aria-label="Monthly revenue">{months.map(m=><div className="keep-finance-bar" key={m.key}><span>{money(m.gross)}</span><div className="keep-finance-bar-track" style={{height:"110px"}}><div className="keep-finance-bar-gross" style={{height:(m.gross/max*100)+"%"}}><div className="keep-finance-bar-retained" style={{height:(m.gross?m.retained/m.gross*100:0)+"%"}}/></div></div><small>{monthLabel(m.key)}</small><span className="sr-only">After refunds: {money(m.retained)}</span></div>)}</div>
      </div>
      <div className="keep-finance-panel-title"><div><h3>Financial breakdown</h3><p>Choose a reporting period (Eastern time).</p></div><label><span className="sr-only">Reporting period</span><select className="keep-admin-field" value={period} onChange={e=>{setPeriod(e.target.value as FinancePeriod);setPage(0);}}>{periodOptions.map(o=><option key={o.key} value={o.key}>{o.label}</option>)}</select></label></div>
      <div className="keep-finance-grid">
        {[
          ["Gross collected",money(totals.gross),"Successful captured payments"],
          ["Refunded",money(totals.refunds),"Refunds to date on these payments"],
          ["Retained after refunds",money(totals.retained),"Includes tax · before fees"],
          ["Stripe charge fees",format(totals.fees),"Original processing fees, if available"],
          ["After refunds & charge fees",format(totals.fees===null?null:totals.retained-totals.fees),"Includes sales tax; not profit or bank payouts"],
          ["Tax charged",format(totals.tax),"Original tax collected; not revenue"],
          ["Discounts applied",format(totals.discounts),"Reduction from checkout prices"],
          ["Paid orders",String(totals.orders),"Excludes fully refunded orders"],
          ["Average order value",format(totals.average),"Base-order payments after refunds"],
          ["Upgrade payments",String(totals.upgrades),"Counted separately from new orders"],
        ].map(([title,value,note])=><div className="keep-admin-panel keep-finance-stat" key={title}><p>{title}</p><strong>{value}</strong><small>{note}</small></div>)}
      </div>
      {totals.disputes>0&&<p className="keep-admin-error">{totals.disputes} payment(s) flagged by Stripe as disputed. Review these payments in Stripe before treating retained amounts as available cash.</p>}
      <div className="keep-admin-panel"><div className="keep-finance-panel-title"><div><h3>Sales by package</h3><p>Amount after refunds · upgrades shown separately</p></div></div><ul className="keep-finance-list">{tiers.map(t=><li key={t.tier}><span>{titleCase(t.tier)}<small>{t.orders+t.upgrades} payment{t.orders+t.upgrades===1?"":"s"}</small></span><div className="keep-finance-tier"><div style={{width:(totals.retained?Math.min(100,t.retained/totals.retained*100):0)+"%"}}/></div><strong>{money(t.retained)}</strong></li>)}</ul></div>
      <div className="keep-admin-panel"><div className="keep-finance-panel-title"><div><h3>Payments</h3><p>{selected.length} transactions in this period</p></div><button className="keep-admin-button" disabled={!selected.length} onClick={exportCsv}><Download size={16}/> Download CSV</button></div>
        {sorted.length===0?<p className="keep-finance-note">No live payments in the selected period.</p>:<><div className="keep-admin-table-wrap mt-3"><table className="keep-admin-table keep-finance-table"><thead><tr><th>Date</th><th>Package</th><th>Collected</th><th>Refunded</th><th>Status</th><th>Stripe</th></tr></thead><tbody>{sorted.slice(page*20,(page+1)*20).map(p=><tr key={p.id}><td>{financeDay(p.paidAt)}</td><td>{titleCase(p.tier)}</td><td>{money(p.gross)}</td><td>{money(p.refunds)}</td><td>{p.disputed?"Disputed":p.refunds===p.gross&&p.refunds>0?"Refunded":p.refunds>0?"Partial refund":"Paid"}</td><td><a href={"https://dashboard.stripe.com/payments/"+encodeURIComponent(p.paymentId)} target="_blank" rel="noreferrer" className="keep-finance-link" aria-label={"Open Stripe payment "+p.paymentId}>Details <ExternalLink size={13}/></a></td></tr>)}</tbody></table></div>{sorted.length>20&&<div className="keep-finance-source mt-3"><button className="keep-admin-button" disabled={page===0} onClick={()=>setPage(n=>n-1)}>Previous</button><span>Page {page+1} of {Math.ceil(sorted.length/20)}</span><button className="keep-admin-button" disabled={(page+1)*20>=sorted.length} onClick={()=>setPage(n=>n+1)}>Next</button></div>}</>}
      </div>
      <div className="keep-admin-panel keep-finance-note"><h3>Understand these numbers</h3><p>Only live USD Keep checkout payments and tier upgrades are included. Payments are grouped by payment date; later refunds are attributed to the original payment, not refund date. Gross includes tax. These figures are not bank payouts or profit: shipping, packaging, card materials, labor, overhead, dispute adjustments and tax liabilities are not deducted. Use Stripe for payouts and formal reconciliation.</p><a className="keep-admin-button mt-3" href="https://dashboard.stripe.com/" target="_blank" rel="noreferrer">Open Stripe dashboard <ExternalLink size={14}/></a></div>
    </>}
  </section>;
}
