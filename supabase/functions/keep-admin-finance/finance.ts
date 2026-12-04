// Map Stripe sessions into a minimal, private financial ledger. Never return customer PII.
export type FinancePayment = { id:string; paymentId:string; purchaseId:string|null; tier:string; kind:"order"|"upgrade"; paidAt:string; gross:number; refunds:number; fee:number|null; tax:number|null; discount:number|null; disputed:boolean };
export type FinancePipeline = { id:string; tier:string; kind:"order"|"upgrade"; amount:number|null; state:"open"|"processing"; createdAt:string };
export type FinanceSnapshot = { mode:"live"|"test"; updatedAt:string; payments:FinancePayment[]; pipeline:FinancePipeline[]; unresolved:number };

const cents = (n:unknown):number|null => typeof n==="number" && Number.isSafeInteger(n) && n>=0 ? n : null;
const date = (n:number) => new Date(n*1000).toISOString();
export function mapSessions(sessions:any[], now:number, mode:FinanceSnapshot["mode"]): FinanceSnapshot {
  const payments:FinancePayment[]=[], pipeline:FinancePipeline[]=[];
  const seen=new Set<string>(), seenPayments=new Set<string>();
  let unresolved=0;
  for(const s of sessions){
    if(s.mode!=="payment" || s.livemode!==(mode==="live") || s.currency!=="usd" || seen.has(s.id))continue;
    const m=s.metadata??{};
    const upgrade=["tier_upgrade","signature_upgrade"].includes(m.keep_action) && typeof m.purchase_id==="string";
    if(m.keep_source!=="keep-v1" && !upgrade)continue;
    seen.add(s.id);
    const kind=upgrade?"upgrade":"order";
    const tier=upgrade?"Upgrade":["basic","signature","deluxe"].includes(m.tier)?m.tier:"Other";
    const pi=s.payment_intent, charge=pi?.latest_charge;
    if(s.payment_status==="paid"){
      const gross=cents(charge?.amount_captured), refunds=cents(charge?.amount_refunded);
      if(!charge?.paid || charge.currency!=="usd" || pi?.status!=="succeeded" || gross===null || refunds===null || !charge.created || typeof pi.id!=="string"){unresolved++;continue;}
      if(seenPayments.has(pi.id))continue;
      seenPayments.add(pi.id);
      const balance=charge.balance_transaction;
      payments.push({id:s.id,paymentId:pi.id,purchaseId:upgrade?m.purchase_id:null,tier,kind,paidAt:date(charge.created),gross,refunds:Math.min(refunds,gross),fee:balance?.currency==="usd"?cents(balance.fee):null,tax:cents(s.total_details?.amount_tax),discount:cents(s.total_details?.amount_discount),disputed:charge.disputed===true});
    }else if(s.payment_status==="unpaid" && ((s.status==="open" && s.expires_at>now) || (s.status==="complete" && pi?.status==="processing"))){
      pipeline.push({id:s.id,tier,kind,amount:cents(s.amount_total),state:s.status==="open"?"open":"processing",createdAt:date(s.created)});
    }
  }
  return {mode,updatedAt:date(now),payments,pipeline,unresolved};
}
