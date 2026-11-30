import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { KeepSignatureUpgrade } from "@/components/keep-signature-upgrade";
import { secureUpgradeUrl, signatureUpgradeRequest } from "@/lib/keep-signature-upgrade";
import { canUpgrade, settledUpgrade } from "../../supabase/functions/keep-signature-upgrade/rules";
vi.mock("@/lib/keep-cloud", () => ({ activeKeepSession: vi.fn() }));
vi.mock("@/lib/keep-signature-upgrade", async original => ({
  ...await original<typeof import("@/lib/keep-signature-upgrade")>(),
  signatureUpgradeRequest: vi.fn(),
}));
const request = vi.mocked(signatureUpgradeRequest);
const basic = { tier: "basic" as const, available: true, pending: false, amountCents: 2000 };
const signature = { ...basic, tier: "signature" as const, available: false };
const beforePayment = vi.fn(async () => {});
const onStatus = vi.fn();
const mount = () => render(<KeepSignatureUpgrade keepId="keep-1" beforePayment={beforePayment} onStatus={onStatus}/>);
afterEach(() => { cleanup(); vi.resetAllMocks(); beforePayment.mockResolvedValue(undefined); });
describe("Signature upgrade at final touches", () => {
  it("offers the $20 difference only after a verified Basic purchase", async () => {
    request.mockResolvedValueOnce(basic);
    mount();
    expect(await screen.findByRole("button", {name:"Upgrade to Signature · $20.00 more"})).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith("keep-1", "status", expect.any(AbortSignal));
    expect(beforePayment).not.toHaveBeenCalled();
  });
  it("never offers a second package to Signature customers", async () => {
    request.mockResolvedValueOnce(signature);
    mount();
    expect(await screen.findByText("Signature Keep · Engraving included")).toBeInTheDocument();
    expect(screen.queryByRole("button", {name:/Upgrade to Signature/})).toBeNull();
  });
  it("does not pretend an unpaid preview is a purchased Basic Keep", async () => {
    request.mockResolvedValueOnce({...basic, tier:null,available:false});
    mount();
    await waitFor(() => expect(onStatus).toHaveBeenCalled());
    expect(screen.queryByRole("button", {name:/Upgrade to Signature/})).toBeNull();
  });
  it("honors the payment launch gate", async () => {
    request.mockResolvedValueOnce({...basic,available:false});
    mount();
    expect(await screen.findByText(/not available for this order/)).toBeInTheDocument();
    expect(screen.queryByRole("button", {name:/Upgrade to Signature/})).toBeNull();
  });
  it("requires confirmation, backs up the draft first and prevents duplicate requests", async () => {
    let resolve!: () => void;
    beforePayment.mockImplementationOnce(() => new Promise<void>(done => { resolve=done; }));
    request.mockResolvedValueOnce(basic).mockResolvedValueOnce(signature);
    mount();
    fireEvent.click(await screen.findByRole("button", {name:/Upgrade to Signature/}));
    expect(request).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toHaveTextContent("Pay only the $20.00 difference");
    const confirm = screen.getByRole("button",{name:"Continue to secure upgrade"});
    fireEvent.click(confirm); fireEvent.click(confirm);
    expect(beforePayment).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(1);
    resolve();
    expect(await screen.findByText("Signature Keep · Engraving included")).toBeInTheDocument();
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenLastCalledWith("keep-1", "start");
  });
  it("does not charge if draft backup fails", async () => {
    request.mockResolvedValueOnce(basic);
    beforePayment.mockRejectedValueOnce(new Error("Draft sync failed."));
    mount();
    fireEvent.click(await screen.findByRole("button", {name:/Upgrade to Signature/}));
    fireEvent.click(screen.getByRole("button",{name:"Continue to secure upgrade"}));
    expect(await screen.findByRole("alert")).toHaveTextContent("Draft sync failed");
    expect(request).toHaveBeenCalledTimes(1);
  });
  it("allows keeping Basic without payment", async () => {
    request.mockResolvedValueOnce(basic);
    mount();
    fireEvent.click(await screen.findByRole("button", {name:/Upgrade to Signature/}));
    fireEvent.click(screen.getByRole("button",{name:"Keep my Basic card"}));
    expect(request).toHaveBeenCalledTimes(1);
    expect(beforePayment).not.toHaveBeenCalled();
  });
  it("accepts only secure Stripe checkout URLs", () => {
    expect(secureUpgradeUrl("https://checkout.stripe.com/c/pay/example")).toContain("checkout.stripe.com");
    for (const url of ["http://checkout.stripe.com/", "https://checkout.stripe.com.fake.test/", "javascript:alert(1)", "https://checkout.stripe.com@fake.test/"]) expect(() => secureUpgradeUrl(url)).toThrow();
  });
});
describe("server-side upgrade rules", () => {
  const order = {package_tier:"basic",status:"reserved",paid_at:"2026-11-30",stripe_checkout_session_id:"cs_test_a",stripe_payment_intent_id:"pi_a"};
  it("rejects unpaid, shipped, previously upgraded or Signature orders", () => {
    expect(canUpgrade(order)).toBe(true);
    for (const overrides of [{status:"shipped"},{status:"approved"},{status:"refunded"},{paid_at:null},{stripe_checkout_session_id:null},{package_tier:"signature"},{basic_engraving_upgrade:true}]) expect(canUpgrade({...order,...overrides})).toBe(false);
  });
  it("allows fulfillment only after paid USD $20 with verified tax and exact item", () => {
    const paid = {payment_status:"paid",mode:"payment",currency:"usd",amount_subtotal:2000,amount_total:2120,total_details:{amount_tax:120},automatic_tax:{status:"complete"}};
    const line = {price:{id:"price_upgrade"},quantity:1};
    const meta = {keep_action:"signature_upgrade"};
    const verify = (s=paid,lines=[line],m=meta) => settledUpgrade(s,lines,m,"price_upgrade");
    expect(verify()).toBe(true);
    for (const overrides of [{payment_status:"unpaid"},{amount_subtotal:9900},{currency:"eur"},{amount_total:2000},{automatic_tax:{status:"failed"}}]) expect(verify({...paid,...overrides})).toBe(false);
    expect(verify(paid,[{...line,quantity:2}])).toBe(false);
    expect(verify(paid,[{...line,price:{id:"other"}}])).toBe(false);
    expect(verify(paid,[line],{keep_action:"checkout"})).toBe(false);
  });
});
