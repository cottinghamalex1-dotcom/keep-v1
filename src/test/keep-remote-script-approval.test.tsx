import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeepRemoteScriptApproval, matchesReview, finishedCollaborationParagraphs } from "@/components/keep-remote-script-approval";
import { KeepRemoteScriptReview } from "@/components/keep-remote-creative-guest";
import { newProject } from "@/lib/keep-project";
import { activeKeepSession, saveCloudDraft } from "@/lib/keep-cloud";
import { listRemoteInvites, shareScriptForReview, reviewRemoteParts, type RemoteInviteStatus, type RemoteInviteDetails } from "@/lib/keep-remote";
vi.mock("@/lib/keep-cloud",()=>({activeKeepSession:vi.fn(),saveCloudDraft:vi.fn()}));
vi.mock("@/lib/keep-remote",()=>({listRemoteInvites:vi.fn(),shareScriptForReview:vi.fn(),reviewRemoteParts:vi.fn()}));
const project={...newProject(),active:true,publicationId:"keep",voiceMode:"together" as const,voiceRecordingLocation:"remote" as const,collaborativeCreative:true,recipientName:"Nanny",contributors:[{id:"alex",name:"Alex"},{id:"mom",name:"Mom"}],messageParagraphs:["My words","Mom's words"],paragraphSpeakers:["alex","mom"]};
const row=(id:string,text:string,index:number,approved:boolean):RemoteInviteStatus=>({id,contributorId:id,contributorName:id,total:1,completed:0,expiresAt:"2027-01-01",emailSent:false,mediaCount:0,reviewRequired:true,approvedAt:approved?"2026-11-28":null,creativeBaseParts:[{index,text}],parts:[{index,text}],url:"https://keep-v1.vercel.app/contribute?invite=private"});
beforeEach(()=>vi.clearAllMocks());
afterEach(cleanup);
describe("shared transcript approval",()=>{
  it("publishes from transcript review, waits for every approval, and imports guests' edits before recording",async()=>{
    const me=row("alex","My words",0,true);
    const pending=row("mom","Mom's words",1,false);
    const done={...pending,approvedAt:"2026-11-28",parts:[{index:1,text:"Mom's own edit"}]};
    vi.mocked(listRemoteInvites).mockResolvedValueOnce({invites:[]}).mockResolvedValueOnce({invites:[me,pending]}).mockResolvedValue({invites:[me,done]});
    vi.mocked(activeKeepSession).mockResolvedValue({access_token:"test",user:{id:"owner"}} as never);
    vi.mocked(saveCloudDraft).mockResolvedValue(undefined);
    vi.mocked(shareScriptForReview).mockResolvedValue({released:true});
    const next=vi.fn();
    render(<KeepRemoteScriptApproval project={project} onContinue={next} onBack={()=>{}}/>);
    await screen.findByText("0 of 2 approved");
    expect(screen.getByRole("list",{name:"Final speaking order"})).toHaveTextContent("1.Alex2.Mom");
    expect(screen.getByRole("button",{name:"Edit order"})).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:/Approve my words & share for review/}));
    await screen.findByText("1 of 2 approved");
    expect(screen.queryByRole("button",{name:"Edit order"})).not.toBeInTheDocument();
    expect(shareScriptForReview).toHaveBeenCalledWith("keep","Nanny",project.occasion);
    expect(screen.getByRole("button",{name:/Waiting for everyone to approve/})).toBeDisabled();
    expect(screen.getByRole("button",{name:"Text Mom"})).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Refresh"}));
    await screen.findByText("2 of 2 approved");
    expect(screen.getByText("Mom's own edit")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Continue to recording"}));
    await waitFor(()=>expect(next).toHaveBeenCalledWith(["My words","Mom's own edit"]));
  });
  it("prepares an editable review text with the occasion and the original private link",async()=>{
    const me=row("alex","My words",0,true);
    const pending=row("mom","Mom's words",1,false);
    vi.mocked(listRemoteInvites).mockResolvedValue({invites:[me,pending]});
    const copy=vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", {...navigator, clipboard:{writeText:copy}});
    try {
      render(<KeepRemoteScriptApproval project={{...project,occasion:"Anniversary",occasionDetail:"10th anniversary"}} onContinue={vi.fn()} onBack={vi.fn()}/>);
      fireEvent.click(await screen.findByRole("button",{name:"Text Mom"}));
      const body=screen.getByRole("textbox",{name:"Your message"});
      expect((body as HTMLTextAreaElement).value).toContain("Nanny to celebrate their 10th anniversary");
      const message=`${(body as HTMLTextAreaElement).value}\n\n${pending.url}`;
      expect(screen.getByRole("link",{name:"Open text message"}).getAttribute("href")).toContain(encodeURIComponent(pending.url!));
      fireEvent.click(screen.getByRole("button",{name:"Copy message instead"}));
      await waitFor(()=>expect(copy).toHaveBeenCalledWith(message));
      fireEvent.change(body,{target:{value:"Hi Mom, it's time to read your words!"}});
      fireEvent.click(screen.getByRole("button",{name:"Copy message instead"}));
      await waitFor(()=>expect(copy).toHaveBeenCalledWith(`Hi Mom, it's time to read your words!\n\n${pending.url}`));
    } finally {vi.unstubAllGlobals();}
  });
  it("requires reapproval when the creator changes assigned words, but recognizes accepted guest edits",()=>{
    const guest={...row("mom","Mom's words",1,true),parts:[{index:1,text:"Mom's own edit"}]};
    expect(matchesReview(project,guest,"mom")).toBe(true);
    expect(matchesReview({...project,messageParagraphs:["My words","Mom's own edit"]},guest,"mom")).toBe(true);
    expect(matchesReview({...project,messageParagraphs:["My words","New draft"]},guest,"mom")).toBe(false);
  });
  it("explicitly persists approval even when the guest doesn't edit anything",async()=>{
    const invite:RemoteInviteDetails={creatorName:"Alex",recipientName:"Nanny",contributorName:"Mom",occasion:"Birthday",expiresAt:"2027-01-01",mediaCount:0,reviewRequired:true,approvedAt:null,recordingUnlocked:false,parts:[{index:1,text:"Mom's words",completed:false}]};
    vi.mocked(reviewRemoteParts).mockResolvedValue({saved:true});
    const next=vi.fn();
    render(<KeepRemoteScriptReview token="guest" invite={invite} onContinue={next}/>);
    expect(screen.queryByRole("button",{name:/Change paragraph order|Move paragraph|Group by contributor|Alternate contributors/})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Approve my words"}));
    await waitFor(()=>expect(next).toHaveBeenCalledWith(expect.objectContaining({approvedAt:expect.any(String)})));
    expect(reviewRemoteParts).toHaveBeenCalledWith("guest",[{index:1,text:"Mom's words"}],[{index:1,text:"Mom's words"}]);
  });
});

it("restores the exact approved script when all saved voices are ready, not from stale or incomplete invites",()=>{
  const me={...row("alex","My words",0,true),completed:1};
  const guest={...row("mom","Mom's words",1,true),completed:1,parts:[{index:1,text:"Mom's approved edit"}]};
  expect(finishedCollaborationParagraphs(project,[me,guest])).toEqual(["My words","Mom's approved edit"]);
  expect(finishedCollaborationParagraphs(project,[me,{...guest,completed:0}])).toBeNull();
  expect(finishedCollaborationParagraphs({...project,messageParagraphs:["My words","A newer message"]},[me,guest])).toBeNull();
});
