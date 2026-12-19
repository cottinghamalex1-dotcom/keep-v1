import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { KeepAdminSampleLeads } from "@/components/keep-admin-sample-leads";
import { keepCommerceRequest } from "@/lib/keep-commerce-client";
import type { KeepSession } from "@/lib/keep-cloud";
vi.mock("@/lib/keep-commerce-client", () => ({ keepCommerceRequest: vi.fn() }));
const request = vi.mocked(keepCommerceRequest);
const session = { access_token: "synthetic" } as KeepSession;
const verifiedSession = async () => session;
const entry = {email:"example@example.invalid", source:"homepage_inline", signed_up_at:"2026-12-19T00:00:00Z", marketing_opt_in_recorded:false};

describe("Keep Admin Sample Leads", () => {
  beforeEach(() => request.mockReset());
  it("shows leads and historical consent without mixing in the waitlist", async () => {
    request.mockResolvedValue({ total: 2, rows: [
      entry,
      {...entry, email:"popup@example.invalid", source:"site_popup", marketing_opt_in_recorded:true},
    ]});
    render(<KeepAdminSampleLeads verifiedSession={verifiedSession} refresh={0}/>);
    expect(await screen.findByText(entry.email)).toBeVisible();
    expect(screen.getByText("Homepage form")).toBeVisible();
    expect(screen.getByText("No opt-in recorded")).toBeVisible();
    expect(screen.getByText("Site pop-up")).toBeVisible();
    expect(screen.getByText("Opt-in recorded")).toBeVisible();
    expect(request).toHaveBeenCalledWith("/rest/v1/rpc/keep_admin_sample_leads_list",session,
      expect.objectContaining({method:"POST",cache:"no-store",body:JSON.stringify({p_limit:50,p_offset:0})}));
  });
  it("paginates and can re-read the list", async () => {
    request.mockResolvedValueOnce({ total: 51, rows: [entry] })
      .mockResolvedValueOnce({ total: 51, rows: [{...entry,email:"next@example.invalid"}] })
      .mockResolvedValueOnce({ total: 51, rows: [{...entry,email:"refresh@example.invalid"}] });
    render(<KeepAdminSampleLeads verifiedSession={verifiedSession} refresh={0}/>);
    await screen.findByText(entry.email);
    fireEvent.click(screen.getByRole("button",{name:"Next"}));
    expect(await screen.findByText("next@example.invalid")).toBeVisible();
    expect(screen.getByText("Page 2 of 2")).toBeVisible();
    fireEvent.click(screen.getByRole("button",{name:"Refresh sample leads"}));
    expect(await screen.findByText("refresh@example.invalid")).toBeVisible();
    await waitFor(()=> expect(request).toHaveBeenCalledTimes(3));
  });
  it("fails closed when the admin session is not verified", async () => {
    render(<KeepAdminSampleLeads verifiedSession={async () => {throw new Error("not an admin");}} refresh={0}/>);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load sample leads");
    expect(request).not.toHaveBeenCalled();
  });
});
