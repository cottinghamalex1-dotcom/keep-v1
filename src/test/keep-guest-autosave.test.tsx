import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {KeepCreativeInterview,emptyStory} from "@/components/keep-creative-interview";
import {KeepRemoteScriptReview} from "@/components/keep-remote-creative-guest";
import {KeepRemoteMediaContributor} from "@/components/keep-remote-media-contributor";
import {restoreRemoteTakeDraft,saveRemoteTakeDraft,clearRemoteTakeDraft} from "@/lib/keep-remote-take-draft";
import type {RemoteInviteDetails} from "@/lib/keep-remote";
const blobs=new Map<string,Blob>();
vi.mock("@/lib/keep-media-store",()=>({putBlob:vi.fn(async(id:string,blob:Blob)=>{blobs.set(id,blob);return true;}),getBlob:vi.fn(async(id:string)=>blobs.get(id)??null),deleteBlobs:vi.fn(async(ids:string[])=>ids.forEach(id=>blobs.delete(id)))}));
const context={recipientName:"Mom",relationship:"daughter",occasion:"Birthday",intent:"I love her",answers:[]};
const invite:RemoteInviteDetails={creatorName:"Alex",recipientName:"Mom",contributorName:"Hannah",occasion:"Birthday",expiresAt:"2027-01-01",mediaCount:0,reviewRequired:true,parts:[{index:2,text:"Original words",completed:false}]};
beforeEach(()=>{localStorage.clear();sessionStorage.clear();blobs.clear();});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
describe("private contributor checkpoints",()=>{
  it("restores unfinished interview answers after closing the session",()=>{
    const story={...emptyStory("daughter"),question:"What is special about Mom?"};
    const props={name:"Hannah",context,story,recoveryKey:"keep:guest-interview:test",onSave:vi.fn().mockResolvedValue(undefined),onDone:vi.fn()};
    const first=render(<KeepCreativeInterview {...props}/>);
    fireEvent.change(screen.getByRole("textbox",{name:"Your answer"}),{target:{value:"My unfinished answer"}});
    first.unmount();sessionStorage.clear();
    render(<KeepCreativeInterview {...props}/>);
    expect(screen.getByRole("textbox",{name:"Your answer"})).toHaveValue("My unfinished answer");expect(props.onSave).not.toHaveBeenCalled();
  });
  it("restores unapproved edits only for the original script revision",()=>{
    const props={token:"guest",invite,onContinue:vi.fn()};
    const first=render(<KeepRemoteScriptReview {...props}/>);
    fireEvent.change(screen.getByRole("textbox",{name:"Your part 1"}),{target:{value:"My unfinished edit"}});
    first.unmount();sessionStorage.clear();
    const second=render(<KeepRemoteScriptReview {...props}/>);
    expect(screen.getByRole("textbox",{name:"Your part 1"})).toHaveValue("My unfinished edit");expect(props.onContinue).not.toHaveBeenCalled();
    second.unmount();
    render(<KeepRemoteScriptReview {...props} invite={{...invite,parts:[{index:2,text:"New version",completed:false}]}}/>);
    expect(screen.getByRole("textbox",{name:"Your part 1"})).toHaveValue("New version");
  });
  it("recovers selected photos and framing before sending them",async()=>{
    vi.stubGlobal("URL",class extends URL{static override createObjectURL=()=>"blob:preview";static override revokeObjectURL=()=>{};});
    const props={token:"media-guest",mediaCount:0,onUploaded:vi.fn()};
    const first=render(<KeepRemoteMediaContributor {...props}/>);
    fireEvent.change(screen.getByLabelText("Choose photos and short videos"),{target:{files:[new File(["photo"],"first.jpg",{type:"image/jpeg"}),new File(["photo2"],"second.jpg",{type:"image/jpeg"})]}});
    expect(await screen.findByText("Photo 1 of 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Zoom in"}));fireEvent.click(screen.getByRole("button",{name:"Next moment"}));
    await waitFor(()=>expect(screen.getByText("Selected moments and framing saved on this device.")).toBeInTheDocument());
    first.unmount();sessionStorage.clear();
    render(<KeepRemoteMediaContributor {...props}/>);
    expect(await screen.findByText("Photo 2 of 2")).toBeInTheDocument();expect(props.onUploaded).not.toHaveBeenCalled();
  });
  it("recovers the recording and optional selfie only for the exact invitation and script",async()=>{
    const voice=new Blob(["voice"],{type:"audio/webm"});
    const selfie={blob:new Blob(["selfie"],{type:"video/webm"}),duration:3,partIndex:2,mime:"video/webm"};
    expect(await saveRemoteTakeDraft("guest",2,"Original words",voice,3,selfie)).toBe(true);
    expect(await restoreRemoteTakeDraft("other",invite.parts)).toBeNull();
    expect(await restoreRemoteTakeDraft("guest",[{index:2,text:"New words",completed:false}])).toBeNull();
    expect(await restoreRemoteTakeDraft("guest",invite.parts)).toMatchObject({partIndex:2,voice:{blob:voice,duration:3},selfie});
    await clearRemoteTakeDraft("guest","voice");
    expect(await restoreRemoteTakeDraft("guest",[{...invite.parts[0]!,completed:true}])).toMatchObject({voice:null,selfie});
    await clearRemoteTakeDraft("guest");expect(await restoreRemoteTakeDraft("guest",invite.parts)).toBeNull();
  });
});
