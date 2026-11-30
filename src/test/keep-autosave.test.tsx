import {act,cleanup,renderHook} from "@testing-library/react";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {useKeepAutosave} from "@/hooks/use-keep-autosave";
import {activeKeepSession,saveCloudDraft,KeepDraftConflictError} from "@/lib/keep-cloud";
import {loadDraft,newProject,type KeepProject} from "@/lib/keep-project";
import {resumeKeepRecordingFlow} from "@/lib/keep-recording-flow";
vi.mock("@/lib/keep-cloud",()=>({activeKeepSession:vi.fn(),saveCloudDraft:vi.fn(),KeepDraftConflictError:class extends Error{}}));
vi.mock("@/components/keep-player",()=>({memoryImages:[]}));
const session={user:{id:"autosave-owner"},access_token:"access",refresh_token:"refresh"};
const draft=(patch:Partial<KeepProject>={})=>({...newProject(),active:true,publicationId:"keep-id",draftOwnerId:session.user.id,...patch});
const advance=async(ms:number)=>{await act(async()=>{await vi.advanceTimersByTimeAsync(ms);});};
beforeEach(()=>{vi.useFakeTimers();localStorage.clear();localStorage.setItem("keep-app-session",JSON.stringify(session));vi.mocked(activeKeepSession).mockResolvedValue(session);vi.mocked(saveCloudDraft).mockResolvedValue(undefined);});
afterEach(()=>{cleanup();vi.useRealTimers();vi.resetAllMocks();localStorage.clear();});
describe("Keep autosave checkpoints",()=>{
  it("saves exact stage and unfinished edits before a fast refresh",()=>{
    const {rerender,unmount}=renderHook(({p,stage})=>useKeepAutosave(p,stage,true,true,()=>{}),{initialProps:{p:draft(),stage:"recipient"}});
    rerender({p:draft({recipientName:"Emma",customRelationshipDraft:"My neighbor"}),stage:"recipient"});
    expect(loadDraft("keep-id")?.customRelationshipDraft).toBe("My neighbor");
    rerender({p:draft({recipientName:"Emma",writtenText:"Unsubmitted words"}),stage:"write"});
    unmount();
    expect(loadDraft("keep-id")).toMatchObject({stage:"write",recipientName:"Emma",writtenText:"Unsubmitted words"});
  });
  it("checkpoints summary edits and their original wording for device and account resume", async()=>{
    const original="Celebrate kindness and work.";
    const review=draft({stage:"summary",interviewSummary:original});
    const {rerender}=renderHook(({p})=>useKeepAutosave(p,"summary",true,true,()=>{}),{initialProps:{p:review}});
    await advance(1);
    const edited={...review,interviewSummary:"Celebrate kindness.",interviewSummaryOriginal:original};
    rerender({p:edited});
    expect(loadDraft("keep-id")).toMatchObject({stage:"summary",interviewSummary:edited.interviewSummary,interviewSummaryOriginal:original});
    await advance(700);
    expect(saveCloudDraft).toHaveBeenLastCalledWith(expect.objectContaining({interviewSummary:edited.interviewSummary,interviewSummaryOriginal:original}),session,expect.any(Number));
  });
  it("coalesces edits during slow saves and only confirms the latest snapshot",async()=>{
    let finish!:()=>void;
    vi.mocked(saveCloudDraft).mockReturnValueOnce(new Promise<void>(resolve=>{finish=resolve;}));
    const {rerender,result}=renderHook(({p})=>useKeepAutosave(p,"editor",true,true,()=>{}),{initialProps:{p:draft({musicMood:"First"})}});
    await advance(1);
    rerender({p:draft({musicMood:"Second"})});rerender({p:draft({musicMood:"Final",captionSize:120})});
    expect(loadDraft("keep-id")).toMatchObject({musicMood:"Final",captionSize:120,stage:"editor"});
    expect(result.current.status).toBe("saving");
    await act(async()=>finish());await advance(1);
    expect(saveCloudDraft).toHaveBeenCalledTimes(2);
    expect(saveCloudDraft).toHaveBeenLastCalledWith(expect.objectContaining({musicMood:"Final",captionSize:120,stage:"editor"}),session,expect.any(Number));
    expect(result.current.status).toBe("saved");
  });
  it("retries an interrupted account backup without further edits",async()=>{
    vi.mocked(saveCloudDraft).mockRejectedValueOnce(new Error("offline"));
    const p=draft({stage:"card",openingMessage:"For you"});
    const {result}=renderHook(()=>useKeepAutosave(p,"card",true,true,()=>{}));
    await advance(1);expect(result.current.status).toBe("device");expect(loadDraft("keep-id")?.openingMessage).toBe("For you");
    await advance(2001);expect(result.current.status).toBe("saved");
  });
  it("flushes a pending change when the page closes",async()=>{
    const {rerender}=renderHook(({p})=>useKeepAutosave(p,"interview",true,true,()=>{}),{initialProps:{p:draft()}});
    await advance(1);
    rerender({p:draft({interviewQuestion:"Why is she special?"})});
    await act(async()=>{window.dispatchEvent(new Event("pagehide"));});
    expect(saveCloudDraft).toHaveBeenLastCalledWith(expect.objectContaining({interviewQuestion:"Why is she special?",stage:"interview"}),session,expect.any(Number));
  });
  it("resumes pending account backup immediately when the phone returns to Keep",async()=>{
    vi.mocked(saveCloudDraft).mockRejectedValueOnce(new Error("interrupted"));
    const p=draft({stage:"editor",recipientName:"Hannah"});
    const {result}=renderHook(()=>useKeepAutosave(p,"editor",true,true,()=>{}));
    await advance(1);
    expect(result.current.status).toBe("device");
    await act(async()=>{window.dispatchEvent(new Event("pageshow"));});
    expect(saveCloudDraft).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("saved");
  });
  it("pauses conflict retries rather than overwriting another device",async()=>{
    vi.mocked(saveCloudDraft).mockRejectedValueOnce(new KeepDraftConflictError());
    const p=draft({stage:"write",writtenText:"Local words"}),onConflict=vi.fn();
    renderHook(()=>useKeepAutosave(p,"write",true,true,onConflict));
    await advance(1);await advance(30000);
    expect(onConflict).toHaveBeenCalledOnce();expect(saveCloudDraft).toHaveBeenCalledTimes(1);
    expect(loadDraft("keep-id")?.writtenText).toBe("Local words");
  });
  it("does not overwrite a complete draft with a partial restore",async()=>{
    const {rerender}=renderHook(({p})=>useKeepAutosave(p,"editor",true,true,()=>{}),{initialProps:{p:draft({recipientName:"Safe"})}});
    await advance(1);rerender({p:draft({recipientName:"Incomplete",restoreIncomplete:true})});await advance(5000);
    expect(loadDraft("keep-id")?.recipientName).toBe("Safe");expect(saveCloudDraft).toHaveBeenCalledTimes(1);
  });
  it("resumes final touches, transcript and group recording rather than jumping to the editor",()=>{
    const p=draft({memories:[{id:"photo",kind:"image",source:"sample",url:"/photo"}],finalVoiceRecording:{audioId:"voice",durationSec:60,demo:false}});
    expect(resumeKeepRecordingFlow({...p,stage:"card"})).toBe("card");
    expect(resumeKeepRecordingFlow({...p,stage:"message"})).toBe("message");
    expect(resumeKeepRecordingFlow({...p,stage:"groupRecord",recordingVisualMode:"photos"})).toBe("groupRecord");
  });
});
