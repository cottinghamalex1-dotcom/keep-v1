import { describe, expect, it } from "vitest";
import { collaborationProgress, publishedMember, type CollaborationDraft, type CollaborationInvite } from "../../supabase/functions/keep-remote-voices/collaboration";
const draft:CollaborationDraft={
  collaborativeCreative:true,voiceRecordingLocation:"remote",
  contributors:[{id:"owner",name:"Alex",story:{completed:true,written:"owner secret"}},{id:"guest",name:"Mom"},{id:"other",name:"Hannah"}],
  messageParagraphs:["Owner script","Guest script","Other script"],paragraphSpeakers:["owner","guest","other"],
};
const invites:CollaborationInvite[]=[
  {id:"invite-owner",contributor_id:"owner",script_parts:[{index:0,text:"Owner script"}],script_review_required:true,script_approved_at:"date"},
  {id:"invite-guest",contributor_id:"guest",creative_story:{completed:true,written:"guest secret"},script_parts:[{index:1,text:"Edited guest script"}],creative_base_parts:[{index:1,text:"Guest script"}],script_review_required:true,script_approved_at:"date"},
  {id:"invite-other",contributor_id:"other",creative_story:{unfinishedAnswer:"other secret"},script_parts:[{index:2,text:"Other script"}],script_review_required:true},
];
describe("private group progress projection",()=>{
  it("only returns names and explicit stage/count fields, with correct exact recording fingerprint",()=>{
    const result=collaborationProgress(draft,invites,[{invite_id:"invite-guest",paragraph_index:1,text_fingerprint:"Edited guest script"}],"other")!;
    expect(result.people).toEqual([
      {name:"Alex",isCreator:true,isYou:false,memories:"submitted",approval:"approved",recording:"locked",recordingsSaved:0,recordingsTotal:1},
      {name:"Mom",isCreator:false,isYou:false,memories:"submitted",approval:"approved",recording:"complete",recordingsSaved:1,recordingsTotal:1},
      {name:"Hannah",isCreator:false,isYou:true,memories:"in-progress",approval:"pending",recording:"locked",recordingsSaved:0,recordingsTotal:1},
    ]);
    // Legacy drafts retain their original shared approval gate.
    expect(result.people[0]?.recording).toBe("locked");
    expect(result.people[2]?.recording).toBe("locked");
    expect(JSON.stringify(result)).not.toMatch(/secret|script|invite-|contributor_id|token|file_path/);
  });
  it("never reports changed words as approved or counts a stale recording",()=>{
    const result=collaborationProgress({...draft,messageParagraphs:["Owner script","Changed guest script","Other script"]},invites,[{invite_id:"invite-guest",paragraph_index:1,text_fingerprint:"Edited guest script"}],"guest")!;
    expect(result.people[1]).toMatchObject({approval:"locked",recording:"locked",recordingsSaved:0});
  });
  it("does not show other group progress to an outsider",()=>{
    expect(collaborationProgress(draft,invites,[],"unknown")).toBeNull();
  });
  it("does not hide revised contributions just because the previous version was published",()=>{
    const published={voiceMode:"together",contributors:draft.contributors,messageParagraphs:["Owner script","Old words","Other script"],paragraphSpeakers:draft.paragraphSpeakers};
    const result=collaborationProgress(draft,invites,[],"guest",published);
    expect(result).toMatchObject({published:false,finishedAvailable:true});
    expect(result?.people[1]?.approval).toBe("approved");
    expect(collaborationProgress(null,invites,[],"guest",published)?.published).toBe(true);
  });
  it("uses the actual published roster, not a newer private draft, and prevents new members from seeing that film",()=>{
    const published={voiceMode:"together",contributors:[{id:"owner",name:"Alex"},{id:"guest",name:"Mom"}]};
    expect(publishedMember(published,"guest")).toBe(true);
    expect(publishedMember(published,"other")).toBe(false);
    expect(collaborationProgress(draft,invites,[],"guest",published)).toMatchObject({published:true,people:[{name:"Alex"},{name:"Mom"}]});
    expect(collaborationProgress(draft,invites,[],"other",published)?.published).toBe(false);
  });
});


describe("creator finishing milestones",()=>{
  const finishedInvites=invites.map(row=>({...row,script_approved_at:"date",creative_story:{completed:true,written:"private"}}));
  const recorded=finishedInvites.flatMap(row=>row.script_parts.map(part=>({invite_id:row.id,paragraph_index:part.index,text_fingerprint:part.text})));
  const combinedDraft:CollaborationDraft={
    ...draft,stage:"editor",messageParagraphs:["Owner script","Edited guest script","Other script"],
    voiceParts:[
      {paragraphIndex:0,contributorId:"owner",textFingerprint:"Owner script",audioId:"audio-a"},
      {paragraphIndex:1,contributorId:"guest",textFingerprint:"Edited guest script",audioId:"audio-b"},
      {paragraphIndex:2,contributorId:"other",textFingerprint:"Other script",audioId:"audio-c"},
    ],
    finalVoiceRecording:{audioId:"mix-private",demo:false},
    groupVoiceSignature:["owner::Owner script::audio-a","guest::Edited guest script::audio-b","other::Other script::audio-c"].join("\n"),
  };
  it("requires a durably saved current group mix before crediting the combine step",()=>{
    expect(collaborationProgress(draft,finishedInvites,recorded,"guest")?.creatorStage).toBe("combine");
    const progress=collaborationProgress(combinedDraft,finishedInvites,recorded,"guest");
    expect(progress?.creatorStage).toBe("edit");
    expect(JSON.stringify(progress)).not.toMatch(/mix-private|audio-a|Edited guest script/);
    expect(collaborationProgress({...combinedDraft,groupVoiceSignature:"stale"},finishedInvites,recorded,"guest")?.creatorStage).toBe("combine");
    expect(collaborationProgress({...combinedDraft,voiceParts:combinedDraft.voiceParts?.slice(0,2)},finishedInvites,recorded,"guest")?.creatorStage).toBe("combine");
  });
  it("marks editing complete only when the creator advances to final touches",()=>{
    expect(collaborationProgress({...combinedDraft,stage:"card"},finishedInvites,recorded,undefined)?.creatorStage).toBe("final-touches");
    expect(collaborationProgress({...combinedDraft,stage:"editor"},finishedInvites,recorded,undefined)?.creatorStage).toBe("edit");
  });
  it("waits for the matching completed MP4, including failed or unstarted renders",()=>{
    const published={voiceMode:"together",contributors:draft.contributors,messageParagraphs:combinedDraft.messageParagraphs,paragraphSpeakers:draft.paragraphSpeakers};
    for(const status of ["not-started","rendering","failed"] as const){
      expect(collaborationProgress(combinedDraft,finishedInvites,recorded,"guest",published,status)).toMatchObject({published:true,creatorStage:"finish",filmStatus:status});
    }
    expect(collaborationProgress(combinedDraft,finishedInvites,recorded,"guest",published,"ready")).toMatchObject({published:true,creatorStage:"ready",filmStatus:"ready"});
  });
});


describe("independent contributions",()=>{
  const ownDraft:CollaborationDraft={collaborativeCreative:true,independentContributions:true,contributors:[{id:"owner",name:"Creator"},{id:"guest",name:"Guest"}],messageParagraphs:[],paragraphSpeakers:[]};
  const individual=(id:string,approved:boolean):CollaborationInvite=>({id:"invite-"+id,contributor_id:id,creative_story:{completed:true,written:"Private words"},script_parts:[{index:0,text:id+" words"}],creative_base_parts:[{index:0,text:id+" original"}],script_review_required:true,script_approved_at:approved?"date":null,self_drafted_at:"date"});
  it("allows recording without waiting for another contributor and counts exact completed audio",()=>{
    const owner=individual("owner",true),guest=individual("guest",false);
    const progress=collaborationProgress(ownDraft,[owner,guest],[],undefined)!;
    expect(progress.people[0]).toMatchObject({memories:"submitted",approval:"approved",recording:"pending"});
    expect(progress.people[1]?.recording).toBe("locked");
    const ownerAudio={invite_id:owner.id,paragraph_index:0,text_fingerprint:"owner words"};
    expect(collaborationProgress(ownDraft,[owner,guest],[ownerAudio],undefined)).toMatchObject({completedCount:1,totalCount:2,allContributionsComplete:false});
    const approvedGuest=individual("guest",true);
    const guestAudio={invite_id:approvedGuest.id,paragraph_index:0,text_fingerprint:"guest words"};
    expect(collaborationProgress(ownDraft,[owner,approvedGuest],[ownerAudio,guestAudio],undefined)).toMatchObject({completedCount:2,allContributionsComplete:true});
    expect(collaborationProgress(ownDraft,[owner,approvedGuest],[ownerAudio,{...guestAudio,text_fingerprint:"wrong"}],undefined)).toMatchObject({completedCount:1,allContributionsComplete:false});
  });
});
