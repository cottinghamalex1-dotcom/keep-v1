import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { KeepRemoteMediaContributor } from "@/components/keep-remote-media-contributor";
import { KeepRemoteInviteManager } from "@/components/keep-remote-invite-manager";
import { newProject } from "@/lib/keep-project";
import { prepareRemoteMoment } from "@/lib/keep-remote-media-prep";
import { createRemoteInvite, releaseRemoteScript, listRemoteInvites, listRemoteMedia, uploadRemoteMedia } from "@/lib/keep-remote";

import { activeKeepSession, saveCloudDraft } from "@/lib/keep-cloud";

vi.mock("@/lib/keep-remote",()=>({
  listRemoteInvites:vi.fn(),listRemoteMedia:vi.fn(),uploadRemoteMedia:vi.fn(),
  createRemoteInvite:vi.fn(),releaseRemoteScript:vi.fn(),revokeRemoteInvite:vi.fn()
}));
vi.mock("@/lib/keep-cloud",()=>({
  activeKeepSession:vi.fn(),saveCloudDraft:vi.fn()
}));
beforeEach(()=>{
  vi.spyOn(window,"scrollTo").mockImplementation(()=>{});
  vi.stubGlobal("URL",class extends URL {
    static createObjectURL=vi.fn(()=>"blob:local-preview");
    static revokeObjectURL=vi.fn();
  });
});
afterEach(()=>{cleanup();vi.clearAllMocks();vi.unstubAllGlobals();vi.restoreAllMocks();});

it("requires framing review before sending and preserves the chosen focus and zoom",async()=>{
  vi.mocked(uploadRemoteMedia).mockResolvedValue({saved:true,mediaId:"abc",count:2,emailSent:false});
  const updated=vi.fn();
  const busy=vi.fn();
  render(<KeepRemoteMediaContributor token="private-invite" mediaCount={1} onUploaded={updated} onBusyChange={busy}/>);
  const photo=new File(["this is a test photo"],"family.jpg",{type:"image/jpeg"});
  fireEvent.change(screen.getByLabelText("Choose photos and videos"),{target:{files:[photo]}});
  expect(await screen.findByRole("dialog")).toBeInTheDocument();
  expect(screen.getByText("Photo 1 of 1")).toBeInTheDocument();
  expect(busy).toHaveBeenLastCalledWith(true);
  expect(uploadRemoteMedia).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByRole("group",{name:"Reposition photo 1"}),{key:"ArrowLeft"});
  fireEvent.click(screen.getByRole("button",{name:"Zoom in"}));
  fireEvent.click(screen.getByRole("button",{name:"Finish & send"}));
  await waitFor(()=>expect(uploadRemoteMedia).toHaveBeenCalledWith("private-invite",photo,"image",undefined,"moment",undefined,{focusX:55,focusY:50,zoom:1.13}));
  expect(updated).toHaveBeenCalledWith(2);
  expect(await screen.findByText(/moment sent successfully|moments sent successfully/)).toBeTruthy();
  expect(busy).toHaveBeenLastCalledWith(false);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:local-preview");
});

it("reviews every selected moment in order and cancels without sending",async()=>{
  const busy=vi.fn();
  render(<KeepRemoteMediaContributor token="private-invite" mediaCount={0} onUploaded={vi.fn()} onBusyChange={busy}/>);
  const files=[new File(["photo"],"family.jpg",{type:"image/jpeg"}),new File(["video"],"clip.mov",{type:"video/quicktime"})];
  fireEvent.change(screen.getByLabelText("Choose photos and videos"),{target:{files}});
  expect(await screen.findByText("Photo 1 of 2")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Next moment"}));
  expect(screen.getByText("Video 2 of 2")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Previous moment"}));
  expect(screen.getByText("Photo 1 of 2")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Close"}));
  expect(uploadRemoteMedia).not.toHaveBeenCalled();
  expect(busy).toHaveBeenLastCalledWith(false);
});

it("preserves a small photo without destructive processing",async()=>{
  const photo=new File(["small"],"memory.jpg",{type:"image/jpeg"});
  const result=await prepareRemoteMoment(photo);
  expect(result.kind).toBe("image");
  expect(result.file).toBe(photo);
});

it("lets the creator review and select shared moments before importing",async()=>{
  vi.mocked(listRemoteInvites).mockResolvedValue({
    notificationsEnabled:false,
    invites:[{id:"invite-one",contributorId:"a",contributorName:"Diane",total:1,completed:1,expiresAt:"2026-12-15T00:00:00Z",emailSent:false,mediaCount:1}]
  });
  vi.mocked(listRemoteMedia).mockResolvedValue({media:[{
    id:"photo-1",kind:"image",contributorName:"Diane",contributorId:"a",
    name:"family.jpg",mimeType:"image/jpeg",bytes:500,durationSec:null,
    signedUrl:"https://example.com/photo",uploadedAt:"2026-11-14T12:00:00Z",framing:{focusX:72,focusY:35,zoom:1.22}
  }]});
  const onImportMedia=vi.fn().mockResolvedValue(1);
  const project={...newProject(),publicationId:"keep-id",recipientName:"Mom",voiceMode:"together" as const,
    voiceRecordingLocation:"remote" as const,contributors:[{id:"a",name:"Diane"},{id:"b",name:"Caren"}],
    messageParagraphs:["Happy birthday","You are loved"],paragraphSpeakers:["a","b"]};
  render(<KeepRemoteInviteManager project={project} onContinue={vi.fn()} onCombine={vi.fn()}
    onImportMedia={onImportMedia} combining={false} onBack={vi.fn()}/>);
  fireEvent.click(screen.getByRole("button",{name:/Continue to photos/}));
  await waitFor(()=>expect(screen.getByText(/1 photo or video received/)).toBeTruthy());
  fireEvent.click(screen.getByRole("button",{name:/Review shared moments/}));
  await waitFor(()=>expect(screen.getByText("family.jpg")).toBeTruthy());
  fireEvent.click(screen.getByRole("button",{name:/Add 1 selected moment/}));
  await waitFor(()=>expect(onImportMedia).toHaveBeenCalledOnce());
  expect(onImportMedia.mock.calls[0]?.[0][0]).toMatchObject({id:"photo-1",framing:{focusX:72,focusY:35,zoom:1.22}});
});


const groupProject={...newProject(),publicationId:"keep-id",recipientName:"Mom",voiceMode:"together" as const,
  voiceRecordingLocation:"remote" as const,contributors:[{id:"a",name:"Alex"},{id:"b",name:"Kristen"}],
  messageParagraphs:["Happy birthday","You are loved"],paragraphSpeakers:["a","b"]};
const readyInvite=(id:string,name:string)=>({id:`invite-${id}`,contributorId:id,contributorName:name,total:1,completed:1,
  expiresAt:"2099-12-15T00:00:00Z",emailSent:false,mediaCount:0});

it("does not silently skip photos when a creator jumps straight to Finish", async () => {
  vi.mocked(listRemoteInvites).mockResolvedValue({invites:[{...readyInvite("a","Alex"),mediaCount:1},readyInvite("b","Kristen")]});
  vi.mocked(listRemoteMedia).mockResolvedValue({media:[{
    id:"photo-1",kind:"image",contributorName:"Alex",contributorId:"a",name:"family.jpg",mimeType:"image/jpeg",bytes:500,
    durationSec:null,signedUrl:"https://example.com/photo",uploadedAt:"2026-12-03T00:00:00Z"
  }]});
  const onCombine=vi.fn().mockResolvedValue(undefined), onImportMedia=vi.fn().mockResolvedValue(1), onMediaReviewConfirmed=vi.fn();
  render(<KeepRemoteInviteManager project={groupProject} initialStep={2} onContinue={vi.fn()} onCombine={onCombine}
    onImportMedia={onImportMedia} onMediaReviewConfirmed={onMediaReviewConfirmed} onBack={vi.fn()} combining={false}/>);
  await waitFor(()=>expect(screen.getByText("2 of 2 voices ready")).toBeTruthy());
  fireEvent.click(screen.getByRole("button",{name:"Bring every voice together"}));
  expect(onCombine).not.toHaveBeenCalled();
  await screen.findByText("family.jpg");
  fireEvent.click(screen.getByRole("button",{name:"Add 1 selected moment"}));
  await waitFor(()=>expect(onMediaReviewConfirmed).toHaveBeenCalledOnce());
  await waitFor(()=>expect(screen.getByRole("button",{name:"Continue to finish"})).not.toBeDisabled());
  fireEvent.click(screen.getByRole("button",{name:"Continue to finish"}));
  fireEvent.click(screen.getByRole("button",{name:"Bring every voice together"}));
  expect(onCombine).toHaveBeenCalledOnce();
});
it("prompts the creator to text each guest when all words are approved and recording unlocks",async()=>{
  const recorded={...readyInvite("a","Alex"),reviewRequired:true,approvedAt:"2026-12-01",creativeBaseParts:[{index:0,text:"Happy birthday"}],parts:[{index:0,text:"Happy birthday"}]};
  const guest={...readyInvite("b","Kristen"),completed:0,reviewRequired:true,approvedAt:"2026-12-01",creativeBaseParts:[{index:1,text:"You are loved"}],parts:[{index:1,text:"You are loved"}],url:"https://example.com/original-private"};
  vi.mocked(listRemoteInvites).mockResolvedValue({invites:[recorded,guest]});
  render(<KeepRemoteInviteManager project={{...groupProject,collaborativeCreative:true,occasion:"Mother's Day"}} onContinue={vi.fn()} onCombine={vi.fn()}
    onImportMedia={vi.fn()} combining={false} onBack={vi.fn()}/>);
  const notify=await screen.findByRole("region",{name:"Notify contributors for recording"});
  fireEvent.click(within(notify).getByRole("button",{name:"Text Kristen"}));
  expect((screen.getByRole("textbox",{name:"Your message"}) as HTMLTextAreaElement).value).toContain("Mom on Mother's Day");
  expect(screen.getByRole("link",{name:"Open text message"})).toHaveAttribute("href",expect.stringContaining(encodeURIComponent(guest.url)));
  expect(createRemoteInvite).not.toHaveBeenCalled();
});

it("does not prompt for recording before every contributor approves, or after their voice is saved",async()=>{
  const recorded={...readyInvite("a","Alex"),reviewRequired:true,approvedAt:"2026-12-01",creativeBaseParts:[{index:0,text:"Happy birthday"}],parts:[{index:0,text:"Happy birthday"}]};
  const guest={...readyInvite("b","Kristen"),completed:0,reviewRequired:true,approvedAt:null,creativeBaseParts:[{index:1,text:"You are loved"}],parts:[{index:1,text:"You are loved"}],url:"https://example.com/original-private"};
  vi.mocked(listRemoteInvites).mockResolvedValue({invites:[recorded,guest]});
  const view=render(<KeepRemoteInviteManager project={{...groupProject,collaborativeCreative:true}} onContinue={vi.fn()} onCombine={vi.fn()}
    onImportMedia={vi.fn()} combining={false} onBack={vi.fn()}/>);
  await screen.findByRole("region",{name:"Kristen’s recording"});
  expect(screen.queryByRole("region",{name:"Notify contributors for recording"})).not.toBeInTheDocument();
  vi.mocked(listRemoteInvites).mockResolvedValue({invites:[recorded,{...guest,completed:1,approvedAt:"2026-12-01"}]});
  fireEvent.click(screen.getByRole("button",{name:"Refresh"}));
  await screen.findByText("Everyone’s voice is ready.");
  expect(screen.queryByRole("region",{name:"Notify contributors for recording"})).not.toBeInTheDocument();
  view.unmount();
});

it("shows only the active step, keeps the highlighted navigation, and allows photos while voices are pending",async()=>{
  vi.mocked(listRemoteInvites).mockResolvedValue({invites:[readyInvite("a","Alex")],notificationsEnabled:true});
  const onContinue=vi.fn(), onCombine=vi.fn();
  render(<KeepRemoteInviteManager project={groupProject} onContinue={onContinue} onCombine={onCombine}
    onImportMedia={vi.fn()} combining={false} onBack={vi.fn()}/>);
  expect(screen.queryByText(/CREATE TOGETHER · FROM ANYWHERE/)).toBeNull();
  expect(screen.getByRole("button",{name:/1. Voices/})).toHaveAttribute("aria-current","step");
  expect(screen.queryByText("Shared moments.")).toBeNull();
  expect(screen.queryByText("Bring it together.")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:/Continue to photos/}));
  expect(screen.getByRole("button",{name:/2. Photos/})).toHaveAttribute("aria-current","step");
  expect(screen.queryByText("Record or invite.")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:/Continue to finish/}));
  expect(screen.getByRole("button",{name:/3. Finish/})).toHaveAttribute("aria-current","step");
  await waitFor(()=>expect(screen.getByText("1 of 2 voices ready")).toBeTruthy());
  fireEvent.click(screen.getByRole("button",{name:"Continue with photos"}));
  expect(onContinue).toHaveBeenCalledOnce();
  expect(onCombine).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:/1. Voices/}));
  expect(screen.getByRole("button",{name:/Invite Kristen/})).toBeTruthy();
});

it("combines only when every voice is ready",async()=>{
  vi.mocked(listRemoteInvites).mockResolvedValue({invites:[readyInvite("a","Alex"),readyInvite("b","Kristen")],notificationsEnabled:true});
  const onCombine=vi.fn().mockResolvedValue(undefined), onContinue=vi.fn();
  render(<KeepRemoteInviteManager project={groupProject} onContinue={onContinue} onCombine={onCombine}
    onImportMedia={vi.fn()} combining={false} onBack={vi.fn()}/>);
  fireEvent.click(screen.getByRole("button",{name:/3. Finish/}));
  await waitFor(()=>expect(screen.getByText("2 of 2 voices ready")).toBeTruthy());
  fireEvent.click(screen.getByRole("button",{name:"Bring every voice together"}));
  expect(onCombine).toHaveBeenCalledOnce();
  expect(onContinue).not.toHaveBeenCalled();
});

it("offers separate record and invite actions and retains private links while navigating",async()=>{
  vi.mocked(listRemoteInvites).mockResolvedValue({invites:[],notificationsEnabled:true});
  vi.mocked(activeKeepSession).mockResolvedValue({access_token:"session"} as Awaited<ReturnType<typeof activeKeepSession>>);
  vi.mocked(saveCloudDraft).mockResolvedValue(undefined as Awaited<ReturnType<typeof saveCloudDraft>>);
  vi.mocked(createRemoteInvite).mockResolvedValue({url:"https://example.com/private",expiresAt:"2099-12-15T00:00:00Z"});
  render(<KeepRemoteInviteManager project={groupProject} onContinue={vi.fn()} onCombine={vi.fn()}
    onImportMedia={vi.fn()} combining={false} onBack={vi.fn()}/>);
  const kristen=screen.getByRole("region",{name:"Kristen’s recording"});
  expect(within(kristen).getByRole("button",{name:"Record here"})).toBeTruthy();
  fireEvent.click(within(kristen).getByRole("button",{name:"Invite Kristen"}));
  await waitFor(()=>expect(within(kristen).getByRole("button",{name:"Share by text"})).toBeTruthy());
  await waitFor(()=>expect(screen.getByRole("button",{name:/Continue to photos/})).not.toBeDisabled());
  expect(createRemoteInvite).toHaveBeenCalledWith(expect.objectContaining({contributorId:"b",creatorName:"Alex"}));
  fireEvent.click(screen.getByRole("button",{name:/Continue to photos/}));
  fireEvent.click(screen.getByRole("button",{name:/Back to voices/}));
  const restored=screen.getByRole("region",{name:"Kristen’s recording"});
  expect(within(restored).getByRole("link",{name:"Record here"})).toHaveAttribute("href","https://example.com/private");
  expect(within(restored).getByRole("button",{name:"Copy invite"})).toBeTruthy();
});


it("includes the selected occasion in recording shares and copied invitations",async()=>{
  const url="https://example.com/private";
  vi.mocked(listRemoteInvites).mockResolvedValue({invites:[{...readyInvite("b","Kristen"),completed:0,url}]});
  const share=vi.fn().mockResolvedValue(undefined);
  const copy=vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", {...navigator, share, clipboard:{writeText:copy}});
  render(<KeepRemoteInviteManager project={{...groupProject,occasion:"Mother's Day"}} onContinue={vi.fn()} onCombine={vi.fn()}
    onImportMedia={vi.fn()} combining={false} onBack={vi.fn()}/>);
  const kristen=screen.getByRole("region",{name:"Kristen’s recording"});
  fireEvent.click(await within(kristen).findByRole("button",{name:"Share by text"}));
  const message=`Hi Kristen! Alex is making a special Keep for Mom on Mother's Day and would love your voice and a few photos or short video memories, if you have them. This private link walks you through the recording and sharing steps—no app or login needed: ${url}`;
  await waitFor(()=>expect(share).toHaveBeenCalledWith({text:message}));
  fireEvent.click(within(kristen).getByRole("button",{name:"Copy invite"}));
  await waitFor(()=>expect(copy).toHaveBeenCalledWith(message));
});

it("releases the guest's attributed script to their original creative link without generating a new invite",async()=>{
  const guest={...readyInvite("b","Kristen"),total:0,completed:0,creativeStory:{relationship:"daughter",answers:[],written:"My memories",completed:true}};
  vi.mocked(listRemoteInvites).mockResolvedValue({invites:[guest]});
  vi.mocked(activeKeepSession).mockResolvedValue({access_token:"session"} as Awaited<ReturnType<typeof activeKeepSession>>);
  vi.mocked(saveCloudDraft).mockResolvedValue(undefined);
  vi.mocked(releaseRemoteScript).mockResolvedValue({released:true});
  render(<KeepRemoteInviteManager project={{...groupProject,collaborativeCreative:true}} onContinue={vi.fn()} onCombine={vi.fn()} onImportMedia={vi.fn()} combining={false} onBack={vi.fn()}/>);
  fireEvent.click(await screen.findByRole("button",{name:"Share speaking parts with contributors"}));
  await waitFor(()=>expect(releaseRemoteScript).toHaveBeenCalledWith(expect.objectContaining({contributorId:"b",parts:[{index:1,text:"You are loved"}]})));
  expect(createRemoteInvite).not.toHaveBeenCalled();
  await screen.findByText(/same private links/);
});

it("opens shared moments directly from the creator handoff and proceeds to combining the saved voices",async()=>{
  vi.mocked(listRemoteInvites).mockResolvedValue({invites:[readyInvite("a","Alex"),readyInvite("b","Kristen")]});
  const onCombine=vi.fn();
  render(<KeepRemoteInviteManager project={groupProject} initialStep={1} onContinue={vi.fn()} onCombine={onCombine} onImportMedia={vi.fn()} onBack={vi.fn()} combining={false}/>);
  expect(screen.getByRole("button",{name:/2. Photos/})).toHaveAttribute("aria-current","step");
  expect(screen.getByText("Shared moments.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Continue to finish"}));
  fireEvent.click(await screen.findByRole("button",{name:"Bring every voice together"}));
  expect(onCombine).toHaveBeenCalledOnce();
});


it("removes selected moments during remote framing and uploads only the remaining file", async()=>{
  const busy=vi.fn();
  const onUploaded=vi.fn();
  vi.mocked(uploadRemoteMedia).mockResolvedValue({saved:true,mediaId:"kept",count:1,emailSent:false});
  render(<KeepRemoteMediaContributor token="delete-remote-review" mediaCount={0} onUploaded={onUploaded} onBusyChange={busy}/>);
  const photo=new File(["keep"],"keep.jpg",{type:"image/jpeg"});
  const removed=new File(["delete"],"remove.jpg",{type:"image/jpeg"});
  fireEvent.change(screen.getByLabelText("Choose photos and videos"),{target:{files:[removed,photo]}});
  await screen.findByText("Photo 1 of 2");
  fireEvent.click(screen.getByRole("button",{name:"Delete photo"}));
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button",{name:"Delete photo"}));
  expect(screen.getByText("Photo 1 of 1")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Finish & send"}));
  await waitFor(()=>expect(uploadRemoteMedia).toHaveBeenCalledOnce());
  expect(uploadRemoteMedia.mock.calls[0]?.[1]).toBe(photo);
  await waitFor(()=>expect(busy).toHaveBeenLastCalledWith(false));
});

it("returns to the selection screen when a contributor deletes the last moment", async()=>{
  const busy=vi.fn();
  render(<KeepRemoteMediaContributor token="delete-last-remote-review" mediaCount={0} onUploaded={vi.fn()} onBusyChange={busy}/>);
  const photo=new File(["delete"],"remove.jpg",{type:"image/jpeg"});
  fireEvent.change(screen.getByLabelText("Choose photos and videos"),{target:{files:[photo]}});
  await screen.findByText("Photo 1 of 1");
  fireEvent.click(screen.getByRole("button",{name:"Delete photo"}));
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button",{name:"Delete photo"}));
  await waitFor(()=>expect(screen.getByRole("button",{name:"Choose photos or videos"})).toBeEnabled());
  expect(busy).toHaveBeenLastCalledWith(false);
  expect(uploadRemoteMedia).not.toHaveBeenCalled();
});

it("shows the slower photo pace and the suggested share for a remote contributor",()=>{
  render(<KeepRemoteMediaContributor token="private-invite" mediaCount={0} onUploaded={vi.fn()} contributorCount={3} totalWordCount={300}/>);
  expect(screen.getByText("3–6")).toBeInTheDocument();
  expect(screen.getByText(/9–18 moments for the whole Keep, divided across 3 contributors/)).toBeInTheDocument();
  expect(screen.getByText(/photo about every 5–10 seconds of narration/)).toBeInTheDocument();
});
