import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routeTree } from "@/routeTree.gen";
import { KeepAccountCommerce } from "@/components/keep-account-commerce";

const mock = vi.hoisted(() => ({
  session: { access_token: "customer-token", refresh_token: "refresh", user: { id: "customer-1", email: "test@example.invalid" } },
  current: vi.fn(), admin: vi.fn(), request: vi.fn(), list: vi.fn(), directory: vi.fn(),
}));
vi.mock("@/lib/keep-commerce-client", async original => ({
  ...(await original<typeof import("@/lib/keep-commerce-client")>()),
  currentKeepUser: mock.current, isKeepAdmin: mock.admin, keepCommerceRequest: mock.request,
  listOwnPurchases: mock.list, listAdminDirectory: mock.directory,
}));
vi.mock("@/lib/keep-cloud", async original => ({
  ...(await original<typeof import("@/lib/keep-cloud")>()), activeKeepSession: mock.current,
}));
async function adminRoute() {
  const router = createRouter({ routeTree, isServer:false, context:{queryClient:new QueryClient()}, history:createMemoryHistory({initialEntries:["/admin"]}) });
  await router.load();
  render(<RouterProvider router={router}/>,{container:document});
}
beforeEach(() => {
  vi.clearAllMocks();
  mock.current.mockResolvedValue(mock.session);mock.admin.mockResolvedValue(false);mock.request.mockResolvedValue([]);
  mock.list.mockResolvedValue([]);mock.directory.mockResolvedValue({total:0,rows:[]});
});
afterEach(() => cleanup());

describe("administrator route guards", () => {
  it("does not fetch any admin records when logged out", async () => {
    mock.current.mockResolvedValue(null);
    await adminRoute();
    expect(await screen.findByText("Admin sign in required")).toBeTruthy();
    expect(screen.getByRole("link",{name:"Sign in to Keep"}).getAttribute("href")).toBe("/app?next=admin");
    expect(mock.admin).not.toHaveBeenCalled();
    expect(mock.request).not.toHaveBeenCalled();
  });
  it("denies ordinary customers before reading records", async () => {
    await adminRoute();
    expect(await screen.findByText("Admin access unavailable")).toBeTruthy();
    expect(mock.admin).toHaveBeenCalledWith(mock.session);
    expect(mock.request).not.toHaveBeenCalled();
    expect(mock.directory).not.toHaveBeenCalled();
  });
  it("allows verified administrators to browse and search backend directories", async () => {
    mock.admin.mockResolvedValue(true);
    mock.directory.mockResolvedValue({total:51,rows:[{id:"opaque",name:"Test customer",email:"test@example.invalid",keeps:1,verified:true}]});
    await adminRoute();
    expect(await screen.findByText("Keep studio.")).toBeTruthy();
    expect(mock.request).toHaveBeenCalledTimes(4);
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
  it("shows personal orders and support, but hides admin access for ordinary customers", async()=>{
    render(<KeepAccountCommerce accountId={mock.session.user.id}/>);
    expect(await screen.findByText(/Your verified Keep purchases/)).toBeTruthy();
    expect(screen.getByRole("link",{name:"Contact Keep support"}).getAttribute("href")).toBe("/support");
    expect(screen.queryByRole("link",{name:"Open private admin dashboard"})).toBeNull();
  });
  it("shows the admin link only after a positive backend check", async()=>{
    mock.admin.mockResolvedValue(true);
    render(<KeepAccountCommerce accountId={mock.session.user.id}/>);
    expect((await screen.findByRole("link",{name:"Open private admin dashboard"})).getAttribute("href")).toBe("/admin");
  });
});
