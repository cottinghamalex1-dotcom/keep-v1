import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { KeepAdminAiRepairs } from "@/components/keep-admin-ai-repairs";
import { keepCommerceRequest } from "@/lib/keep-commerce-client";

vi.mock("@/lib/keep-commerce-client", () => ({keepCommerceRequest:vi.fn()}));
const session = {access_token:"test",refresh_token:"test",user:{id:"admin"}};
const keepId="12345678-1234-1234-1234-123456789012", ticketId="12345678-1234-1234-1234-123456789013";
const verifiedSession=async()=>session;
afterEach(()=>{cleanup();vi.clearAllMocks();});
describe("AI repair admin activity",()=>{
  it("loads exact Keep and ticket history and shows verification details",async()=>{
    vi.mocked(keepCommerceRequest).mockResolvedValue([{
      id:"repair", keep_id:keepId, owner_id:"owner", category:"backup",stage:"restore",
      status:"repaired",events:[{at:new Date().toISOString(),code:"verified:backup"}],
      ticket_id:ticketId,created_at:new Date().toISOString(),updated_at:new Date().toISOString(),
    }]);
    render(<KeepAdminAiRepairs keepId={keepId} ticketId={ticketId} verifiedSession={verifiedSession} onOpenTicket={()=>{}}/>);
    await screen.findByText("Saving or account backup");
    expect(vi.mocked(keepCommerceRequest).mock.calls[0]![0]).toContain("&keep_id=eq."+keepId);
    expect(vi.mocked(keepCommerceRequest).mock.calls[0]![0]).toContain("&ticket_id=eq."+ticketId);
    fireEvent.click(screen.getByText("Saving or account backup"));
    expect(screen.getByText("Verified correction · backup")).toBeTruthy();
  });
  it("includes expired running sessions in the interrupted filter",async()=>{
    vi.mocked(keepCommerceRequest).mockResolvedValue([]);
    render(<KeepAdminAiRepairs verifiedSession={verifiedSession} onOpenTicket={()=>{}}/>);
    await waitFor(()=>expect(keepCommerceRequest).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText("AI repair status"),{target:{value:"interrupted"}});
    await waitFor(()=>expect(vi.mocked(keepCommerceRequest).mock.calls.at(-1)?.[0]).toContain("status.eq.interrupted,and(status.eq.running,updated_at.lt."));
  });
});
