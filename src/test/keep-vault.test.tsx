import {act,cleanup,fireEvent,render,screen,waitFor,within} from "@testing-library/react";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {KeepRecipientExperience} from "@/components/keep-recipient-experience";
import {KeepRecipientVault,SaveToKeepVault} from "@/components/keep-vault";
import * as vault from "@/lib/keep-vault";
import type {KeepSession} from "@/lib/keep-cloud";
vi.mock("@/lib/keep-vault",()=>({
 VAULT_PATH:"/my-keeps#received",
 beginVaultSave:vi.fn(),pendingVaultCard:vi.fn(),clearVaultCard:vi.fn(),
 saveVaultCard:vi.fn(),listVault:vi.fn(),vaultViewingLink:vi.fn()
}));
const session={user:{id:"recipient",email:"recipient@example.invalid"},access_token:"fake",refresh_token:"fake"} as KeepSession;
const item1={id:"gift-one",savedAt:"2026-12-26T12:00:00Z",recipientName:"Nanny",senderName:"QA sender",coverUrl:"/fictional-cover.jpg",occasion:"Birthday"};
const item2={id:"gift-two",savedAt:"2026-12-25T12:00:00Z",recipientName:"Nanny",senderName:"Family",occasion:"Gratitude"};
beforeEach(()=>{
 localStorage.clear();
 vi.clearAllMocks();
 vi.mocked(vault.pendingVaultCard).mockReturnValue(null);
 vi.mocked(vault.listVault).mockResolvedValue({items:[item1,item2],nextOffset:null});
 vi.spyOn(HTMLMediaElement.prototype,"play").mockRejectedValue(new Error("NotAllowed"));
 vi.spyOn(HTMLMediaElement.prototype,"pause").mockImplementation(()=>{});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();localStorage.clear();});
describe("recipient's private vault",()=>{
 it("leaves the original first viewing unchanged and offers saving beside thank you only afterwards",async()=>{
  const view=render(<KeepRecipientExperience name="Nanny" from="QA" visitId="qa-private" renderedVideoUrl="/fixture.mp4"
    messageParagraphs={["Fictional test"]} recipientVault={<SaveToKeepVault token="v3.card"/>}/>);
  await act(async()=>{});
  expect(screen.queryByRole("button",{name:"Add to my private vault"})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:/^Experience your Keep/}));
  expect(screen.queryByRole("button",{name:"Add to my private vault"})).not.toBeInTheDocument();
  fireEvent.ended(view.container.querySelector("video")!);
  const save=screen.getByRole("button",{name:"Add to my private vault"});
  expect(screen.getByRole("button",{name:"Send a thank you"})).toBeInTheDocument();
  fireEvent.click(save);expect(vault.beginVaultSave).toHaveBeenCalledWith("v3.card");
  fireEvent.click(screen.getByRole("button",{name:"Experience it in a new way"}));
  expect(screen.getByRole("button",{name:"Add to my private vault"})).toBeInTheDocument();
  expect(screen.getByRole("button",{name:"Hear their words"})).toBeInTheDocument();
  expect(screen.getByRole("button",{name:"Read their letter"})).toBeInTheDocument();
 });
 it("renews a fresh card save grant after long playback before entering account flow",async()=>{
  const renew=vi.fn().mockResolvedValue("v3.fresh");
  render(<SaveToKeepVault token="v3.expired" renew={renew}/>);
  fireEvent.click(screen.getByRole("button",{name:"Add to my private vault"}));
  await waitFor(()=>expect(vault.beginVaultSave).toHaveBeenCalledWith("v3.fresh"));
  expect(vault.beginVaultSave).not.toHaveBeenCalledWith("v3.expired");
 });
 it("asks for a retap if private renewal is no longer available",async()=>{
  render(<SaveToKeepVault token="v3.expired" renew={vi.fn().mockRejectedValue(new Error("expired"))}/>);
  fireEvent.click(screen.getByRole("button",{name:"Add to my private vault"}));
  expect(await screen.findByRole("alert")).toHaveTextContent("Tap your card again");
  expect(vault.beginVaultSave).not.toHaveBeenCalled();
 });
 it("lists the account's received gifts with selected covers and a creator CTA",async()=>{
  render(<KeepRecipientVault session={session} onSignOut={vi.fn()}/>);
  await waitFor(()=>expect(screen.getAllByRole("heading",{name:"A Keep for Nanny"})).toHaveLength(2));
  expect(screen.getByText("From QA sender")).toBeInTheDocument();
  expect(screen.getByText("From Family")).toBeInTheDocument();
  expect(screen.getAllByRole("button",{name:"Experience Keep"})).toHaveLength(2);
  expect(screen.getAllByRole("button",{name:"Share for 10 minutes"})).toHaveLength(2);
  expect(screen.getByRole("link",{name:"Create a Keep"})).toHaveAttribute("href","/shop");
  expect(vault.listVault).toHaveBeenCalledWith(session);
 });
 it("requires deliberate confirmation after authentication and saves idempotently",async()=>{
  vi.mocked(vault.pendingVaultCard).mockReturnValue("v3.card");
  vi.mocked(vault.saveVaultCard).mockResolvedValue(undefined);
  render(<KeepRecipientVault session={session} onSignOut={vi.fn()}/>);
  expect(screen.getByText(/recipient@example.invalid/)).toBeInTheDocument();
  expect(vault.saveVaultCard).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Save to my vault"}));
  await waitFor(()=>expect(vault.saveVaultCard).toHaveBeenCalledWith("v3.card",session));
  expect(await screen.findByText(/saved to your private vault/)).toBeInTheDocument();
  expect(screen.queryByRole("button",{name:"Save to my vault"})).not.toBeInTheDocument();
 });
 it("makes no save when the customer declines",async()=>{
  vi.mocked(vault.pendingVaultCard).mockReturnValue("v3.card");
  render(<KeepRecipientVault session={session} onSignOut={vi.fn()}/>);
  fireEvent.click(screen.getByRole("button",{name:"Not now"}));
  expect(vault.clearVaultCard).toHaveBeenCalled();
  expect(vault.saveVaultCard).not.toHaveBeenCalled();
 });
 it("offers safe manual copy if clipboard access is denied",async()=>{
  vi.mocked(vault.vaultViewingLink).mockResolvedValue("https://example.invalid/recipient?view=v1.temporary");
  render(<KeepRecipientVault session={session} onSignOut={vi.fn()}/>);
  const first=(await screen.findAllByRole("article"))[0]!;
  fireEvent.click(within(first).getByRole("button",{name:"Share for 10 minutes"}));
  expect(await screen.findByRole("textbox",{name:/Copy this temporary link/})).toHaveValue("https://example.invalid/recipient?view=v1.temporary");
  expect(vault.vaultViewingLink).toHaveBeenCalledWith("gift-one",session,"share");
 });
});
