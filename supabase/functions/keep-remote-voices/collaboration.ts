// The guest-facing projection intentionally contains no IDs, draft text, media,
// storage paths, invitation URLs or recipient viewing tokens.
export type MemoryStatus = "not-started" | "invited" | "in-progress" | "submitted";
export type ApprovalStatus = "locked" | "pending" | "approved";
export type RecordingStatus = "locked" | "pending" | "in-progress" | "complete";
export type CollaborationPerson = {
  name: string; isCreator: boolean; isYou: boolean;
  memories: MemoryStatus; approval: ApprovalStatus; recording: RecordingStatus;
  recordingsSaved: number; recordingsTotal: number;
};
export type CreatorStage = "combine" | "edit" | "final-touches" | "finish" | "ready";
export type FilmStatus = "not-started" | "rendering" | "failed" | "ready";
export type CollaborationProgress = {
  people: CollaborationPerson[];
  published: boolean;
  /** Only milestones are shared, never the private draft or render paths. */
  creatorStage?: CreatorStage;
  filmStatus?: FilmStatus;
  /** The previous published copy can remain available during a new revision. */
  finishedAvailable?: boolean;
  /** People who finished words + approval + recording, independently. */
  completedCount?: number; totalCount?: number;
  /** True once every person finished; unlocks "Bring our stories together". */
  allContributionsComplete?: boolean;
};
type Part = {index:number;text:string};
type Person = {id:string;name:string;story?:Story|null};
type Story = {completed?:boolean;answers?:unknown[];written?:string;question?:string;unfinishedAnswer?:string};
export type CollaborationDraft = {
  independentContributions?:boolean; collaborativeCreative?:boolean; voiceRecordingLocation?:string; stage?:string;
  groupVoiceSignature?:string; finalVoiceRecording?:{audioId?:string;demo?:boolean}|null;
  contributors?:Person[]; messageParagraphs?:string[]; paragraphSpeakers?:string[];
  voiceParts?:{paragraphIndex:number;contributorId:string;textFingerprint:string;audioId?:string}[];
};
export type CollaborationInvite = {
  id:string; contributor_id:string; creative_story?:Story|null; script_parts:Part[];
  creative_base_parts?:Part[]|null; script_review_required?:boolean; script_approved_at?:string|null;
  self_drafted_at?:string|null;
};
type Recording = {invite_id:string;paragraph_index:number;text_fingerprint:string};
type Published = {voiceMode?:string;contributors?:Person[];messageParagraphs?:string[];paragraphSpeakers?:string[]};
export function publishedCollaborationPeople(value:unknown):Person[] {
  const project=value as Published|null;
  return project?.voiceMode==="together"&&Array.isArray(project.contributors)&&project.contributors.length>1
    ?project.contributors.filter(p=>typeof p?.id==="string"&&typeof p?.name==="string"):[];
}
export function publishedMember(value:unknown, contributorId:string):boolean {
  return publishedCollaborationPeople(value).some(p=>p.id===contributorId);
}
const matches=(a:Part[]|null|undefined,b:Part[])=>!!a&&a.length===b.length&&a.every((p,i)=>p.index===b[i]?.index&&p.text.trim()===b[i]?.text.trim());
const currentParts=(draft:CollaborationDraft,id:string):Part[]=>{
  const people=draft.contributors??[];
  return (draft.messageParagraphs??[]).map((text,index)=>({index,text:text.trim()}))
    .filter(p=>p.text&&(draft.paragraphSpeakers?.[p.index]||people[p.index%Math.max(1,people.length)]?.id)===id);
};
function memoryStatus(story:Story|null|undefined,invited:boolean):MemoryStatus {
  if(story?.completed)return "submitted";
  if(story&&(story.answers?.length||story.written?.trim()||story.question?.trim()||story.unfinishedAnswer?.trim()))return "in-progress";
  return invited?"invited":"not-started";
}
export function collaborationProgress(
  draft:CollaborationDraft|null, invites:CollaborationInvite[], recordings:Recording[],
  viewerId:string|undefined, publishedProject?:unknown, filmStatus:FilmStatus="ready",
):CollaborationProgress|null {
  const publishedPeople=publishedCollaborationPeople(publishedProject);
  const canViewFinished=publishedPeople.length>1&&(!viewerId||publishedPeople.some(p=>p.id===viewerId));
  const currentPeople=draft?.contributors??[];
  const inCurrentDraft=!viewerId||currentPeople.some(p=>p.id===viewerId);
  const published=publishedProject as Published|undefined;
  // A published copy should not lock out selective revisions. If the owner
  // changes an assigned script or roster, show the current group's progress.
  // The last published copy remains separately viewable by its original group.
  const isRevision=!!draft?.collaborativeCreative&&inCurrentDraft&&Array.isArray(published?.messageParagraphs)&&(
    JSON.stringify(draft.messageParagraphs??[])!==JSON.stringify(published.messageParagraphs)
    ||JSON.stringify(draft.paragraphSpeakers??[])!==JSON.stringify(published.paragraphSpeakers??[])
    ||JSON.stringify(currentPeople.map(p=>p.id))!==JSON.stringify(publishedPeople.map(p=>p.id))
  );
  if(canViewFinished&&!isRevision) {
    return {published:true,creatorStage:filmStatus==="ready"?"ready":"finish",filmStatus,people:publishedPeople.map((p,i)=>({
      name:p.name,isCreator:i===0,isYou:viewerId?p.id===viewerId:i===0,
      memories:"submitted",approval:"approved",recording:"complete",
      recordingsSaved:0,recordingsTotal:0,
    }))};
  }
  const people=draft?.contributors??[];
  if(!draft?.collaborativeCreative||people.length<2||viewerId&&!people.some(p=>p.id===viewerId))return null;
  const data=people.map((person,index)=>{
    const row=invites.find(invite=>invite.contributor_id===person.id);
    // Self-drafted words belong to that contributor alone and are current by
    // definition; legacy creator-assigned words must still match the draft.
    const selfDrafted=!!row?.self_drafted_at&&row.script_parts.length>0;
    const parts=selfDrafted?row!.script_parts:currentParts(draft,person.id);
    const current=!!row&&parts.length>0&&(selfDrafted||matches(row.creative_base_parts,parts)||matches(row.script_parts,parts));
    const approved=current&&!!row?.script_review_required&&!!row.script_approved_at;
    const story=draft.independentContributions?row?.creative_story:index===0?person.story:row?.creative_story;
    const memories=memoryStatus(story,index>0&&!!row);
    // Reviewed edits can differ from the original draft; saved remote audio must
    // match each current assigned part exactly, not just its paragraph index.
    const exact=current?row!.script_parts:parts;
    const saved=exact.filter(part=>{
      const remote=current&&recordings.some(r=>r.invite_id===row!.id&&r.paragraph_index===part.index&&r.text_fingerprint===part.text.trim());
      const local=draft.voiceParts?.some(r=>r.contributorId===person.id&&r.paragraphIndex===part.index&&r.textFingerprint===part.text.trim()&&!!r.audioId);
      return remote||local;
    }).length;
    return {name:person.name,isCreator:index===0,isYou:viewerId?person.id===viewerId:index===0,
      memories,approval:(approved?"approved":current?"pending":"locked") as ApprovalStatus,
      recordingsSaved:saved,recordingsTotal:parts.length};
  });
  const allApproved=data.every(p=>p.approval==="approved");
  const done=data.map(p=>p.approval==="approved"&&p.memories==="submitted"&&p.recordingsTotal>0&&p.recordingsSaved===p.recordingsTotal);
  const allRecorded=allApproved&&data.every(p=>p.memories==="submitted"&&p.recordingsTotal>0&&p.recordingsSaved===p.recordingsTotal);
  // Match the exact locally saved narration signature used by the creator's
  // editor. A selective re-record or changed script must reopen this milestone.
  const signature=(draft.messageParagraphs??[]).map((text,i)=>{
    const speaker=draft.paragraphSpeakers?.[i]||people[i%people.length]?.id||"";
    const part=draft.voiceParts?.find(p=>p.paragraphIndex===i&&p.contributorId===speaker&&p.textFingerprint===text.trim()&&!!p.audioId);
    return [speaker,text.trim(),part?.audioId??""].join("::");
  }).join("\n");
  const hasAllLocalParts=(draft.messageParagraphs??[]).every((text,i)=>!text.trim()||draft.voiceParts?.some(p=>p.paragraphIndex===i&&p.contributorId===(draft.paragraphSpeakers?.[i]||people[i%people.length]?.id)&&p.textFingerprint===text.trim()&&!!p.audioId));
  const combined=allRecorded&&hasAllLocalParts&&!!draft.finalVoiceRecording?.audioId&&!draft.finalVoiceRecording.demo&&draft.groupVoiceSignature===signature;
  const creatorStage:CreatorStage=combined
    ? ["card","finalizing","success"].includes(draft.stage??"")?"final-touches":"edit"
    : "combine";
  return {published:false,creatorStage,...(canViewFinished?{finishedAvailable:true}:{}),
    completedCount:done.filter(Boolean).length,totalCount:data.length,allContributionsComplete:done.every(Boolean),
    // No global gate: a person may record as soon as their own words are approved.
    people:data.map(p=>({
    ...p,recording:p.recordingsTotal>0&&p.recordingsSaved===p.recordingsTotal?"complete":p.recordingsSaved>0?"in-progress":(draft.independentContributions?p.approval==="approved":allApproved)?"pending":"locked",
  }))};
}
