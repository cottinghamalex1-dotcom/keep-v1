import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { KeepNotificationSettingsPanel } from "@/components/keep-notification-settings";
import { loadKeepNotificationSettings, saveKeepNotificationSettings } from "@/lib/keep-gift-activity";
import { firstOpenEmail, parseReadyEmails, readyEmail, readyNotificationLocked, shouldNotifyFirstOpen } from "../../supabase/functions/keep-gift-events/notifications";
vi.mock("@/lib/keep-gift-activity",()=>({loadKeepNotificationSettings:vi.fn(),saveKeepNotificationSettings:vi.fn()}));
vi.mock("@/lib/keep-cloud",()=>({readKeepSession:()=>({user:{email:"creator@example.com"}})}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
const defaults={readyEmails:[],readyState:"pending" as const,firstOpen:false,firstOpenState:"pending" as const,firstExperiencedAt:null,emailConfigured:true};
describe("optional gift notifications",()=>{
  it("validates, normalizes and deduplicates the creator-selected addresses",()=>{
    expect(parseReadyEmails(["A@example.com"," a@example.com ","b@example.com"])).toEqual(["a@example.com","b@example.com"]);
    expect(parseReadyEmails(["bad"])).toBeNull();
    expect(parseReadyEmails(Array(11).fill("a@example.com"))).toBeNull();
    expect(parseReadyEmails([])).toEqual([]);
  });
  it("sends first-open only after opt-in and never repeats a sent or ambiguous attempt",()=>{
    const early="2026-11-29T13:00:00Z",late="2026-11-29T14:00:00Z";
    expect(shouldNotifyFirstOpen(null,late,"pending")).toBe(false);
    expect(shouldNotifyFirstOpen(late,early,"pending")).toBe(false);
    expect(shouldNotifyFirstOpen(early,late,"pending")).toBe(true);
    for(const state of ["sending","sent","unknown"] as const){
      expect(readyNotificationLocked(state)).toBe(true);
      expect(shouldNotifyFirstOpen(early,late,state)).toBe(false);
    }
  });
  it("does not reveal any private viewing link or claim to know the viewer",()=>{
    expect(readyEmail().text).not.toContain("/recipient");
    expect(firstOpenEmail().text).toContain("someone opened");
    expect(firstOpenEmail().text).not.toContain("/recipient");
  });
  it("defaults to no notifications, saves only explicit preferences, and offers creator inclusion",async()=>{
    vi.mocked(loadKeepNotificationSettings).mockResolvedValue(defaults);
    vi.mocked(saveKeepNotificationSettings).mockResolvedValue({...defaults,readyEmails:["creator@example.com","helper@example.com"],firstOpen:true});
    render(<KeepNotificationSettingsPanel keepId="keep-1" allowReadyNotifications={true}/>);
    fireEvent.click(screen.getByRole("button",{name:/Notifications/}));
    const check=await screen.findByRole("checkbox");
    expect(check).not.toBeChecked();
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(saveKeepNotificationSettings).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Include me"}));
    fireEvent.change(screen.getByRole("textbox"),{target:{value:"creator@example.com, helper@example.com"}});
    fireEvent.click(check);
    fireEvent.click(screen.getByRole("button",{name:"Save notification preferences"}));
    await waitFor(()=>expect(saveKeepNotificationSettings).toHaveBeenCalledWith("keep-1",["creator@example.com","helper@example.com"],true));
    expect(await screen.findByRole("button",{name:"Preferences saved"})).toBeInTheDocument();
  });
  it("shows only the first-experience opt-in for solo Keeps and clears any pending ready recipients on save",async()=>{
    vi.mocked(loadKeepNotificationSettings).mockResolvedValue({...defaults,readyEmails:["helper@example.com"]});
    vi.mocked(saveKeepNotificationSettings).mockResolvedValue({...defaults,firstOpen:true});
    render(<KeepNotificationSettingsPanel keepId="keep-1" variant="library" allowReadyNotifications={false}/>);
    fireEvent.click(screen.getByRole("button",{name:/Notifications/}));
    const check=await screen.findByRole("checkbox",{name:/Tell me when my Keep is first experienced/});
    expect(screen.queryByText("Let everyone know when it’s ready")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Include me"})).not.toBeInTheDocument();
    expect(check).not.toBeChecked();
    fireEvent.click(check);
    fireEvent.click(screen.getByRole("button",{name:"Save notification preferences"}));
    await waitFor(()=>expect(saveKeepNotificationSettings).toHaveBeenCalledWith("keep-1",[],true));
    expect(await screen.findByRole("button",{name:"Preferences saved"})).toBeInTheDocument();
  });
  it("locks sent ready notices and prior first experiences",async()=>{
    vi.mocked(loadKeepNotificationSettings).mockResolvedValue({...defaults,readyEmails:["helper@example.com"],readyState:"sent",firstExperiencedAt:"2026-11-29T13:00:00Z"});
    render(<KeepNotificationSettingsPanel keepId="keep-1" allowReadyNotifications={true}/>);
    fireEvent.click(screen.getByRole("button",{name:/Notifications/}));
    expect(await screen.findByRole("textbox")).toBeDisabled();
    expect(screen.getByRole("checkbox")).toBeDisabled();
    expect(screen.getByText("Ready notifications sent.")).toBeInTheDocument();
  });
});
