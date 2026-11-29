import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/components/keep-player", () => ({memoryImages: []}));
vi.mock("@/lib/keep-media-store", () => ({getBlob:vi.fn(),putBlob:vi.fn()}));
import { getBlob, putBlob } from "@/lib/keep-media-store";
import { KeepDraftConflictError, loadEditableKeep, loadResumeDraft, saveCloudDraft, type KeepSession } from "@/lib/keep-cloud";
import { hasDivergedLocalDraft, newProject, preferLocalKeepDraft, type KeepProject } from "@/lib/keep-project";
import { keepResumePath, keepSignInPath, keepSignInReturn } from "@/lib/keep-entry-intent";
import { resumeKeepRecordingFlow } from "@/lib/keep-recording-flow";

const session:KeepSession={user:{id:"handoff-owner"},access_token:"token",refresh_token:"refresh"};
const json=(data:unknown)=>new Response(JSON.stringify(data),{status:200});
const draft=(id:string):KeepProject=>({...newProject(),active:true,draftOwnerId:session.user.id,publicationId:id,recipientName:"Andi"});
beforeEach(()=>{
  vi.mocked(getBlob).mockResolvedValue(null);
  vi.mocked(putBlob).mockResolvedValue(true);
});
afterEach(()=>{vi.unstubAllGlobals();vi.resetAllMocks();});

describe("cross-device Keep handoff",()=>{
  it("builds a stable, exact resume URL for the selected creation",()=>{
    expect(keepResumePath("a&b")).toBe("/?resume=1&local=a%26b");
  });

  it("returns a newly signed-in device to the requested Keep without open redirects",()=>{
    const path=keepSignInPath("?resume=1&local=a%26b");
    expect(keepSignInReturn(path.slice(path.indexOf("?")))).toBe(keepResumePath("a&b"));
    expect(keepSignInReturn("?next=keep&resumeSearch=https%3A%2F%2Fexample.com")).toBeNull();
    expect(keepSignInReturn("?next=keep&resumeSearch=%3Fedit%3Da%26final%3D1")).toBe("/?edit=a&final=1");
  });

  it("opens a selected draft even after a different Keep becomes most recent",async()=>{
    const selected={...draft("selected"),stage:"intent",intent:"For her birthday",draftRevision:"r1"};
    const latest={...draft("other"),stage:"editor",recipientName:"Different Keep"};
    const fetcher=vi.fn().mockResolvedValueOnce(json([{id:"selected",draft_project:selected}])).mockResolvedValueOnce(json([{project:latest}]));
    vi.stubGlobal("fetch",fetcher);
    const restored=await loadResumeDraft(session,"selected");
    expect(restored).toMatchObject({publicationId:"selected",stage:"intent",intent:"For her birthday"});
    expect(fetcher.mock.calls[0]?.[0]).toContain("owner_id=eq.handoff-owner");
  });

  it("never opens the wrong recent draft when an exact ID is unavailable",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(json([])).mockResolvedValueOnce(json([{project:draft("other")}])));
    expect(await loadResumeDraft(session,"not-found")).toBeNull();
  });

  it("restores matching legacy standalone cloud drafts by identity",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(json([])).mockResolvedValueOnce(json([{project:{...draft("legacy"),stage:"write",writtenText:"My words"}}])));
    expect(await loadResumeDraft(session,"legacy")).toMatchObject({publicationId:"legacy",stage:"write",writtenText:"My words"});
  });

  it.each([
    {mode:"solo" as const,location:"in_person" as const,stage:"recorded"},
    {mode:"together" as const,location:"in_person" as const,stage:"groupRecord"},
    {mode:"together" as const,location:"remote" as const,stage:"remoteInvite"},
  ])("restores a $mode/$location project with no browser media cache",async({mode,location,stage})=>{
    const saved:KeepProject={...draft("media-"+stage),stage,voiceMode:mode,voiceRecordingLocation:location,
      recordingVisualMode:"photos",collaborativeCreative:mode==="together",
      contributors:[{id:"c1",name:"Creator"},{id:"c2",name:"Contributor",story:{completed:true,relationship:"Parent",answers:[{question:"Why?",transcript:"Love"}]}}],
      messageParagraphs:["First paragraph","Second paragraph"],paragraphSpeakers:["c1","c2"],
      voiceParts:[{paragraphIndex:0,contributorId:"c1",textFingerprint:"first",audioId:"part-"+stage,durationSec:8}],
      finalVoiceRecording:{audioId:"voice-"+stage,durationSec:12,demo:false},
      memories:[{id:"photo-"+stage,source:"upload",kind:"image",url:"",persisted:true,focusX:20,zoom:1.4}],
      musicMood:"Warm + Nostalgic",captionSize:125,captionCues:[{text:"Hello",start:0,end:1}],draftRevision:"revision-"+stage};
    const fetcher=vi.fn().mockImplementation(async (url:string)=>{
      if(url.includes("/rest/v1/keeps?"))return json([{id:saved.publicationId,draft_project:saved}]);
      if(url.includes("/rest/v1/keep_drafts?"))return json([]);
      return new Response(new Blob(["saved-media"]));
    });
    vi.stubGlobal("fetch",fetcher);
    vi.stubGlobal("URL",{createObjectURL:vi.fn(()=>"blob:restored")});
    const recovered=await loadEditableKeep(saved.publicationId!,session);
    expect(recovered).toMatchObject({stage,voiceMode:mode,voiceRecordingLocation:location,captionSize:125,
      messageParagraphs:saved.messageParagraphs,contributors:saved.contributors,captionCues:saved.captionCues});
    expect(recovered.memories[0]).toMatchObject({url:"blob:restored",focusX:20,zoom:1.4});
    expect(recovered.finalVoiceRecording?.audioUrl).toBe("blob:restored");
    expect(recovered.voiceParts?.[0]?.audioUrl).toBe("blob:restored");
    expect(recovered.restoreIncomplete).toBe(false);
    expect(resumeKeepRecordingFlow(recovered)).toBe(stage);
    expect(putBlob).toHaveBeenCalledTimes(3);
    const mediaRequests=fetcher.mock.calls.filter(([url])=>url.includes("/storage/"));
    expect(mediaRequests).toHaveLength(3);
    expect(mediaRequests.every(([url])=>url.includes("/authenticated/keep-draft-media/handoff-owner/"))).toBe(true);
  });

  it("atomically rejects a stale editor rather than overwriting a newer cloud revision",async()=>{
    const original={...draft("conflict"),draftRevision:"base-revision",draftSavedAt:1000};
    const fetcher=vi.fn().mockResolvedValueOnce(json([{id:"conflict",draft_project:original}]))
      .mockResolvedValueOnce(json([])).mockResolvedValueOnce(json([]));
    vi.stubGlobal("fetch",fetcher);
    const loaded=await loadEditableKeep("conflict",session);
    await expect(saveCloudDraft({...loaded,writtenText:"Old device changes"},session)).rejects.toBeInstanceOf(KeepDraftConflictError);
    expect(fetcher.mock.calls[2]?.[0]).toContain("draft_project->>draftRevision=eq.base-revision");
    expect(fetcher.mock.calls[2]?.[1]?.method).toBe("PATCH");
    expect(fetcher).toHaveBeenCalledTimes(3); // no overwrite of recent pointer after a conflict
  });

  it("moves the conditional write baseline forward only after confirmed saves",async()=>{
    const original={...draft("sequential"),draftRevision:"initial"};
    const fetcher=vi.fn().mockResolvedValueOnce(json([{id:"sequential",draft_project:original}]))
      .mockResolvedValueOnce(json([]))
      .mockImplementation(async (url:string)=>url.includes("/rest/v1/keeps?")?json([{id:"sequential"}]):json([]));
    vi.stubGlobal("fetch",fetcher);
    const loaded=await loadEditableKeep("sequential",session);
    await saveCloudDraft({...loaded,writtenText:"First"},session);
    const first=JSON.parse(fetcher.mock.calls[2]![1].body).draft_project;
    await saveCloudDraft({...loaded,writtenText:"Second"},session);
    expect(fetcher.mock.calls[4]![0]).toContain("draft_project->>draftRevision=eq."+first.draftRevision);
    expect(JSON.parse(fetcher.mock.calls[4]![1].body).draft_project.writtenText).toBe("Second");
  });

  it("refuses to replace a newer revision with an older local voice or newer device clock",()=>{
    const local={...draft("same"),draftRevision:"old",draftSavedAt:9000,draftCloudSavedAt:8000,
      finalVoiceRecording:{audioId:"old",audioUrl:"blob:old",durationSec:10,demo:false}};
    const remote={...draft("same"),draftRevision:"new",draftSavedAt:4000};
    expect(preferLocalKeepDraft(local,remote)).toBe(false);
    expect(hasDivergedLocalDraft(local,remote)).toBe(true);
    expect(hasDivergedLocalDraft({...local,draftCloudSavedAt:9000},remote)).toBe(false);
  });

  it("does not report complete restoration when the new device cannot store a source file",async()=>{
    vi.mocked(putBlob).mockResolvedValue(false);
    const saved={...draft("quota"),memories:[{id:"photo-quota",source:"upload",kind:"image",url:"",persisted:true}]};
    vi.stubGlobal("fetch",vi.fn().mockImplementation(async(url:string)=>{
      if(url.includes("/rest/v1/keeps?"))return json([{id:"quota",draft_project:saved}]);
      if(url.includes("/rest/v1/keep_drafts?"))return json([]);
      return new Response(new Blob(["image"]));
    }));
    const recovered=await loadEditableKeep("quota",session);
    expect(recovered.restoreIncomplete).toBe(true);
    expect(recovered.memories[0]?.id).toBe("photo-quota");
    expect(recovered.memories[0]?.url).toBe("");
  });
});
