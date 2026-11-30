import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeepContributorPricing } from "@/components/keep-contributor-pricing";
import { contributorUpgradeQuote, type ContributorPaymentStatus } from "@/lib/keep-contributor-commerce";
import { verifiedContributorOrder } from "../../supabase/functions/keep-contributor-commerce/rules";
beforeEach(()=>vi.stubGlobal("fetch",vi.fn(async()=>{throw new Error("Live network is disabled in contributor regression tests");})));
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
describe("contributor upcharge",()=>{
  it.each([
    ["basic",1,1,0],["basic",1,2,2000],["basic",1,3,3900],["basic",1,4,5800],
    ["signature",1,2,0],["signature",2,1,0],["signature",2,3,1900],["signature",2,4,3800],
    ["signature",4,3,0],["signature",4,5,1900],["signature",8,8,0],["basic",1,8,13400],["basic",3,3,0],
  ] as const)("%s, %i paid, %i wanted = %i cents more",(tier,paidVoices,requested,cents)=>{
    expect(contributorUpgradeQuote({tier,paidVoices},requested).totalCents).toBe(cents);
  });
  it.each([0,9,2.5,NaN,Infinity])("rejects invalid count %s",count=>expect(()=>contributorUpgradeQuote({tier:"signature",paidVoices:2},count)).toThrow());
  it("never removes paid slots",()=>expect(contributorUpgradeQuote({tier:"signature",paidVoices:5},2)).toMatchObject({targetVoices:5,totalCents:0}));
  it("requires verified Stripe purchase records",()=>{
    const order={package_tier:"signature",status:"reserved",paid_at:"2026-11-30",stripe_checkout_session_id:"cs_test",stripe_payment_intent_id:"pi_test"};
    expect(verifiedContributorOrder(order)).toBe(true);
    expect(verifiedContributorOrder({...order,status:"refunded"})).toBe(false);
    expect(verifiedContributorOrder({...order,stripe_payment_intent_id:null})).toBe(false);
  });
});
const status:ContributorPaymentStatus={entitlement:{tier:"signature",paidVoices:2},required:true,available:true,pending:null,review:false,canUpgradeTier:true};
const mount=(payment:ContributorPaymentStatus|null,count:number,error="")=>{
  const retry=vi.fn(),cancel=vi.fn();
  render(<KeepContributorPricing status={payment} requested={count} error={error} busy={false} onRetry={retry} onCancel={cancel}/>);
  return {retry,cancel};
};
describe("pricing disclosure",()=>{
  it("itemizes Basic upgrade and more voices",()=>{
    mount({...status,entitlement:{tier:"basic",paidVoices:1}},4);
    expect(screen.getByText("Upgrade to Signature")).toBeTruthy();
    expect(screen.getByText("$20.00")).toBeTruthy();
    expect(screen.getByText("2 additional contributors × $19")).toBeTruthy();
    expect(screen.getByText("$38.00")).toBeTruthy();
    expect(screen.getByText("$58.00")).toBeTruthy();
  });
  it("shows paid slots are already covered",()=>{
    mount({...status,entitlement:{tier:"signature",paidVoices:4}},4);
    expect(screen.getByText(/already covered/)).toBeTruthy();
    expect(screen.queryByText("Additional amount due")).toBeNull();
  });
  it("never claims a payment in preview",()=>{
    mount({...status,required:false,entitlement:null,available:false},3);
    expect(screen.getByText(/Pricing preview only/)).toBeTruthy();
    expect(screen.getByText("$19.00")).toBeTruthy();
  });
  it("does not unlock a pending payment",()=>{
    const {cancel,retry}=mount({...status,pending:{targetVoices:4,subtotalCents:3800}},4);
    expect(screen.getByText(/paid allowance hasn’t changed/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Cancel pending checkout"}));
    fireEvent.click(screen.getByRole("button",{name:"Check payment"}));
    expect(cancel).toHaveBeenCalledOnce();expect(retry).toHaveBeenCalledOnce();
  });
  it("blocks payment requiring review",()=>{
    mount({...status,review:true},4);
    expect(screen.getByRole("alert")).toHaveTextContent("couldn't verify");
  });
  it("blocks a parallel final-touch Signature upgrade",()=>{
    mount({...status,signaturePending:true},4);
    expect(screen.getByText(/Signature upgrade is already pending/)).toBeTruthy();
    expect(screen.queryByText("Additional amount due")).toBeNull();
  });
  it("gives retry on error",()=>{
    const {retry}=mount(null,3,"Couldn't check your paid allowance.");
    fireEvent.click(screen.getByRole("button",{name:"Try again"}));
    expect(retry).toHaveBeenCalledOnce();
  });
});
