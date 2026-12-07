import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeepTranscriptOrder } from "@/components/keep-transcript-order";
import { finishedCollaborationParagraphs, getSpeakerParts } from "@/components/keep-remote-script-approval";
import { newProject } from "@/lib/keep-project";
import { listRemoteInvites, type RemoteInviteStatus } from "@/lib/keep-remote";
import { applyTranscriptOrder, arrangeTranscript, deleteTranscriptParagraph, moveTranscriptPart, transcriptOrderLocked } from "@/lib/keep-transcript-order";

vi.mock("@/lib/keep-remote", () => ({ listRemoteInvites: vi.fn() }));
const project = {
  ...newProject(), active: true, publicationId: "keep", voiceMode: "together" as const,
  voiceRecordingLocation: "in_person" as const, collaborativeCreative: true,
  contributors: [{id:"alex",name:"Alex"}, {id:"hannah",name:"Hannah"}],
  messageParagraphs: ["Alex first", "Hannah first", "Alex second", "Hannah second", "Alex third", "Hannah third"],
  paragraphSpeakers: ["alex","hannah","alex","hannah","alex","hannah"],
};
const original = [0,1,2,3,4,5];
const grouped = [0,2,4,1,3,5];
const remote = {...project, voiceRecordingLocation:"remote" as const};
const invite = (id: string, parts: {index: number; text: string}[], completed = 0): RemoteInviteStatus => ({
  id, contributorId:id, contributorName:id, total:parts.length, completed, mediaCount:0, expiresAt:"2027-01-01",
  emailSent:false, reviewRequired:parts.length>0, parts, creativeBaseParts:parts, approvedAt:parts.length?"2026-11-28":null,
});
beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe("creator transcript ordering", () => {
  it("groups contributors and alternates them without changing anyone's words or internal sequence", () => {
    expect(arrangeTranscript(project, original, "grouped")).toEqual(grouped);
    expect(arrangeTranscript(project, grouped, "alternating")).toEqual(original);
    expect(arrangeTranscript({...project, messageParagraphs:project.messageParagraphs.slice(0,5)}, [0,2,4,1,3], "alternating")).toEqual([0,1,2,3,4]);
    const arranged = {...project, ...applyTranscriptOrder(project, grouped)};
    expect(arranged.messageParagraphs).toEqual(["Alex first","Alex second","Alex third","Hannah first","Hannah second","Hannah third"]);
    expect(arranged.paragraphSpeakers).toEqual(["alex","alex","alex","hannah","hannah","hannah"]);
    expect(getSpeakerParts(arranged,"hannah")).toEqual([{index:3,text:"Hannah first"},{index:4,text:"Hannah second"},{index:5,text:"Hannah third"}]);
  });

  it("preserves inferred legacy ownership and distinct paragraphs with identical words", () => {
    const legacy = {...project, paragraphSpeakers:undefined, messageParagraphs:["Same", "Same", "Different"]};
    expect(applyTranscriptOrder(legacy,[1,2,0])).toEqual({messageParagraphs:["Same","Different","Same"],paragraphSpeakers:["hannah","alex","alex"]});
    expect(moveTranscriptPart(original,0,5)).toEqual([1,2,3,4,5,0]);
    expect(moveTranscriptPart(original,0,-1)).toEqual(original);
    expect(applyTranscriptOrder(project,original).paragraphSpeakers).toEqual(project.paragraphSpeakers);
    expect(() => applyTranscriptOrder(project,[0,1,2,3,4,4])).toThrow();
  });

  it("uses the rearranged paragraph indices when importing the approved guest edits", () => {
    const arranged = {...remote, ...applyTranscriptOrder(remote, grouped)};
    const alex = getSpeakerParts(arranged,"alex");
    const hannah = getSpeakerParts(arranged,"hannah");
    expect(alex.map(p=>p.index)).toEqual([0,1,2]);
    expect(hannah.map(p=>p.index)).toEqual([3,4,5]);
    const review = invite("hannah",hannah,3);
    const statuses = [invite("alex",alex,3),{...review,parts:hannah.map((part,i)=>i===0?{...part,text:"Hannah's own edit"}:part)}];
    expect(finishedCollaborationParagraphs(arranged,statuses)).toEqual(["Alex first","Alex second","Alex third","Hannah's own edit","Hannah second","Hannah third"]);
  });

  it("previews moves and changes the draft only when the creator applies the order", async () => {
    const onApply = vi.fn();
    render(<KeepTranscriptOrder project={project} onApply={onApply}/>);
    fireEvent.click(screen.getByRole("button",{name:"Change paragraph order"}));
    const list = await screen.findByRole("list",{name:"Speaking order"});
    expect(within(list).getAllByRole("listitem")[0]).toHaveTextContent("Alex first");
    fireEvent.click(screen.getByRole("button",{name:"Group by contributor"}));
    expect(within(list).getAllByRole("listitem")[1]).toHaveTextContent("Alex second");
    fireEvent.click(screen.getByRole("button",{name:"Alternate contributors"}));
    expect(within(list).getAllByRole("listitem")[1]).toHaveTextContent("Hannah first");
    expect(onApply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Group by contributor"}));
    fireEvent.click(screen.getByRole("button",{name:"Move paragraph 4 up"}));
    expect(within(list).getAllByRole("listitem")[2]).toHaveTextContent("Hannah first");
    expect(onApply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Apply paragraph order"}));
    await waitFor(()=>expect(onApply).toHaveBeenCalledWith({messageParagraphs:["Alex first","Alex second","Hannah first","Alex third","Hannah second","Hannah third"],paragraphSpeakers:["alex","alex","hannah","alex","hannah","hannah"]}));
    expect(vi.mocked(listRemoteInvites)).not.toHaveBeenCalled();
  });

  it("cancels without modifying the transcript and hides controls for a solo Keep", async () => {
    const onApply = vi.fn();
    const {rerender}=render(<KeepTranscriptOrder project={project} onApply={onApply}/>);
    fireEvent.click(screen.getByRole("button",{name:"Change paragraph order"}));
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button",{name:"Group by contributor"}));
    fireEvent.click(screen.getByRole("button",{name:"Close"}));
    expect(onApply).not.toHaveBeenCalled();
    rerender(<KeepTranscriptOrder project={{...project,voiceMode:"solo"}} onApply={onApply}/>);
    expect(screen.queryByRole("button",{name:"Change paragraph order"})).not.toBeInTheDocument();
  });

  it("allows existing interview invitations but refuses to reorder a shared or recorded script", async () => {
    expect(transcriptOrderLocked(project)).toBe(false);
    expect(transcriptOrderLocked({...project, finalVoiceRecording:{durationSec:15,demo:false}})).toBe(true);
    const onApply=vi.fn();
    vi.mocked(listRemoteInvites).mockResolvedValueOnce({invites:[invite("hannah",[])]})
      .mockResolvedValueOnce({invites:[invite("hannah",[{index:1,text:"Hannah first"}])]});
    render(<KeepTranscriptOrder project={remote} onApply={onApply}/>);
    fireEvent.click(screen.getByRole("button",{name:"Change paragraph order"}));
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button",{name:"Group by contributor"}));
    fireEvent.click(screen.getByRole("button",{name:"Apply paragraph order"}));
    await screen.findByText(/The order is locked/);
    expect(onApply).not.toHaveBeenCalled();
    expect(screen.queryByRole("button",{name:"Change paragraph order"})).not.toBeInTheDocument();
  });

  it("fails closed if the remote invitation status cannot be verified", async () => {
    vi.mocked(listRemoteInvites).mockRejectedValue(new Error("Couldn't check invitations."));
    const onApply=vi.fn();
    render(<KeepTranscriptOrder project={remote} onApply={onApply}/>);
    fireEvent.click(screen.getByRole("button",{name:"Change paragraph order"}));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't check invitations.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onApply).not.toHaveBeenCalled();
  });
});


describe("creator transcript paragraph deletion", () => {
  it("removes only the selected paragraph and preserves inferred speaker assignments", () => {
    const legacy = {...newProject(), contributors:project.contributors, messageParagraphs:["Same", "Same", "Different"]};
    delete legacy.paragraphSpeakers;
    expect(deleteTranscriptParagraph(legacy, 0)).toMatchObject({
      messageParagraphs:["Same","Different"], paragraphSpeakers:["hannah","alex"], activeParagraph:0,
    });
  });

  it("removes an empty added paragraph, clamps the active index, and updates the saved writing", () => {
    const draft = {...project, messageSource:"own" as const, writtenText:"First",
      messageParagraphs:["First", ""], paragraphSpeakers:["alex","hannah"], remoteReviewFinished:true};
    expect(deleteTranscriptParagraph(draft, 1)).toMatchObject({
      messageParagraphs:["First"], paragraphSpeakers:["alex"], activeParagraph:0,
      writtenText:"First", remoteReviewFinished:false,
    });
  });

  it("keeps one blank editable slot when the only written paragraph is deleted", () => {
    expect(deleteTranscriptParagraph({...project, messageParagraphs:["Only words"], paragraphSpeakers:["alex"]}, 0))
      .toMatchObject({messageParagraphs:[""], paragraphSpeakers:["alex"], activeParagraph:0});
  });

  it("rejects stale indices and protects existing recordings", () => {
    expect(() => deleteTranscriptParagraph(project, 10)).toThrow("transcript changed");
    expect(() => deleteTranscriptParagraph({...project, finalVoiceRecording:{durationSec:15,demo:false}}, 0)).toThrow("recorded");
  });
});
