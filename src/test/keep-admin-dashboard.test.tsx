import { readFileSync } from "node:fs";
import { parse } from "opentype.js";
import * as engravingSvg from "@/lib/keep-engraving-svg";
import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routeTree } from "@/routeTree.gen";
import { KeepAccountCommerce } from "@/components/keep-account-commerce";
import { KEEP_CATALOG_VERSION } from "@/lib/keep-pricing";
import { loadOrderArtwork, loadPracticeArtwork, samePracticeArtwork } from "@/lib/keep-admin-engraving";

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
  it("keeps Gift activity while removing renders and interviews from desktop and mobile navigation", async () => {
    mock.admin.mockResolvedValue(true);
    await adminRoute();
    const nav = await screen.findByRole("navigation", {name:"Admin sections"});
    expect(within(nav).getByRole("button", {name:"Gift activity"})).toBeTruthy();
    expect(within(nav).queryByRole("button", {name:"Film renders"})).toBeNull();
    expect(within(nav).queryByRole("button", {name:"Interviews"})).toBeNull();
    const selector = screen.getByRole("combobox", {name:"Workspace"});
    expect(within(selector).getByRole("option", {name:"Gift activity"})).toBeTruthy();
    expect(within(selector).queryByRole("option", {name:"Film renders"})).toBeNull();
    expect(within(selector).queryByRole("option", {name:"Interviews"})).toBeNull();
  });
  it("lets admins drag table headers or move columns using arrows and remembers the resulting table layout", async () => {
    mock.admin.mockResolvedValue(true);
    mock.directory.mockImplementation(async(section:string) => section === "keeps" ? {total:1,rows:[
      {id:"keep-1",owner_id:"owner-1",recipient_name:"Test recipient",occasion:"Birthday",status:"ready",published_at:"2026-12-04T12:00:00Z",viewing_token:"test-token",contributors:2}
    ]} : {total:0,rows:[]});
    const storageKey = "keep-admin-keeps-column-order-v1:" + mock.session.user.id;
    localStorage.removeItem(storageKey);
    const headers = () => screen.getAllByRole("columnheader").map(header => header.textContent?.trim());
    try {
      await adminRoute();
      fireEvent.click(await screen.findByRole("button",{name:"Keeps"}));
      await screen.findByRole("columnheader",{name:"Recipient"});
      const original = headers();
      expect(original.slice(0,4)).toEqual(["Recipient","Keep ID","Owner ID","Occasion"]);
      // Drag the SVG column all the way to the left.
      const transfer = {effectAllowed:"",dropEffect:"",setData:vi.fn()};
      fireEvent.dragStart(screen.getByTitle("Drag to reorder Engraving"),{dataTransfer:transfer});
      fireEvent.dragOver(screen.getByRole("columnheader",{name:"Recipient"}),{dataTransfer:transfer});
      fireEvent.drop(screen.getByRole("columnheader",{name:"Recipient"}),{dataTransfer:transfer});
      expect(headers()[0]).toBe("Engraving");
      const row = screen.getAllByRole("row")[1];
      expect(within(row).getAllByRole("cell")[0]).toContainElement(within(row).getByRole("button",{name:"Download engraving SVG for Test recipient"}));
      // Arrows provide touch and keyboard-friendly ordering.
      fireEvent.click(screen.getByRole("button",{name:"Customize columns"}));
      const panel = screen.getByRole("region",{name:"Column layout"});
      expect(within(panel).getByRole("button",{name:"Move Engraving left"})).toBeDisabled();
      fireEvent.click(within(panel).getByRole("button",{name:"Move Occasion left"}));
      expect(headers().slice(0,5)).toEqual(["Engraving","Recipient","Keep ID","Occasion","Owner ID"]);
      expect(within(row).getAllByRole("cell")[3]).toHaveTextContent("Birthday");
      expect(within(panel).getByText("Layout saved on this device.")).toBeTruthy();
      const order = headers();
      expect(JSON.parse(localStorage.getItem(storageKey)!)).toEqual(["engraving","recipient_name","id","occasion","owner_id","status","classification","viewing_token","contributors","published_at","updated_at"]);
      fireEvent.click(within(panel).getByRole("button",{name:"Done"}));
      expect(screen.queryByRole("region",{name:"Column layout"})).toBeNull();
      fireEvent.click(screen.getByRole("button",{name:"Customers"}));
      expect(screen.queryByRole("button",{name:"Customize columns"})).toBeNull();
      fireEvent.click(screen.getByRole("button",{name:"Keeps"}));
      await screen.findByRole("columnheader",{name:"Engraving"});
      expect(headers()).toEqual(order);
      // Remount the whole route to simulate a fresh browser load.
      cleanup();
      await adminRoute();
      fireEvent.click(await screen.findByRole("button",{name:"Keeps"}));
      await screen.findByRole("columnheader",{name:"Engraving"});
      expect(headers()).toEqual(order);
      fireEvent.click(screen.getByRole("button",{name:"Customize columns"}));
      fireEvent.click(screen.getByRole("button",{name:"Reset to default"}));
      expect(headers()).toEqual(original);
    } finally { localStorage.removeItem(storageKey); }
  });

  it("restores valid saved column keys, discards duplicates and unknown keys, and appends any missing columns", async () => {
    mock.admin.mockResolvedValue(true);
    mock.directory.mockResolvedValue({total:1,rows:[{id:"keep-1",recipient_name:"Test recipient",status:"draft"}]});
    const storageKey = "keep-admin-keeps-column-order-v1:" + mock.session.user.id;
    localStorage.setItem(storageKey, JSON.stringify(["engraving","unknown","engraving","occasion",null]));
    try {
      await adminRoute();
      fireEvent.click(await screen.findByRole("button",{name:"Keeps"}));
      await screen.findByRole("columnheader",{name:"Recipient"});
      expect(screen.getAllByRole("columnheader").map(header => header.textContent?.trim())).toEqual([
        "Engraving","Occasion","Recipient","Keep ID","Owner ID","Status","Order classification","Permanent NFC Link","Contributors","Published","Updated"
      ]);
      cleanup();
      localStorage.setItem(storageKey, "{broken");
      await adminRoute();
      fireEvent.click(await screen.findByRole("button",{name:"Keeps"}));
      await screen.findByRole("columnheader",{name:"Recipient"});
      expect(screen.getAllByRole("columnheader")[0]).toHaveTextContent("Recipient");
    } finally { localStorage.removeItem(storageKey); }
  });

  it("opens a Keep or owner ID and shows the precise owner and private card URL", async () => {
    mock.admin.mockResolvedValue(true);
    mock.directory.mockImplementation(async(section:string, _offset:number, search:string) => {
      if (section === "keeps") return {total:2,rows:[
        {id:"keep-1",owner_id:"owner-1",recipient_name:"Test recipient",occasion:"Birthday",status:"ready",viewing_token:"12345678-1234-1234-1234-123456789abc"},
        {id:"keep-2",owner_id:"owner-2",recipient_name:"Unpublished recipient",status:"draft",viewing_token:null}
      ]};
      if (section === "customers" && search === "owner-1") return {total:2,rows:[
        {id:"other-id",name:"Wrong customer",email:"wrong@example.invalid"},
        {id:"owner-1",name:"Test owner",email:"owner@example.invalid"}
      ]};
      return {total:0,rows:[]};
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    const previous = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {configurable:true,value:{writeText}});
    try {
      await adminRoute();
      fireEvent.click(await screen.findByRole("button", {name:"Keeps"}));
      const keepId = await screen.findByRole("button", {name:"View Keep details for Test recipient: keep-1"});
      fireEvent.click(keepId);
      let dialog = await screen.findByRole("dialog", {name:"Keep details"});
      expect(await within(dialog).findByText("Test owner")).toBeTruthy();
      expect(within(dialog).getByText("owner@example.invalid")).toBeTruthy();
      expect(within(dialog).queryByText("Wrong customer")).toBeNull();
      expect(mock.directory).toHaveBeenCalledWith("customers",0,"owner-1");
      const url = "https://open.mykeepcard.com/recipient?keep=12345678-1234-1234-1234-123456789abc";
      expect(within(dialog).getByRole("textbox",{name:"Permanent NFC Link"})).toHaveValue(url);
      expect(within(dialog).getByText(/NTAG213 compatible/)).toBeTruthy();
      fireEvent.click(within(dialog).getByRole("button",{name:"Copy NFC Link"}));
      await waitFor(() => expect(writeText).toHaveBeenCalledWith(url));
      expect(await within(dialog).findByText("NFC link copied.")).toBeTruthy();
      fireEvent.click(within(dialog).getByRole("button",{name:"Close"}));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      fireEvent.click(screen.getByRole("button",{name:"View owner details for Unpublished recipient: owner-2"}));
      dialog = await screen.findByRole("dialog",{name:"Keep details"});
      expect(await within(dialog).findByText("No matching customer account was found.")).toBeTruthy();
      expect(within(dialog).getByText(/Not ready for NFC programming/)).toBeTruthy();
      expect(within(dialog).queryByRole("link",{name:"Open Keep"})).toBeNull();
      expect(within(dialog).queryByRole("button",{name:"Copy NFC Link"})).toBeNull();
    } finally {
      if (previous) Object.defineProperty(navigator, "clipboard", previous);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });
  it("shows the private business Inbox with incoming messages and category controls", async () => {
    mock.admin.mockResolvedValue(true);
    const row={id:"mail-1",sender:"Vendor <vendor@example.invalid>",subject:"500 matte black cards",preview:"A premium supplier quote.",body:"A premium supplier quote.",received_at:"2026-12-04T20:00:00Z",read_at:null,archived_at:null,category:"General",attachment_count:0,attachments:[],reply_address:"vendor@example.invalid",recipients:["support@mykeepcard.com"]};
    mock.request.mockImplementation(async (path:string,_session:unknown,options?:RequestInit)=>{
      if(path.includes("keep_inbox_list"))return {rows:[row],unread:1};
      if(path.includes("keep-inbox"))return {configured:false,hasReceived:false,replyEnabled:false};
      if(path.includes("keep_inbox_messages")&&options?.method==="PATCH")return [{...row,...JSON.parse(String(options.body))}];
      if(path.includes("keep_inbox_messages"))return [row];
      return [];
    });
    await adminRoute();
    await screen.findByRole("heading",{name:"Admin Dashboard"});
    fireEvent.click(screen.getByRole("button",{name:/Inbox/}));
    expect(await screen.findByRole("heading",{name:"Inbox"})).toBeTruthy();
    expect(await screen.findByText(/Incoming routing is not verified/)).toBeTruthy();
    fireEvent.click(await screen.findByRole("button",{name:/Vendor.*500 matte black cards/}));
    expect(await screen.findByRole("heading",{name:"500 matte black cards"})).toBeTruthy();
    expect(screen.getByRole("button",{name:"Send reply"})).toBeDisabled();
    fireEvent.change(screen.getByRole("combobox",{name:"Message category"}),{target:{value:"Suppliers"}});
    await waitFor(()=>expect(mock.request).toHaveBeenCalledWith(expect.stringContaining("keep_inbox_messages?id=eq.mail-1"),mock.session,expect.objectContaining({method:"PATCH",body:JSON.stringify({category:"Suppliers"})})));
  });
  it("allows verified administrators to browse and search backend directories", async () => {
    mock.admin.mockResolvedValue(true);
    mock.directory.mockResolvedValue({total:51,rows:[{id:"opaque",name:"Test customer",email:"test@example.invalid",keeps:1,verified:true}]});
    await adminRoute();
    expect(await screen.findByRole("heading", { name: "Admin Dashboard" })).toBeTruthy();
    expect(mock.request).toHaveBeenCalledTimes(4);
    expect(mock.request).toHaveBeenCalledWith("/rest/v1/rpc/keep_inbox_list?p_filter=unread",mock.session,{cache:"no-store"});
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
  it("requires exact NFC card readback and physical playback attestation", async () => {
    mock.admin.mockResolvedValue(true);
    const published_at="2026-12-04T12:00:00Z";
    const token="12345678-1234-1234-1234-123456789abc";
    const url="https://open.mykeepcard.com/recipient?keep="+token;
    const purchase={id:"p1",keep_id:"k1",status:"in_production",paid_at:published_at,package_tier:"basic"};
    const row={purchase_id:"p1",order_reference:"QA-102",package_tier:"basic",card_count:2,engraving_approved:true,artwork_reviewed_at:published_at,artwork_revision:published_at,engraved:true,card_quality_checked:true,nfc_written:true,nfc_tested:false,packed:false,shipped:false,issue_flag:false,updated_at:published_at};
    let patched: Record<string,unknown>|undefined;
    mock.request.mockImplementation(async(path:string,_session:unknown,options?:RequestInit)=>{
      if(path.includes("/keep_purchases?"))return [purchase];
      if(path.includes("/keep_fulfillment?")) {
        if(options?.method==="PATCH"){patched=JSON.parse(String(options.body));return [{...row,...patched,updated_at:"2026-12-04T13:00:00Z"}];}
        return [row];
      }
      if(path === "/rest/v1/rpc/keep_admin_nfc_links") {
        expect(JSON.parse(String(options?.body))).toEqual({p_ids:["k1"]});
        return [{id:"k1",recipient_token:token,published_at}];
      }
      return [];
    });
    await adminRoute();
    fireEvent.click(await screen.findByRole("button",{name:/Order QA-102/}));
    const pass=screen.getByRole("button",{name:"Pass NFC test"});
    const readBack=screen.getByRole("textbox",{name:"URL read back from the card"});
    const attested=screen.getByRole("checkbox",{name:/I tapped every card/});
    expect(pass).toBeDisabled();
    fireEvent.change(readBack,{target:{value:url.replace("keep=","view=")}});
    expect(attested).toBeDisabled();
    expect(pass).toBeDisabled();
    fireEvent.change(readBack,{target:{value:url}});
    expect(attested).toBeEnabled();
    expect(pass).toBeDisabled();
    fireEvent.click(attested);
    fireEvent.click(pass);
    await waitFor(()=>expect(patched).toEqual({nfc_tested:true,card_url:url,nfc_playback_confirmed_at:expect.any(String)}));
    expect(mock.request.mock.calls.some(([path])=>path.includes("/keeps?select=id,recipient_token"))).toBe(false);
  });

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
      if(path === "/rest/v1/rpc/keep_admin_nfc_links")return [{id:"k1",recipient_token:"12345678-1234-1234-1234-123456789abc",published_at}];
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

describe("published Keep practice engraving", () => {
  const published = {
    id: "test-keep",
    published_at: "2026-12-02T10:48:33Z",
    cardEngraving: ["RECIPIENT", "FROM FAMILY", "2026"],
    cardEngravingLayout: { title: "HAPPY BIRTHDAY", order: ["date", "title", "to", "from"] },
    openingMessage: "You are deeply loved.",
    engraveOpeningMessage: true,
  };
  it("uses a published Keep's saved card fields and legacy personalized preview without an order", async () => {
    mock.admin.mockResolvedValue(true);
    mock.request.mockResolvedValue([published]);
    const artwork = await loadPracticeArtwork(published.id, mock.session);
    expect(artwork).toEqual({
      keepId: published.id, revision: published.published_at,
      design: {variant:"signature", engraving: published.cardEngraving, layout: published.cardEngravingLayout, openingMessage: published.openingMessage, showOpeningMessage:true},
    });
    expect(mock.admin).toHaveBeenCalledWith(mock.session);
    expect(mock.request).toHaveBeenCalledTimes(1);
    const [path, session, options] = mock.request.mock.calls[0]!;
    expect(path).toContain("cardEngraving:published_project->cardEngraving");
    expect(path).toContain("id=eq.test-keep&status=eq.ready&published_at=not.is.null");
    expect(path).not.toMatch(/keep_purchases|keep_fulfillment|messageParagraphs/);
    expect(session).toBe(mock.session);
    expect(options).toEqual({cache:"no-store"});
    expect(samePracticeArtwork(artwork, structuredClone(artwork))).toBe(true);
    expect(samePracticeArtwork(artwork, {...artwork, revision:"changed"})).toBe(false);
    expect(samePracticeArtwork(artwork, {...artwork, design:{...artwork.design,showOpeningMessage:false}})).toBe(false);
  });
  it("exports Basic only for an active Basic preview; Signature and Deluxe keep their design", async () => {
    mock.admin.mockResolvedValue(true);
    for (const tier of ["basic","signature","deluxe"]) {
      mock.request.mockResolvedValue([{...published, keepOrder:{tier,pricingVersion:KEEP_CATALOG_VERSION}}]);
      const {design} = await loadPracticeArtwork(published.id, mock.session);
      expect(design.variant).toBe(tier === "basic" ? "basic" : "signature");
      expect(design.engraving).toEqual(tier === "basic" ? [] : published.cardEngraving);
    }
  });
  it("rejects an ordinary customer, an unpublished Keep, and a mismatched ID", async () => {
    await expect(loadPracticeArtwork(published.id, mock.session)).rejects.toThrow(/authorized administrators/);
    expect(mock.request).not.toHaveBeenCalled();
    mock.admin.mockResolvedValue(true);
    mock.request.mockResolvedValue([]);
    await expect(loadPracticeArtwork(published.id,mock.session)).rejects.toThrow(/published card design/);
    mock.request.mockResolvedValue([{...published,id:"different"}]);
    await expect(loadPracticeArtwork(published.id,mock.session)).rejects.toThrow(/published card design/);
  });
  it("previews the exact exported geometry and rechecks the saved design before a test download", async () => {
    mock.admin.mockResolvedValue(true);
    const font = (file: string) => {
      const bytes = readFileSync(file);
      return parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    };
    const assets = {
      regular: font("public/fonts/captions/KeepCaptionSerif400.ttf"),
      italic: font("public/fonts/captions/KeepCaptionSerif400Italic.ttf"),
      logoPath: engravingSvg.extractWordmarkPath(readFileSync("public/brand/keep-wordmark-ivory.svg", "utf8")),
    };
    const load = vi.spyOn(engravingSvg, "loadEngravingAssets").mockResolvedValue(assets);
    const download = vi.spyOn(engravingSvg, "downloadEngravingSvg").mockImplementation(() => {});
    let latest = published;
    mock.request.mockImplementation(async (path: string) => path.includes("cardEngraving:published_project") ? [latest] : []);
    mock.directory.mockResolvedValue({total:1, rows:[
      {id:published.id,recipient_name:"Recipient",status:"ready",published_at:published.published_at},
    ]});
    try {
      await adminRoute();
      await screen.findByRole("heading",{name:"Admin Dashboard"});
      fireEvent.click(screen.getByRole("button",{name:"Keeps"}));
      fireEvent.click(await screen.findByRole("button",{name:"Download engraving SVG for Recipient"}));
      const preview = await screen.findByRole("img",{name:"Signature engraving artwork preview"});
      const expected = engravingSvg.buildEngravingSvg(engravingSvg.savedEngravingDesign(published,"signature"), assets);
      expect(preview).toHaveAttribute("src", "data:image/svg+xml;charset=utf-8," + encodeURIComponent(expected.svg.replace('fill="#000000"', 'fill="#e8e2d8"')));
      fireEvent.click(screen.getByRole("button",{name:"Download Signature test SVG"}));
      await waitFor(()=>expect(download).toHaveBeenCalledWith(expected,expect.stringMatching(/^keep-TEST-ONLY-Recipient-test-kee-signature-v1-/)));
      await waitFor(()=>expect(screen.getByRole("button",{name:"Download Signature test SVG"})).not.toBeDisabled());
      latest = {...published, openingMessage:"A different opening"};
      fireEvent.click(screen.getByRole("button",{name:"Download Signature test SVG"}));
      expect(await screen.findByRole("alert")).toHaveTextContent(/published card design changed/);
      expect(download).toHaveBeenCalledTimes(1);
      expect(mock.request.mock.calls.every(([, , options]) => !options?.method || options.method === "GET")).toBe(true);
    } finally {
      load.mockRestore();
      download.mockRestore();
    }
  });
  it("shows the download control only on published rows", async () => {
    mock.admin.mockResolvedValue(true);
    mock.directory.mockResolvedValue({total:2, rows:[
      {id:"test-keep",recipient_name:"Recipient",status:"ready",published_at:published.published_at},
      {id:"draft-keep",recipient_name:"Draft",status:"draft",published_at:null},
    ]});
    await adminRoute();
    await screen.findByRole("heading",{name:"Admin Dashboard"});
    fireEvent.click(screen.getByRole("button",{name:"Keeps"}));
    expect(await screen.findByRole("button",{name:"Download engraving SVG for Recipient"})).toBeTruthy();
    expect(screen.queryByRole("button",{name:"Download engraving SVG for Draft"})).toBeNull();
    expect(screen.getByText("Available once published")).toBeTruthy();
  });
});

describe("admin financial workspace",()=>{
  it("loads financial data only when an authorized administrator opens the Financials workspace",async()=>{
    mock.admin.mockResolvedValue(true);
    mock.request.mockImplementation(async(path:string)=>path.includes("/functions/v1/keep-admin-finance")?{mode:"live",updatedAt:"2026-12-04T16:00:00Z",unresolved:0,payments:[{id:"cs_live_order",paymentId:"pi_order",purchaseId:null,tier:"signature",kind:"order",paidAt:"2026-12-03T10:00:00Z",gross:7900,refunds:1000,fee:260,tax:500,discount:2000,disputed:false}],pipeline:[{id:"cs_live_open",tier:"basic",kind:"order",amount:4900,state:"open",createdAt:"2026-12-04T15:00:00Z"}]}:[]);
    await adminRoute();
    await screen.findByRole("heading",{name:"Admin Dashboard"});
    expect(mock.request.mock.calls.some(([path])=>path.includes("keep-admin-finance"))).toBe(false);
    fireEvent.click(screen.getByRole("button",{name:"Financials"}));
    expect(await screen.findByText("All-time money collected")).toBeTruthy();
    expect(screen.getByText("Unpaid checkout pipeline")).toBeTruthy();
    expect(screen.getAllByText("$79.00").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button",{name:"View pipeline"}));
    expect(screen.getByText(/Basic · Checkout open/)).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox",{name:"Reporting period"}),{target:{value:"last"}});
    expect(screen.getByText("No live payments in the selected period.")).toBeTruthy();
  });
});

describe("financial connection fallback",()=>{
  it("labels recorded gross amounts and never reports missing checkout data as zero",async()=>{
    mock.admin.mockResolvedValue(true);
    mock.request.mockImplementation(async(path:string)=>{
      if(path.includes("/functions/v1/keep-admin-finance"))throw new Error("Stripe reporting is not configured.");
      if(path.includes("/keep_purchases?"))return [{id:"live",stripe_checkout_session_id:"cs_live_order",paid_at:new Date().toISOString(),status:"paid",stripe_total_cents:4900,package_tier:"basic"},{id:"test",stripe_checkout_session_id:"cs_test_order",paid_at:new Date().toISOString(),status:"paid",stripe_total_cents:99900,package_tier:"signature"}];
      return [];
    });
    await adminRoute();
    await screen.findByRole("heading",{name:"Admin Dashboard"});
    fireEvent.click(screen.getByRole("button",{name:"Financials"}));
    await screen.findByText("Recorded collection · all time");
    expect(screen.getAllByText("$49.00").length).toBeGreaterThan(0);
    expect(screen.queryByText("$999.00")).toBeNull();
    expect(screen.getByText("Unpaid checkout pipeline").parentElement).toHaveTextContent("Live Stripe connection required");
  });
});

describe("private launch waitlist", () => {
  it("loads only on the Waitlist tab and pages using the verified admin session", async () => {
    mock.admin.mockResolvedValue(true);
    const rows = [
      {email:"waiting@example.invalid",subscribed_at:"2026-12-11T22:00:00Z",unsubscribed_at:null,launch_notified_at:null},
      {email:"notified@example.invalid",subscribed_at:"2026-12-10T22:00:00Z",unsubscribed_at:null,launch_notified_at:"2026-12-12T23:00:00Z"},
      {email:"left@example.invalid",subscribed_at:"2026-12-03T22:00:00Z",unsubscribed_at:"2026-12-08T22:00:00Z",launch_notified_at:"2026-12-01T22:00:00Z"},
    ];
    mock.request.mockImplementation(async(path:string,session:unknown,options?:RequestInit)=>{
      if (!path.includes("keep_admin_waitlist_list")) return [];
      expect(session).toBe(mock.session);
      expect(options?.method).toBe("POST");
      expect(options?.cache).toBe("no-store");
      const { p_limit, p_offset } = JSON.parse(String(options?.body));
      expect(p_limit).toBe(50);
      return {total:51,rows:p_offset===0?rows:[{...rows[0],email:"last@example.invalid"}]};
    });
    await adminRoute();
    const nav = await screen.findByRole("navigation", {name:"Admin sections"});
    const mobileNav = screen.getByRole("combobox", {name:"Workspace"});
    expect(within(mobileNav).getByRole("option", {name:"Waitlist"})).toBeTruthy();
    expect(mock.request.mock.calls.some(([path])=>path.includes("keep_admin_waitlist_list"))).toBe(false);
    fireEvent.click(within(nav).getByRole("button",{name:"Waitlist"}));
    expect(await screen.findByRole("heading",{name:"Waitlist"})).toBeTruthy();
    expect(await screen.findByText("51 total signups")).toBeTruthy();
    expect(screen.getByRole("row",{name:/waiting@example.invalid Dec 11, 2026 On waitlist/})).toBeTruthy();
    expect(screen.getByRole("row",{name:/notified@example.invalid.*Launch email sent/})).toBeTruthy();
    expect(screen.getByRole("row",{name:/left@example.invalid.*Unsubscribed/})).toBeTruthy();
    expect(screen.getByRole("button",{name:"Previous"})).toBeDisabled();
    fireEvent.click(screen.getByRole("button",{name:"Next"}));
    expect(await screen.findByText("last@example.invalid")).toBeTruthy();
    expect(screen.queryByText("waiting@example.invalid")).toBeNull();
    expect(screen.getByText("Page 2 of 2")).toBeTruthy();
    expect(screen.getByRole("button",{name:"Next"})).toBeDisabled();
    fireEvent.click(screen.getByRole("button",{name:"Previous"}));
    expect(await screen.findByText("waiting@example.invalid")).toBeTruthy();
  });

  it("handles loading errors and refreshes to an empty state without exposing errors", async () => {
    mock.admin.mockResolvedValue(true);
    let fetches = 0;
    mock.request.mockImplementation(async(path:string)=>{
      if (!path.includes("keep_admin_waitlist_list")) return [];
      if (++fetches === 1) throw new Error("private database details");
      return {total:0,rows:[]};
    });
    await adminRoute();
    fireEvent.click(await screen.findByRole("button",{name:"Waitlist"}));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Could not load the waitlist/);
    expect(screen.queryByText("private database details")).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Refresh waitlist"}));
    expect(await screen.findByRole("heading",{name:"No signups yet"})).toBeTruthy();
    expect(screen.getByText("0 total signups")).toBeTruthy();
  });
});
