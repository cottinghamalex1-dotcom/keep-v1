import type { Fulfillment, Purchase } from "./keep-commerce-client";
import type { FinancePayment, FinanceSnapshot } from "../../supabase/functions/keep-admin-finance/finance";
export type { FinancePayment, FinanceSnapshot };
export const financeMoney=(cents:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(cents/100);
// formatToParts is independent of browser locale and punctuation.
export function financeDay(date:string|Date){
  const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/Detroit",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(date));
  const get=(type:string)=>parts.find(p=>p.type===type)?.value;
  return get("year")+"-"+get("month")+"-"+get("day");
}
export type FinancePeriod="month"|"last"|"year"|"all";
export function monthKeys(now:Date,count=6){
  const day=financeDay(now);
  const [year,month]=day.split("-").map(Number);
  return Array.from({length:count},(_,i)=>new Date(Date.UTC(year!,month!-count+i,1)).toISOString().slice(0,7));
}
export function selectPayments(payments:FinancePayment[],period:FinancePeriod,now:Date){
  const [previous,current]=monthKeys(now,2);
  return payments.filter(p=>{
    const day=financeDay(p.paidAt);
    return period==="all" || (period==="month"&&day.startsWith(current!)) || (period==="last"&&day.startsWith(previous!)) || (period==="year"&&day.startsWith(current!.slice(0,4)));
  });
}
export function financeTotals(payments:FinancePayment[]){
  const sum=(get:(p:FinancePayment)=>number)=>payments.reduce((n,p)=>n+get(p),0);
  const gross=sum(p=>p.gross),refunds=sum(p=>p.refunds);
  const known=(get:(p:FinancePayment)=>number|null)=>payments.some(p=>get(p)===null)?null:sum(p=>get(p)??0);
  const orders=payments.filter(p=>p.kind==="order"&&p.gross>p.refunds).length;
  return {gross,refunds,retained:gross-refunds,fees:known(p=>p.fee),tax:known(p=>p.tax),discounts:known(p=>p.discount),orders,upgrades:payments.filter(p=>p.kind==="upgrade").length,disputes:payments.filter(p=>p.disputed).length,average:orders?Math.round(payments.filter(p=>p.kind==="order"&&p.gross>p.refunds).reduce((sum,p)=>sum+p.gross-p.refunds,0)/orders):null};
}
export function fulfillmentValue(payments:FinancePayment[],purchases:Purchase[],queue:Fulfillment[]){
  const open=purchases.filter(p=>["paid","reserved","approved","in_production"].includes(p.status) && !queue.some(q=>q.purchase_id===p.id&&q.shipped));
  const ids=new Set(open.map(p=>p.id));
  const sessions=new Set(open.map(p=>p.stripe_checkout_session_id).filter(Boolean));
  const matching=payments.filter(p=>sessions.has(p.id)||(p.purchaseId!==null&&ids.has(p.purchaseId)));
  return {count:open.length,retained:financeTotals(matching).retained,matched:new Set(matching.filter(p=>p.kind==="order"&&p.gross>p.refunds).map(p=>p.id)).size};
}
