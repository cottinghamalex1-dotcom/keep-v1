import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeepRemoteContributor } from "@/routes/contribute";
import { KeepCollaborationProgress, KeepCollaborationSpace, nextContribution } from "@/components/keep-collaboration-space";
import { KeepOwnerCollaboration } from "@/components/keep-owner-collaboration";
import { fetchOwnerCollaboration, resolveRemoteInvitation, saveRemoteStory, reviewRemoteParts, viewFinishedCollaboration, type RemoteInviteDetails, type CollaborationProgress } from "@/lib/keep-remote";
vi.mock("@/lib/keep-remote",()=>({
  fetchOwnerCollaboration:vi.fn(),resolveRemoteInvitation:vi.fn(),saveRemoteStory:vi.fn(),reviewRemoteParts:vi.fn(),
  viewFinishedCollaboration:vi.fn(),uploadRemoteMedia:vi.fn(),uploadRemoteRecording:vi.fn(),
}));
vi.mock("@/components/keep-published-experience",()=>({KeepPublishedExperience:({onFirstExperience}:{onFirstExperience?:()=>void})=><div>{onFirstExperience?"Recipient tracking enabled":"Private contributor film"}</div>}));

const people:CollaborationProgress["people"]=[
  {name:"Alex",isCreator:true,isYou:false,memories:"submitted",approval:"locked",recording:"locked",recordingsSaved:0,recordingsTotal:0},
  {name:"Hannah",isCreator:false,isYou:true,memories:"invited",approval:"locked",recording:"locked",recordingsSaved:0,recordingsTotal:0},
  {name:"Mom",isCreator:false,isYou:false,memories:"in-progress",approval:"locked",recording:"locked",recordingsSaved:0,recordingsTotal:0},
];
const invite:RemoteInviteDetails={creatorName:"Alex",recipientName:"Grandma",contributorName:"Hannah",occasion:"Birthday",expiresAt:"2027-01-01",mediaCount:0,parts:[],creativeStory:{relationship:"granddaughter",answers:[],completed:false},collaboration:{people,published:false}};
function details(change:Partial<RemoteInviteDetails>={}):RemoteInviteDetails{return {...invite,...change};}
beforeEach(()=>{vi.clearAllMocks();vi.spyOn(window,"scrollTo").mockImplementation(()=>{});});
afterEach(()=>{cleanup();vi.restoreAllMocks();});

describe("shared collaboration space",()=>{
  it("lands on the shared dashboard, labels each person's stages and updates on refresh",async()=>{
    vi.mocked(resolveRemoteInvitation).mockResolvedValue(details());
    render(<KeepRemoteContributor/>);
    expect(await screen.findByRole("heading",{name:"A Keep for Grandma."})).toBeInTheDocument();
    expect(within(screen.getByRole("article",{name:"Hannah (you)"})).getByText("Invited")).toBeInTheDocument();
    expect(within(screen.getByRole("article",{name:"Mom"})).getByText("In progress")).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:/Watch our finished Keep/})).not.toBeInTheDocument();
    vi.mocked(resolveRemoteInvitation).mockResolvedValue(details({collaboration:{published:false,people:people.map(p=>p.name==="Mom"?{...p,memories:"submitted"}:p)}}));
    fireEvent.click(screen.getByRole("button",{name:"Refresh group progress"}));
    await waitFor(()=>expect(within(screen.getByRole("article",{name:"Mom"})).getByText("Submitted")).toBeInTheDocument());
  });
  it("returns to the space after a confirmed story submission, without a new invitation",async()=>{
    vi.mocked(resolveRemoteInvitation).mockResolvedValue(details());
    vi.mocked(saveRemoteStory).mockImplementation(async(_token,story)=>{
      if(story.completed)vi.mocked(resolveRemoteInvitation).mockResolvedValue(details({creativeStory:story,collaboration:{published:false,people:people.map(p=>p.isYou?{...p,memories:"submitted"}:p)}}));
      return {story};
    });
    render(<KeepRemoteContributor/>);
    fireEvent.click(await screen.findByRole("button",{name:"Share my memories"}));
    fireEvent.click(await screen.findByRole("button",{name:"I approve"}));
    fireEvent.click(await screen.findByRole("button",{name:"I know what I want to say"}));
    fireEvent.change(screen.getByRole("textbox",{name:"Your own words"}),{target:{value:"I love our family memories."}});
    fireEvent.click(screen.getByRole("button",{name:"Submit my words"}));
    fireEvent.click(await screen.findByRole("button",{name:"Done for now"}));
    expect(await screen.findByRole("button",{name:"Add photos or videos"})).toBeInTheDocument();
    await waitFor(()=>expect(within(screen.getByRole("article",{name:"Hannah (you)"})).getByText("Submitted")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button",{name:"Add photos or videos"}));
    expect(screen.getByRole("region",{name:"Share photos and videos"})).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Return to collaboration"}));
    expect(await screen.findByRole("heading",{name:"A Keep for Grandma."})).toBeInTheDocument();
  });
  it("returns to group approval progress and doesn't allow recording before everyone approves",async()=>{
    const review=details({creativeStory:{relationship:"granddaughter",answers:[],completed:true},parts:[{index:1,text:"My words",completed:false}],reviewRequired:true,approvedAt:null,recordingUnlocked:false});
    vi.mocked(resolveRemoteInvitation).mockResolvedValue(review);
    vi.mocked(reviewRemoteParts).mockImplementation(async()=>{
      vi.mocked(resolveRemoteInvitation).mockResolvedValue({...review,approvedAt:"2026-11-28"});
      return {saved:true};
    });
    render(<KeepRemoteContributor/>);
    fireEvent.click(await screen.findByRole("button",{name:"Review my words"}));
    fireEvent.click(screen.getByRole("button",{name:"Approve my words"}));
    expect(await screen.findByText("Your words are approved. Recording opens when everyone has approved.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Add photos or videos"}));
    expect(screen.queryByRole("button",{name:"Continue to recording"})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Return to collaboration"}));
    await screen.findByRole("heading",{name:"A Keep for Grandma."});
    vi.mocked(resolveRemoteInvitation).mockResolvedValue({...review,approvedAt:"2026-11-28",recordingUnlocked:true});
    fireEvent.click(screen.getByRole("button",{name:"Refresh group progress"}));
    expect(await screen.findByRole("button",{name:"Record my voice"})).toBeInTheDocument();
  });
  it("lets even a read-only invitation watch the published Keep without recording a recipient view",async()=>{
    vi.mocked(resolveRemoteInvitation).mockResolvedValue(details({readOnly:true,collaboration:{published:true,people:people.map(p=>({...p,memories:"submitted",approval:"approved",recording:"complete"}))}}));
    vi.mocked(viewFinishedCollaboration).mockResolvedValue({project:{} as never});
    render(<KeepRemoteContributor/>);
    fireEvent.click(await screen.findByRole("button",{name:"Watch our finished Keep"}));
    expect(await screen.findByText("Private contributor film")).toBeInTheDocument();
    expect(viewFinishedCollaboration).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button",{name:"Back to collaboration"}));
    expect(await screen.findByRole("button",{name:"Watch our finished Keep"})).toBeInTheDocument();
  });
  it("shows the same group progress to the creator",async()=>{
    vi.mocked(fetchOwnerCollaboration).mockResolvedValue({collaboration:{published:false,people:people.map(p=>({...p,isYou:p.isCreator}))}});
    render(<KeepOwnerCollaboration keepId="keep-id" recipientName="Grandma" variant="library"/>);
    fireEvent.click(screen.getByRole("button",{name:"Contributors"}));
    expect(await screen.findByRole("article",{name:"Alex (you)"})).toBeInTheDocument();
    expect(fetchOwnerCollaboration).toHaveBeenCalledWith("keep-id");
  });
});

describe("collaboration final handoff",()=>{
  const completePeople=people.map(p=>({...p,memories:"submitted" as const,approval:"approved" as const,recording:"complete" as const,recordingsSaved:1,recordingsTotal:1}));
  const completed=details({creativeStory:null,parts:[{index:0,text:"My words",completed:true}],reviewRequired:true,approvedAt:"2026-11-28",recordingUnlocked:true,collaboration:{published:false,people:completePeople}});
  it("shows the creator a finish action and keeps extra media optional",()=>{
    const owner=details({...completed,contributorName:"Alex",collaboration:{published:false,people:completePeople.map(p=>({...p,isYou:p.isCreator}))}});
    const finish=vi.fn(),media=vi.fn(),next=vi.fn();
    render(<KeepCollaborationSpace invite={owner} onFinish={finish} onMedia={media} onWatch={vi.fn()} onContinue={next} onRefresh={vi.fn()} refreshing={false} error=""/>);
    fireEvent.click(screen.getByRole("button",{name:"Finish our Keep"}));
    expect(finish).toHaveBeenCalledOnce();
    expect(next).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Add more photos or videos"}));
    expect(media).toHaveBeenCalledOnce();
  });
  it("lets a contributor check for the finished film without exposing the owner editor",async()=>{
    vi.mocked(resolveRemoteInvitation).mockResolvedValue(completed);
    render(<KeepRemoteContributor/>);
    expect(await screen.findByRole("button",{name:"Check for finished Keep"})).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Finish our Keep"})).not.toBeInTheDocument();
    expect(screen.getByText(/No more steps are required from you/)).toBeInTheDocument();
    vi.mocked(resolveRemoteInvitation).mockResolvedValue({...completed,collaboration:{published:true,people:completePeople}});
    fireEvent.click(screen.getByRole("button",{name:"Check for finished Keep"}));
    expect(await screen.findByRole("button",{name:"Watch our finished Keep"})).toBeInTheDocument();
  });
  it("returns the creator to their Keep while a guest is still recording",()=>{
    const owner=details({...completed,contributorName:"Alex",collaboration:{published:false,people:completePeople.map(p=>({...p,isYou:p.isCreator,recording:p.isCreator?"complete":"pending"}))}});
    expect(nextContribution(owner)).toMatchObject({label:"Return to my Keep",action:"owner"});
  });
});

describe("contributor-first progress tracker",()=>{
  const completed=people.slice(0,2).map(p=>({...p,memories:"submitted" as const,approval:"approved" as const,recording:"complete" as const}));
  it("separates complete contributions from the four remaining creator steps",()=>{
    const {rerender}=render(<KeepCollaborationProgress progress={{people:completed,published:false,creatorStage:"combine"}} onRefresh={vi.fn()}/>);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow","100");
    expect(screen.getByText("Creator’s finishing steps")).toBeInTheDocument();
    expect(screen.getByText("Creator’s finishing steps").closest("details")).not.toHaveAttribute("open");
    expect(screen.getByRole("article",{name:"Alex"}).compareDocumentPosition(screen.getByRole("region",{name:"Film progress"})) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByText("Creator’s finishing steps"));
    expect(screen.getByText("Voices combined").closest("li")).toHaveAttribute("aria-current","step");
    expect(screen.getByText("Edit & preview")).toBeInTheDocument();
    expect(screen.getByText("Final touches")).toBeInTheDocument();
    expect(screen.getByText("Finished Keep")).toBeInTheDocument();
    rerender(<KeepCollaborationProgress progress={{people:completed,published:false,creatorStage:"edit"}} onRefresh={vi.fn()}/>);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow","100");
    rerender(<KeepCollaborationProgress progress={{people:completed,published:false,creatorStage:"final-touches"}} onRefresh={vi.fn()}/>);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow","100");
    rerender(<KeepCollaborationProgress progress={{people:completed,published:true,creatorStage:"finish",filmStatus:"failed"}} onRefresh={vi.fn()}/>);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow","100");
    expect(screen.getByRole("heading",{name:"Needs attention"})).toBeInTheDocument();
    rerender(<KeepCollaborationProgress progress={{people:completed,published:true,creatorStage:"ready",filmStatus:"ready"}} onRefresh={vi.fn()}/>);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow","100");
    expect(screen.getByRole("heading",{name:"Your Keep is complete."})).toBeInTheDocument();
    expect(screen.getByText("Ready to watch")).toBeInTheDocument();
  });
  it("shows each contributor in a previously published Keep without new workflow fields",async()=>{
    const publishedPeople=completed.map(p=>({...p,isYou:p.isCreator,recordingsSaved:0,recordingsTotal:0}));
    vi.mocked(fetchOwnerCollaboration).mockResolvedValue({collaboration:{published:true,people:publishedPeople}});
    render(<KeepOwnerCollaboration keepId="old-keep" recipientName="Hannah" compact/>);
    fireEvent.click(screen.getByRole("button",{name:"Contributors"}));
    expect(await screen.findByRole("dialog",{name:"Contributors"})).toBeInTheDocument();
    expect(await screen.findByText("2 of 2 contributions complete")).toBeInTheDocument();
    for(const person of publishedPeople){
      const card=screen.getByRole("article",{name:person.name+(person.isYou?" (you)":"")});
      expect(within(card).getByText("Complete")).toBeInTheDocument();
      expect(within(card).getByText("Recorded")).toBeInTheDocument();
    }
    expect(screen.getByRole("heading",{name:"Your Keep is complete."})).toBeInTheDocument();
    expect(screen.queryByText("OUR PROGRESS")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Back to my Keep"}));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(fetchOwnerCollaboration).toHaveBeenCalledWith("old-keep");
  });
  it("counts an independent contribution even when another person has not reached recording",()=>{
    render(<KeepCollaborationProgress progress={{published:false,people:[completed[0]!,people[1]!,people[2]!]}} onRefresh={vi.fn()}/>);
    expect(screen.getByText("1 of 3 contributions complete")).toBeInTheDocument();
    expect(screen.getByRole("progressbar",{name:"Contributions complete"})).toHaveAttribute("aria-valuenow","33");
    expect(within(screen.getByRole("article",{name:"Alex"})).getByText("Complete")).toBeInTheDocument();
    expect(screen.getByRole("heading",{name:"Waiting for contributions"})).toBeInTheDocument();
  });
  it("does not call a saved but unfinished publication a finished film",()=>{
    expect(nextContribution(details({collaboration:{people:completed,published:true,creatorStage:"finish",filmStatus:"rendering"}})).label).toBe("Watch our saved Keep");
  });
});
