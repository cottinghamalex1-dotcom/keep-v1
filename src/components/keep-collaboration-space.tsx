import type { ReactNode } from "react";
import { ArrowRight, Check, CircleCheck, Heart, LockKeyhole, RefreshCw, Users } from "lucide-react";
import type { CollaborationProgress, RemoteInviteDetails } from "@/lib/keep-remote";
import { KeepSharedIntention } from "./keep-shared-intention";

const memoryLabels={ "not-started":"Not started", invited:"Invited", "in-progress":"In progress", submitted:"Submitted" };
const approvalLabels={locked:"Not ready",pending:"Awaiting approval",approved:"Approved"};
const recordingLabels={locked:"Not ready",pending:"Ready to record","in-progress":"Recording",complete:"Recorded"};

export function KeepCollaborationProgress({progress,onRefresh,refreshing=false}:{progress:CollaborationProgress;onRefresh:()=>void;refreshing?:boolean}) {
  const people=progress.people,n=people.length;
  const isComplete=(person:CollaborationProgress["people"][number])=>person.memories==="submitted"&&person.approval==="approved"&&person.recording==="complete";
  const complete=people.filter(isComplete).length;
  const allContributed=n>0&&complete===n;
  const percent=n?Math.round(100*complete/n):0;
  const creatorStage=progress.creatorStage??(progress.published?"ready":"combine");
  const creatorSteps=[
    {label:"Voices combined",active:"Combining voices"},
    {label:"Edit & preview",active:"Editing the film"},
    {label:"Final touches",active:"Adding final touches"},
    {label:"Finished Keep",active:progress.filmStatus==="failed"?"Needs attention":progress.filmStatus==="not-started"?"Awaiting save":"Preparing the film"},
  ];
  const creatorDone=["combine","edit","final-touches","finish","ready"].indexOf(creatorStage);
  const filmReady=creatorStage==="ready"&&progress.published;
  const filmSummary=filmReady?"Ready to watch":!allContributed?"Waiting for contributions":creatorSteps[creatorDone]?.active??"Preparing the film";
  const contributionStatus=(person:CollaborationProgress["people"][number])=>isComplete(person)?"Complete":person.recording==="in-progress"?"Recording":person.recording==="pending"?"Ready to record":person.approval==="pending"?"Reviewing words":person.approval==="approved"?"Words approved":person.memories==="submitted"?"Memories submitted":person.memories==="in-progress"?"Sharing memories":person.memories==="invited"?"Invitation sent":"Not started";
  return <div className="space-y-4">
    <section aria-label="Contribution progress" className="rounded-[20px] border border-[#DCD1C4] bg-[#FFFDF9] p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0"><p className="eyebrow">CONTRIBUTIONS</p><h2 className="mt-1 font-display text-[28px] leading-tight">{allContributed?"Everyone has contributed.":"Every voice matters."}</h2></div>
        <button type="button" aria-label="Refresh group progress" disabled={refreshing} className="grid size-11 shrink-0 place-items-center rounded-full border border-[#DDCFC0] text-[#816B53] disabled:opacity-50" onClick={onRefresh}><RefreshCw size={17} className={refreshing?"animate-spin":""}/></button>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 text-xs text-[#776554]"><span aria-live="polite">{complete} of {n} contributions complete</span><strong className="tabular-nums">{percent}%</strong></div>
      <div role="progressbar" aria-label="Contributions complete" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#E8DED2]"><div className="h-full rounded-full bg-[#8A745D] transition-[width]" style={{width:`${percent}%`}}/></div>
    </section>
    <section aria-label="Everyone's progress" className="space-y-2.5">
      <div className="flex items-center gap-2 px-1"><Users size={17} className="text-[#8A725B]"/><h2 className="font-display text-[23px]">Everyone contributing</h2><span className="ml-auto text-xs text-[#786553]">{n} {n===1?"voice":"voices"}</span></div>
      {people.map((p,i)=><article key={i} aria-label={p.name+(p.isYou?" (you)":"")} className="rounded-[18px] border border-[#DCD1C4] bg-[#FFFDF9] p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full border border-[#DCCCB9] bg-[#F0E7DA] font-display text-xl text-[#77614C]">{p.name.trim().charAt(0).toUpperCase()}</span>
          <div className="min-w-0 flex-1"><h3 className="break-words font-display text-[23px] leading-tight">{p.name}{p.isYou&&<span className="ml-1 text-xs font-sans text-[#8A745D]">(you)</span>}</h3><p className="text-[11px] text-[#8A745D]">{p.isCreator?"Creator":"Contributor"}</p></div>
          <span className={`ml-auto flex max-w-[45%] items-center gap-1 rounded-full px-2.5 py-1 text-right text-[10px] font-semibold leading-4 ${isComplete(p)?"bg-[#EAF1E6] text-[#456341]":"bg-[#F0E7DA] text-[#77614C]"}`}>{isComplete(p)&&<CircleCheck size={13} className="shrink-0" aria-hidden="true"/>}{contributionStatus(p)}</span>
        </div>
        <dl className="mt-3 grid grid-cols-3 gap-1.5 border-t border-[#EEE6DD] pt-3 text-[10px] sm:gap-2">
          {([{label:"Memories",value:memoryLabels[p.memories],done:p.memories==="submitted"},{label:"Words",value:approvalLabels[p.approval],done:p.approval==="approved"},{label:"Voice",value:p.recordingsTotal>0&&p.recording==="in-progress"?`${p.recordingsSaved}/${p.recordingsTotal} saved`:recordingLabels[p.recording],done:p.recording==="complete"}]).map(stage=><div key={stage.label} className={`min-w-0 rounded-lg px-2 py-2 ${stage.done?"bg-[#EAF1E6] text-[#456341]":"bg-[#F4EFE8] text-[#776553]"}`}><dt className="flex items-center gap-1 text-[10px] font-medium">{stage.done&&<Check size={11} className="shrink-0" aria-hidden="true"/>}{stage.label}</dt><dd className="mt-1 break-words leading-4 font-semibold">{stage.value}</dd></div>)}
        </dl>
      </article>)}
    </section>
    <section aria-label="Film progress" className="rounded-[20px] border border-[#DCD1C4] bg-[#FFFDF9] p-4">
      <div className="flex items-center gap-3">
        <span className={`grid size-10 shrink-0 place-items-center rounded-full ${filmReady?"bg-[#EAF1E6] text-[#456341]":"bg-[#F0E7DA] text-[#77614C]"}`}>{filmReady?<Check size={20}/>:<Heart size={19}/>}</span>
        <div className="min-w-0 flex-1"><p className="eyebrow">THE FILM</p><h2 className="mt-1 font-display text-[24px] leading-tight">{filmReady?"Your Keep is complete.":filmSummary}</h2><p className="mt-1 text-xs leading-5 text-[#786553]">{filmReady?"Everyone’s contribution has been brought together.":allContributed?"The creator takes care of the final film.":"Each person’s completed contribution brings the film closer."}</p></div>
      </div>
      <details className="mt-3 border-t border-[#E8DED2] pt-3">
        <summary className="cursor-pointer rounded text-xs font-medium text-[#776554] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#816B53]">Creator’s finishing steps</summary>
        <ol className="mt-3 space-y-2.5">{creatorSteps.map((step,i)=>{
          const done=allContributed&&i<creatorDone;
          const current=allContributed&&i===creatorDone;
          return <li key={step.label} aria-current={current?"step":undefined} className="flex items-center gap-2.5 text-xs">
            <span className={`grid size-7 shrink-0 place-items-center rounded-full ${done?"bg-[#EAF1E6] text-[#456341]":current?"bg-[#EEE3D5] text-[#765F48]":"bg-[#F4F0EA] text-[#9B9084]"}`}>{done?<Check size={14} aria-label="Complete"/>:current?<span>{i+1}</span>:<LockKeyhole size={12}/>}</span>
            <span className="min-w-0 flex-1 text-[#41342A]">{step.label}</span><span className="max-w-[100px] shrink-0 text-right text-[#786553]">{done?(i===3?"Ready to watch":"Complete"):current?step.active:"Not yet"}</span>
          </li>;
        })}</ol>
      </details>
    </section>
  </div>;
}
export function isCollaborationCreator(invite:RemoteInviteDetails) {
  return !!invite.collaboration?.people.some(person=>person.isYou&&person.isCreator);
}
export function collaborationReady(progress?:CollaborationProgress) {
  return !!progress&&!progress.published&&progress.people.length>1&&progress.people.every(p=>
    p.memories==="submitted"&&p.approval==="approved"&&p.recording==="complete");
}
export function nextContribution(invite:RemoteInviteDetails) {
  if(invite.collaboration?.published){
    if(isCollaborationCreator(invite))return {label:"Return to my Keep",description:"Your shared gift is saved in your account. Open it there or create a fresh 10-minute viewing link to share.",action:"owner" as const};
    if(invite.collaboration.creatorStage==="finish")return {label:"Check group progress",description:"Your shared gift has been saved. The creator is preparing the finished film and can send you a private 10-minute viewing link when it is ready.",action:"refresh" as const};
    return {label:"Check group progress",description:"Your shared gift is finished. Ask the creator to send you a private 10-minute viewing link, or tap the physical Keep card to experience it.",action:"refresh" as const};
  }
  if(invite.creativeStory&&!invite.creativeStory.completed&&!invite.parts.length)return {label:"Share my memories",description:"Tell your own story — answer a few questions or write in your own words.",action:"continue" as const};
  if(!invite.parts.length&&invite.independentContributions&&invite.creativeStory?.completed)return {label:"Prepare my words",description:"Your story is saved. Review your own words and record today, without waiting for anyone else.",action:"continue" as const};
  if(!invite.parts.length)return {label:"Add photos or videos",description:"Your memories are safely submitted. Once everyone is ready, your words will appear here.",action:"media" as const};
  if(invite.reviewRequired&&!invite.approvedAt)return {label:"Review my words",description:"Your speaking parts are ready. Review and approve your own words before recording.",action:"continue" as const};
  if(invite.reviewRequired&&!invite.recordingUnlocked)return {label:"Add photos or videos",description:"Your words are approved. Recording opens when everyone has approved.",action:"media" as const};
  if(invite.parts.some(part=>!part.completed))return {label:invite.parts.some(part=>part.completed)?"Continue my recording":"Record my voice",description:"Your words are ready to record. We'll guide you through each section.",action:"continue" as const};
  if(isCollaborationCreator(invite)){
    if(collaborationReady(invite.collaboration))return {label:"Finish our Keep",description:"Everyone’s words and voices are ready. Review your shared moments, personalize your film, and finish this gift.",action:"owner" as const};
    return {label:"Return to my Keep",description:"Your contribution is saved. You can return to your Keep to check the remaining steps while everyone finishes.",action:"owner" as const};
  }
  if(collaborationReady(invite.collaboration))return {label:"Check for finished Keep",description:`Everyone’s contribution is complete! ${invite.creatorName} can now bring the film together. No more steps are required from you. The creator can send you a private 10-minute viewing link once it is finished.`,action:"refresh" as const};
  return {label:"Add more photos or videos",description:"Your contribution is complete. You can return here to check progress. The creator can send a private viewing link once it is ready.",action:"media" as const};
}
export function KeepCollaborationSpace({invite,onContinue,onMedia,onFinish,onRefresh,refreshing,error,finishing=false,finishError="",helpMenu}:{invite:RemoteInviteDetails;onContinue:()=>void;onMedia:()=>void;onFinish:()=>void;onRefresh:()=>void;refreshing:boolean;error:string;finishing?:boolean;finishError?:string;helpMenu?:ReactNode}) {
  const progress=invite.collaboration!;
  const next=nextContribution(invite);
  return <main className="mx-auto min-h-dvh max-w-xl space-y-5 bg-[#F7F5F2] px-5 pb-12 pt-[max(24px,env(safe-area-inset-top))] text-[#30271F] sm:px-6">
    <header className="flex items-center justify-between border-b border-[#D8D0C7] pb-4"><span className="font-display text-4xl">Keep</span><div className="flex items-center gap-3"><span className="flex items-center gap-1.5 text-xs text-[#786553]"><LockKeyhole size={14}/> Private collaboration</span>{helpMenu}</div></header>
    <section className="keep-creations-frame relative isolate overflow-hidden rounded-[24px] p-6 text-[#F9F2E8] sm:p-8">
      <div className="flex items-center justify-between gap-3"><p className="text-[10px] font-medium uppercase tracking-[.2em] text-[#D3BEA4]">Creating together</p><Heart size={23} strokeWidth={1.4} className="text-[#D3BEA4]"/></div>
      <h1 className="mt-6 break-words font-display text-[clamp(36px,9vw,50px)] leading-[1.05] tracking-[-.035em]">A Keep for {invite.recipientName}.</h1>
      <p className="mt-3 text-sm leading-6 text-[#DBCDBD]">{progress.people.length} voices. One meaningful gift.</p>
      {invite.occasion&&<p className="mt-4 border-t border-[#CBB59A]/30 pt-3 text-xs text-[#D3BEA4]">{invite.occasion}</p>}
    </section>
    <section aria-label="Your next step" className="rounded-[23px] border border-[#D8C9B8] bg-[#FFFDF9] p-5">
      <p className="eyebrow">{progress.published&&progress.creatorStage!=="finish"?"OUR FINISHED KEEP":"YOUR NEXT STEP"}</p>
      <h2 className="mt-1 break-words font-display text-[29px] leading-tight">{progress.published?progress.creatorStage==="finish"?"Preparing your film.":"Made with love.":next.action==="owner"&&collaborationReady(progress)?"Ready to finish.":next.action==="refresh"?"You’re all set.":`Welcome, ${invite.contributorName}.`}</h2>
      <p className="mt-3 text-sm leading-6 text-[#776554]">{next.description}</p>
      <button type="button" className="keep-message-actions__primary mt-4 w-full" disabled={refreshing||finishing||!!error} onClick={next.action==="media"?onMedia:next.action==="owner"?onFinish:next.action==="refresh"?onRefresh:onContinue}><span>{finishing?"Opening your Keep…":next.label}</span><span className="keep-message-actions__arrow" aria-hidden="true"><ArrowRight size={18}/></span></button>
      {!progress.published&&(next.action==="owner"||next.action==="refresh")&&<button type="button" className="mt-3 keep-message-actions__secondary w-full" disabled={refreshing||finishing} onClick={onMedia}>Add more photos or videos</button>}
      {finishError&&<p role="alert" className="mt-3 rounded-xl bg-[#FFF4EF] p-3 text-xs text-[#90513E]">{finishError}</p>}
      {!progress.published&&progress.finishedAvailable&&<p className="mt-3 text-xs text-[#786553]">Ask the creator for a 10-minute viewing link to the last saved Keep.</p>}
      <p className="mt-3 text-center text-[11px] leading-5 text-[#8A745D]">{isCollaborationCreator(invite)?"Your saved Keep is in your account. You can return to it at any time.":"Save this invitation to return here at any time. If it expires before the Keep is finished, the creator can renew it."}</p>
    </section>
    {error&&<p role="alert" className="rounded-xl border border-[#E5C9BC] bg-[#FFF4EF] p-3 text-xs leading-5 text-[#90513E]">{error}</p>}
    {!progress.published&&<KeepSharedIntention message={invite.sharedIntent??""} feelings={invite.sharedFeelings??[]} note="Everyone brings their own perspective to this gift."/>}
    <KeepCollaborationProgress progress={progress} onRefresh={onRefresh} refreshing={refreshing}/>
    <p className="flex items-start justify-center gap-2 px-3 text-center text-xs leading-5 text-[#786553]"><LockKeyhole size={14} className="mt-0.5 shrink-0"/>Only progress is shared here. Your drafts, personal words and recordings remain private with the creator.</p>
  </main>;
}
