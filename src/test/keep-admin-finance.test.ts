import { describe, expect, it } from "vitest";
import { mapSessions } from "../../supabase/functions/keep-admin-finance/finance";
import { financeTotals, monthKeys, selectPayments, financeDay, fulfillmentValue } from "@/lib/keep-admin-finance";
const now=Date.parse("2026-12-04T16:00:00Z")/1000;
const session=(id:string,override:Record<string,unknown>={})=>({id,mode:"payment",livemode:true,currency:"usd",metadata:{keep_source:"keep-v1",tier:"signature"},payment_status:"paid",status:"complete",created:now-100,expires_at:now+100,amount_total:7900,total_details:{amount_tax:500,amount_discount:2000},payment_intent:{id:"pi_"+id,status:"succeeded",latest_charge:{paid:true,created:now-100,currency:"usd",amount_captured:7900,amount_refunded:1900,balance_transaction:{currency:"usd",fee:250}}},...override});
describe("Keep financial reporting",()=>{
 it("includes only live Keep captured USD payments, deduplicates, and separates open checkouts",()=>{
  const report=mapSessions([session("paid"),session("paid"),session("test",{livemode:false}),session("other",{metadata:{}}),session("eur",{currency:"eur"}),session("open",{payment_status:"unpaid",status:"open",payment_intent:null}),session("expired",{payment_status:"unpaid",status:"open",expires_at:now-1}),session("processing",{payment_status:"unpaid",payment_intent:{status:"processing"}}),session("broken",{payment_intent:null})],now,"live");
  expect(report.payments).toHaveLength(1);
  expect(report.pipeline.map(p=>p.state)).toEqual(["open","processing"]);
  expect(report.unresolved).toBe(1);
  expect(financeTotals(report.payments)).toMatchObject({gross:7900,refunds:1900,retained:6000,fees:250,tax:500,discounts:2000,orders:1,average:6000});
 });
 it("counts additional upgrades as payments but not new orders and does not fabricate unavailable fees",()=>{
  const report=mapSessions([session("base"),session("upgrade",{metadata:{keep_action:"tier_upgrade",purchase_id:"purchase-1"},payment_intent:{id:"pi_up",status:"succeeded",latest_charge:{paid:true,created:now,currency:"usd",amount_captured:3000,amount_refunded:0}}})],now,"live");
  expect(financeTotals(report.payments)).toMatchObject({gross:10900,retained:9000,orders:1,upgrades:1,fees:null});
  expect(fulfillmentValue(report.payments,[{id:"purchase-1",stripe_checkout_session_id:"base",status:"reserved"} as any],[])).toEqual({count:1,retained:9000,matched:1});
 });
 it("recognizes legacy signature upgrades and excludes non-Keep activity",()=>{
  const report=mapSessions([session("legacy",{metadata:{keep_action:"signature_upgrade",purchase_id:"purchase-1"}}),session("unrelated",{metadata:{keep_action:"external",purchase_id:"purchase-1"}})],now,"live");
  expect(report.payments).toHaveLength(1);expect(report.payments[0]?.kind).toBe("upgrade");
 });
 it("uses Eastern calendar boundaries rather than UTC and builds correctly ordered months across years",()=>{
  const report=mapSessions([session("base")],now,"live");
  const p=report.payments[0]!;
  const midnight=new Date("2026-12-01T02:00:00Z");
  expect(financeDay(midnight)).toBe("2026-11-30");
  expect(selectPayments([{...p,paidAt:midnight.toISOString()},p],"month",new Date(now*1000))).toEqual([p]);
  expect(monthKeys(new Date("2027-01-05T12:00:00Z"),3)).toEqual(["2026-11","2026-12","2027-01"]);
 });
});
