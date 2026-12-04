import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routeTree } from "@/routeTree.gen";
import { KeepAccountCommerce } from "@/components/keep-account-commerce";
import { loadOrderArtwork } from "@/lib/keep-admin-engraving";

const mock = vi.hoisted(() => ({
  session: { access_token: "customer-token", refresh_token: "refresh", user: { id: "customer-1", email: "test@example.invalid" } },
  current: vi.fn(), adminCurrent: vi.fn(), login: vi.fn(), saveAdmin: vi.fn(), logoutAdmin: vi.fn(), admin: vi.fn(), request: vi.fn(), list: vi.fn(), directory: vi.fn(),
}));
vi.mock("@/lib/keep-commerce-client", async original => ({
  ...(await original<typeof import("@/lib/keep-commerce-client")>()),
  currentKeepUser: mock.current, isKeepAdmin: mock.admin, keepCommerceRequest: mock.request,
  listOwnPurchases: mock.list, listAdminDirectory: mock.directory,
}));
vi.mock("@/lib/keep-cloud", async original => ({
  ...(await original<typeof import("@/lib/keep-cloud")>()), activeKeepSession: mock.current,
}));
vi.mock("@/lib/keep-admin-auth", () => ({ activeKeepAdminSession: mock.adminCurrent, authenticateKeepAdmin: mock.login, saveKeepAdminSession: mock.saveAdmin, signOutKeepAdmin: mock.logoutAdmin }));
async function adminRoute() {
  const router = createRouter({ routeTree, isServer:false, context:{queryClient:new QueryClient()}, history:createMemoryHistory({initialEntries:["/admin"]}) });
  await router.load();
  render(<RouterProvider router={router}/>,{container:document});
}
beforeEach(() => {
  vi.clearAllMocks();
  mock.current.mockResolvedValue(mock.session);mock.adminCurrent.mockResolvedValue(mock.session);mock.login.mockResolvedValue(mock.session);mock.logoutAdmin.mockResolvedValue(undefined);mock.admin.mockResolvedValue(false);mock.request.mockResolvedValue([]);
  mock.list.mockResolvedValue([]);mock.directory.mockResolvedValue({total:0,rows:[]});
});
afterEach(() => cleanup());

describe("administrator route guards", () => {
  it("does not fetch any admin records when logged out", async () => {
    mock.adminCurrent.mockResolvedValue(null);
    await adminRoute();
    expect(await screen.findByText("Welcome back.")).toBeTruthy();
    expect(screen.getByRole("button",{name:"Sign in to Admin"})).toBeTruthy();
    expect(screen.queryByRole("link",{name:"Back to Keep"})).toBeNull();
    expect(mock.current).not.toHaveBeenCalled();
    expect(mock.admin).not.toHaveBeenCalled();
    expect(mock.request).not.toHaveBeenCalled();
  });
  it("uses the shared premium auth surface with a working password visibility toggle", async () => {
    mock.adminCurrent.mockResolvedValue(null);
    await adminRoute();
    await screen.findByRole("heading", { name: "Welcome back." });
    const password = screen.getByLabelText("Password") as HTMLInputElement;
    expect(password).toHaveAttribute("type", "password");
    expect(password).toHaveAttribute("autocomplete", "current-password");
    fireEvent.change(password, { target: { value: "test-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(password).toHaveAttribute("type", "text");
    expect(password).toHaveValue("test-password");
    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(password).toHaveAttribute("type", "password");
    expect(screen.getByRole("button", { name: "Sign in to Admin" })).not.toBeDisabled();
    expect(document.querySelector(".keep-admin-auth .keep-auth-card")).toBeTruthy();
    expect(document.querySelector(".keep-admin-brand .keep-wordmark")).toBeTruthy();
    expect(mock.request).not.toHaveBeenCalled();
  });
  it("denies ordinary customers before reading records", async () => {
    await adminRoute();
    expect(await screen.findByText("Welcome back.")).toBeTruthy();
    expect(mock.admin).toHaveBeenCalledWith(mock.session);
    expect(mock.request).not.toHaveBeenCalled();
    expect(mock.directory).not.toHaveBeenCalled();
  });
  it("rejects unauthorized credentials before saving a session or retrieving records", async () => {
    mock.adminCurrent.mockResolvedValue(null);
    await adminRoute();
    await screen.findByText("Welcome back.");
    fireEvent.change(screen.getByLabelText("Administrator email"), { target: { value: "test@example.invalid" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "test-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in to Admin" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("not authorized");
    expect(mock.saveAdmin).not.toHaveBeenCalled();
    expect(mock.request).not.toHaveBeenCalled();
  });
  it("allows admin login, then signs out without touching the customer account", async () => {
    mock.adminCurrent.mockResolvedValue(null);
    mock.admin.mockResolvedValue(true);
    await adminRoute();
    await screen.findByText("Welcome back.");
    fireEvent.change(screen.getByLabelText("Administrator email"), { target: { value: "test@example.invalid" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "test-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in to Admin" }));
    expect(await screen.findByRole("heading", { name: "Admin Dashboard" })).toBeTruthy();
    expect(mock.saveAdmin).toHaveBeenCalledWith(mock.session);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByText("Welcome back.")).toBeTruthy();
    expect(mock.logoutAdmin).toHaveBeenCalled();
    expect(mock.current).not.toHaveBeenCalled();
  });
  it("allows verified administrators to browse and search backend directories", async () => {
    mock.admin.mockResolvedValue(true);
    mock.directory.mockResolvedValue({total:51,rows:[{id:"opaque",name:"Test customer",email:"test@example.invalid",keeps:1,verified:true}]});
    await adminRoute();
    expect(await screen.findByRole("heading", { name: "Admin Dashboard" })).toBeTruthy();
    expect(mock.request).toHaveBeenCalledTimes(4);
    expect(screen.queryByText("Private admin")).toBeNull();
    const selector = screen.getByRole("combobox", { name: "Workspace" });
    fireEvent.change(selector, { target: { value: "support" } });
    expect(await screen.findByText("No support cases")).toBeTruthy();
    fireEvent.change(selector, { target: { value: "orders" } });
    expect(await screen.findByText("No orders yet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Customers"}));
    expect(await screen.findByText("Test customer")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Next page"}));
    await waitFor(()=>expect(mock.directory).toHaveBeenCalledWith("customers",50,""));
    fireEvent.change(screen.getByRole("textbox",{name:"Search customers"}),{target:{value:"test"}});
    fireEvent.click(screen.getByRole("button",{name:"Search"}));
    await waitFor(()=>expect(mock.directory).toHaveBeenCalledWith("customers",0,"test"));
  });
});
describe("customer account",()=>{
  it("shows personal orders, but hides admin access for ordinary customers", async()=>{
    render(<KeepAccountCommerce accountId={mock.session.user.id}/>);
    expect(await screen.findByText(/Your verified Keep purchases/)).toBeTruthy();
    expect(screen.queryByRole("link",{name:"Open private admin dashboard"})).toBeNull();
  });
  it("displays verified order amounts and statuses", async () => {
    mock.list.mockResolvedValue([{ id: "order-1", package_tier: "signature", status: "in_production", created_at: "2026-11-28T12:00:00Z", stripe_total_cents: 9900 }]);
    render(<KeepAccountCommerce accountId={mock.session.user.id}/>);
    expect(await screen.findByText("Keep Signature")).toBeTruthy();
    expect(screen.getByText("in production")).toBeTruthy();
    expect(screen.getByText("$99.00")).toBeTruthy();
  });
  it("recovers from an order request failure without exposing administrator access", async () => {
    mock.list.mockRejectedValueOnce(new Error("failed"));
    render(<KeepAccountCommerce accountId={mock.session.user.id}/>);
    expect(await screen.findByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No orders yet")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Open private admin dashboard" })).toBeNull();
  });
  it("never embeds admin access in customer accounts, even for operators", async()=>{
    mock.admin.mockResolvedValue(true);
    render(<KeepAccountCommerce accountId={mock.session.user.id}/>);
    expect(await screen.findByText("No orders yet")).toBeTruthy();
    expect(screen.queryByRole("link",{name:"Open private admin dashboard"})).toBeNull();
    expect(mock.admin).not.toHaveBeenCalled();
  });
});

describe("admin engraving data flow", () => {
  const purchase = {id:"p1",keep_id:"k1",status:"reserved",paid_at:"2026-11-30",package_tier:"signature"};
  const row = {purchase_id:"p1",order_reference:"QA-1",package_tier:"signature",card_count:1,extra_engraved_cards:0,extra_logo_cards:0,included_card_engraved:true,engraving_1:"Legacy note"};
  const keep = {id:"k1",published_at:"2026-11-30T12:00:00Z",published_project:{cardEngraving:["HANNAH","ALEX","2026"],openingMessage:"You are loved.",engraveOpeningMessage:true,closingLine:"Not for the card",keepOrder:{tier:"basic"}}};
  it("fetches the exact paid purchase and linked published design, ignoring draft and legacy text",async()=>{
    mock.request.mockImplementation(async(path:string)=>{
      if(path.includes("/keep_purchases?"))return [purchase];
      if(path.includes("/keep_fulfillment?"))return [row];
      if(path.includes("/keeps?"))return [keep];
      throw new Error("Unexpected request");
    });
    const actual=await loadOrderArtwork("p1",mock.session);
    expect(actual.designs).toEqual([{quantity:1,design:{variant:"signature",engraving:["HANNAH","ALEX","2026"],openingMessage:"You are loved.",showOpeningMessage:true}}]);
    expect(actual.revision).toBe(keep.published_at);
    expect(mock.request).toHaveBeenCalledWith(expect.stringContaining("id=eq.k1&status=eq.ready&published_at=not.is.null"),mock.session,{cache:"no-store"});
  });
  it("never generates draft artwork or pulls a Keep for a refunded purchase",async()=>{
    mock.request.mockImplementation(async(path:string)=>{
      if(path.includes("/keep_purchases?"))return [{...purchase,status:"refunded"}];
      if(path.includes("/keep_fulfillment?"))return [row];
      throw new Error("Unexpected request");
    });
    await expect(loadOrderArtwork("p1",mock.session)).rejects.toThrow(/verified paid/);
    expect(mock.request).toHaveBeenCalledTimes(2);
    mock.request.mockImplementation(async(path:string)=>{
      if(path.includes("/keep_purchases?"))return [purchase];
      if(path.includes("/keep_fulfillment?"))return [row];
      return [];
    });
    await expect(loadOrderArtwork("p1",mock.session)).rejects.toThrow(/finish and save/);
  });
});

describe("admin fulfillment workbench", () => {
  it("filters the queue, requires carrier handoff and tracking before marking a packed order shipped", async () => {
    mock.admin.mockResolvedValue(true);
    const published_at="2026-12-04T12:00:00Z";
    const purchase={id:"p1",keep_id:"k1",status:"in_production",paid_at:published_at,package_tier:"signature",purchaser_email:"buyer@example.invalid"};
    const row={purchase_id:"p1",order_reference:"QA-101",package_tier:"signature",card_count:1,engraving_approved:true,artwork_reviewed_at:published_at,artwork_revision:published_at,engraved:true,card_quality_checked:true,nfc_written:true,nfc_tested:true,packed:true,shipped:false,issue_flag:false,updated_at:published_at,shipping_name:"QA Parcel",shipping_address1:"10 Example Lane",shipping_city:"Test City",shipping_region:"MI",shipping_country:"US",shipping_postal_code:"01234",parcel_weight_oz:3,parcel_length_in:6,parcel_width_in:4,parcel_height_in:1,shipping_carrier:"USPS",tracking_number:"TEST123"};
    mock.request.mockImplementation(async(path:string,_session:unknown,options?:RequestInit)=>{
      if(path.includes("/keep_purchases?"))return [purchase];
      if(path.includes("/keep_fulfillment?")) {
        if(options?.method==="PATCH"){
          expect(path).toContain("updated_at=eq.");
          expect(JSON.parse(String(options.body))).toEqual({shipped:true});
          purchase.status="shipped";return [{...row,shipped:true,updated_at:"2026-12-04T13:00:00Z"}];
        }return [row];
      }
      if(path.includes("/keeps?"))return [{id:"k1",recipient_token:"test-token",published_at}];
      return [];
    });
    await adminRoute();
    await screen.findByRole("heading",{name:"Order QA-101"});
    fireEvent.click(screen.getByRole("button",{name:/Order QA-101/}));
    expect(screen.getByRole("button",{name:"Mark shipped"})).toBeDisabled();
    expect(screen.getByRole("button",{name:"Export address CSV"})).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox",{name:/handed this parcel/}));
    fireEvent.click(screen.getByRole("button",{name:"Mark shipped"}));
    await waitFor(()=>expect(screen.queryByRole("heading",{name:"Order QA-101"})).toBeNull());
    fireEvent.click(screen.getByRole("button",{name:/^Shipped 1$/}));
    expect(await screen.findByRole("heading",{name:"Order QA-101"})).toBeTruthy();
  });
});
