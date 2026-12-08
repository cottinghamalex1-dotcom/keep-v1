import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { issueViewingGrant, verifyViewingGrant } from "../../supabase/functions/keep-publish/access";
import { compose, type Event } from "../../supabase/functions/keep-email/messages";
import { KeepRecipientEditControl, RecipientEditDecision, ProtectYourKeep } from "@/components/keep-recipient-edit";
import { editWindowActive, ownerEditStatus, requestRecipientEdit, recipientEditAction } from "@/lib/keep-recipient-edit";

vi.mock("@/lib/keep-recipient-edit",async()=>{
  const actual=await vi.importActual<typeof import("@/lib/keep-recipient-edit")>("@/lib/keep-recipient-edit");
  return {...actual,ownerEditStatus:vi.fn(),requestRecipientEdit:vi.fn(),recipientEditAction:vi.fn()};
});
afterEach(()=>{cleanup();vi.clearAllMocks();window.history.replaceState(null,"","/");});
const keepId="c82bb773-e2ee-482a-8adc-1d56268a2803";
const secret="secure-viewing-test";
const token="a".repeat(64);
const event:Event={id:keepId,kind:"recipient_edit_request",recipient:"recipient@example.com",customer_email:null,reference:keepId,detail:token,subject:"Replace <old> photo"};
describe("recipient approval",()=>{
  it("distinguishes card-origin grants from share grants without extending viewing access",async()=>{
    const now=Date.now();
    const card=await issueViewingGrant(secret,keepId,now,undefined,true);
    const share=await issueViewingGrant(secret,keepId,now);
    expect((await verifyViewingGrant(secret,card.token,now))?.cardOrigin).toBe(true);
    expect((await verifyViewingGrant(secret,share.token,now))?.cardOrigin).toBeUndefined();
    expect(await verifyViewingGrant(secret,share.token.replace("v1.","v3."),now)).toBeNull();
    expect(await verifyViewingGrant(secret,card.token,now+600001)).toBeNull();
  });
  it("gives only an unexpired approved window editing access",()=>{
    const now=Date.now();
    expect(editWindowActive({status:"unlocked",expiresAt:new Date(now+1).toISOString()},now)).toBe(true);
    expect(editWindowActive({status:"unlocked",expiresAt:new Date(now).toISOString()},now)).toBe(false);
    expect(editWindowActive({status:"pending",expiresAt:new Date(now+86400000).toISOString()},now)).toBe(false);
  });
  it("routes a request to the recipient only and HTML-escapes the reason",()=>{
    const message=compose(event,"Keep <hello@example.com>","support@example.com")!;
    expect(message.to).toEqual(["recipient@example.com"]);
    expect(message.html).toContain("Replace &lt;old&gt; photo");
    expect(message.html).toContain("/recipient?editConsent=request#"+token);
    expect(message.html).not.toContain("recipient_token");
    expect(compose({...event,detail:"bad"}, "hello@example.com","support@example.com")).toBeNull();
  });
  it("requests approval, then shows pending instead of editor access",async()=>{
    vi.mocked(ownerEditStatus).mockResolvedValue({status:"locked"});
    vi.mocked(requestRecipientEdit).mockResolvedValue({status:"pending"});
    render(<KeepRecipientEditControl keepId={keepId}/>);
    fireEvent.click(await screen.findByRole("button",{name:"Request an edit"}));
    fireEvent.change(screen.getByLabelText("What would you like to change?"),{target:{value:"Swap one photo"}});
    fireEvent.click(screen.getByRole("button",{name:"Request recipient approval"}));
    await screen.findByText(/Waiting for recipient approval/);
    expect(requestRecipientEdit).toHaveBeenCalledWith(keepId,"Swap one photo");
    expect(screen.queryByRole("link",{name:"Edit Keep"})).not.toBeInTheDocument();
  });
  it("shows editing only during an approved window",async()=>{
    vi.mocked(ownerEditStatus).mockResolvedValue({status:"unlocked",expiresAt:new Date(Date.now()+60000).toISOString()});
    render(<KeepRecipientEditControl keepId={keepId}/>);
    expect(await screen.findByRole("link",{name:"Edit Keep"})).toHaveAttribute("href","/?edit="+keepId+"&recipientEdit=1");
  });
  it("opens a review without approval; only the explicit recipient click approves",async()=>{
    window.history.replaceState(null,"","/recipient?editConsent=request#"+token);
    vi.mocked(recipientEditAction).mockResolvedValueOnce({status:"review",reason:"Swap a photo"}).mockResolvedValueOnce({status:"approved",expiresAt:new Date(Date.now()+86400000).toISOString()});
    render(<RecipientEditDecision mode="request"/>);
    await screen.findByText("Swap a photo");
    expect(recipientEditAction).toHaveBeenCalledTimes(1);
    expect(recipientEditAction).toHaveBeenCalledWith(token,"recipient-edit-decision",{decision:"review"});
    fireEvent.click(screen.getByRole("button",{name:"Approve 24-hour editing window"}));
    await screen.findByRole("heading",{name:"Editing approved"});
    expect(recipientEditAction).toHaveBeenCalledWith(token,"recipient-edit-decision",{decision:"approve"});
    expect(window.location.hash).toBe("");
  });
  it("does not grant editing when verifying recipient email",async()=>{
    window.history.replaceState(null,"","/recipient?editConsent=verify#"+token);
    vi.mocked(recipientEditAction).mockResolvedValue({status:"verified"});
    render(<RecipientEditDecision mode="verify"/>);
    await screen.findByRole("button",{name:"Confirm my email"});
    expect(recipientEditAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Confirm my email"}));
    await screen.findByRole("heading",{name:"Your Keep is protected"});
    expect(recipientEditAction).toHaveBeenCalledWith(token,"recipient-edit-decision",{decision:"verify"});
  });
  it("enrollment is not required to experience a gift",async()=>{
    vi.mocked(recipientEditAction).mockResolvedValue({status:"needs_email"});
    render(<ProtectYourKeep token="card-grant"/>);
    await screen.findByRole("button",{name:"Protect your Keep"});
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Protect your Keep"}));
    fireEvent.change(screen.getByLabelText("Your email address"),{target:{value:"recipient@example.com"}});
    vi.mocked(recipientEditAction).mockResolvedValue({status:"sent"});
    fireEvent.click(screen.getByRole("button",{name:"Send verification email"}));
    await waitFor(()=>expect(screen.getByText(/Check your inbox/)).toBeInTheDocument());
  });
});
