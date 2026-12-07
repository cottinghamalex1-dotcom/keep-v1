import { clearGuestDraft,draftFingerprint,readGuestDraft,saveGuestDraft } from "@/lib/keep-guest-draft";
import { KeepCreativeHelp } from "@/components/keep-creative-help";
import { keepLengthPolicy, countKeepWords, estimateKeepSeconds, formatKeepTime } from "@/lib/keep-length";
import { remoteContributionCount, remoteMomentWordCount } from "@/lib/keep-remote-moment-guide";
import { KeepSharedIntention } from "./keep-shared-intention";
import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { ArrowRight, Check, RefreshCw, ShieldCheck } from "lucide-react";
import { KeepContributorConfirmation } from "./keep-contributor-confirmation";
import { KeepCreativeInterview } from "./keep-creative-interview";
import { KeepRemoteMediaContributor } from "./keep-remote-media-contributor";
import { fetchPersonalContribution } from "@/lib/keep-ai";
import { saveRemoteSelfDraft, resolveRemoteInvitation, saveRemoteStory, reviewRemoteParts, type RemoteInviteDetails } from "@/lib/keep-remote";

export function KeepRemoteCreativeGuest({token,invite,onUpdate,onRefresh,onReturnToSpace}:{token:string;invite:RemoteInviteDetails;onUpdate:Dispatch<SetStateAction<RemoteInviteDetails|null>>;onRefresh:()=>void;onReturnToSpace?:()=>void}) {
  const story=invite.creativeStory!;
  const latestStory=useRef(story);
  const [mediaBusy,setMediaBusy]=useState(false);
  const [draftBusy,setDraftBusy]=useState(false);
  const [draftError,setDraftError]=useState("");
  const independent=!!invite.independentContributions;
  const createOwnWords=async()=>{
    if(draftBusy)return;
    setDraftBusy(true);setDraftError("");
    try{
      const current=latestStory.current;
      const paragraphs=current.written?.trim()?[current.written.trim()]:await fetchPersonalContribution({recipientName:invite.recipientName,relationship:current.relationship,occasion:invite.occasion??"",occasionDetail:invite.occasionDetail??"",intent:invite.sharedIntent??"",recipientFeelings:invite.sharedFeelings??[],answers:current.answers},{id:"personal",name:invite.contributorName,story:current},remoteContributionCount(invite));
      if(!paragraphs.length||paragraphs.length>6||paragraphs.some(p=>p.length>6500||!p.trim()||/^(q|question|a|answer)\s*[:\-]/im.test(p)))throw new Error("We couldn’t prepare your words. Your answers are saved. Please try again.");
      await saveRemoteSelfDraft(token,paragraphs.map((text,index)=>({index,text})));
      onUpdate(await resolveRemoteInvitation(token));
    }catch(e){setDraftError(e instanceof Error?e.message:"We couldn’t prepare your words. Please try again.");}finally{setDraftBusy(false);}
  };
  const [helpTarget,setHelpTarget]=useState<HTMLDivElement|null>(null);
  const [confirmationOpen,setConfirmationOpen]=useState(false);
  useEffect(()=>{if(independent||!story.completed||mediaBusy||confirmationOpen)return;const timer=window.setInterval(onRefresh,20000);return()=>window.clearInterval(timer);},[independent,story.completed,mediaBusy,confirmationOpen,onRefresh]);
  return <main className="mx-auto min-h-dvh max-w-xl space-y-6 bg-[#F7F5F2] px-6 pb-12 pt-8 text-[#30271F]">
    <div className="-mx-6 flex items-center justify-between border-b border-[#D8D0C7] px-6 pb-3"><span className="font-display text-4xl">Keep</span><div className="flex items-center gap-3"><span className="flex items-center gap-1 text-xs text-muted-foreground"><ShieldCheck size={14}/> Private invitation</span><div ref={setHelpTarget}/></div></div>
    <header><h1 className="font-display text-4xl leading-tight">Something special for {invite.recipientName}.</h1><p className="mt-3 text-sm leading-6 text-muted-foreground">{invite.creatorName} invited you to create a Keep together{invite.occasion?" for "+invite.occasion.toLowerCase():""}. Share your own story, and we’ll make it part of one meaningful gift.</p></header>
    {!story.completed&&<KeepSharedIntention message={invite.sharedIntent} feelings={invite.sharedFeelings} note="Share your own perspective. Your memories do not need to match anyone else’s." />}
    {!story.completed?<KeepCreativeInterview helpTarget={helpTarget} helpMode="Remote contributor" contributorCount={remoteContributionCount(invite)} key={token} cloudAutosave={!!token} recoveryKey={token?`keep:guest-interview:${token}`:undefined} name={invite.contributorName} context={{recipientName:invite.recipientName,relationship:story.relationship,occasion:invite.occasion??"",intent:invite.sharedIntent??"",recipientFeelings:invite.sharedFeelings??[],occasionDetail:invite.occasionDetail,answers:[]}} story={story} onSave={async(next)=>{const result=await (token?saveRemoteStory(token,next,latestStory.current):saveRemoteStory(token,next));latestStory.current=result.story;if(result.story.completed&&!independent)setConfirmationOpen(true);onUpdate(old=>old?{...old,creativeStory:result.story}:old);return result.story;}} onDone={()=>{}}/>:independent?<section className="rounded-2xl border border-[#D7C9B9] bg-[#FFFDF9] p-5"><Check className="mb-3 text-[#527052]" size={25}/><h2 className="font-display text-3xl">Your story is saved.</h2><p className="mt-3 text-sm leading-6 text-muted-foreground">Turn your story into personal words you can review and record today. You don’t need to wait for anyone else.</p>{draftError&&<p role="alert" className="mt-3 text-sm text-red-800">{draftError}</p>}<button type="button" className="mt-4 keep-message-actions__primary w-full" disabled={draftBusy} onClick={()=>void createOwnWords()}>{draftBusy?"Preparing your words…":"Prepare my words"}<ArrowRight size={18}/></button>{draftBusy&&<p role="status" className="mt-3 text-xs text-muted-foreground">Your submitted story is saved. Preparing a personal draft…</p>}</section>:<>
      <section className="rounded-2xl border border-[#D7C9B9] bg-[#FFFDF9] p-5"><Check className="mb-3 text-[#527052]" size={25}/><h2 className="font-display text-3xl">Your memories are shared.</h2><p className="mt-3 text-sm leading-6 text-muted-foreground">You’re done for now. {invite.creatorName} will bring everyone’s stories together. You can close this page and return to this same private link when your words are ready to review.</p><button type="button" className="mt-4 keep-message-actions__secondary w-full" disabled={mediaBusy} onClick={onRefresh}><RefreshCw size={16}/> Check if my words are ready</button></section>
      <h2 className="font-display text-3xl">Share your favorite moments.</h2><p className="text-sm leading-6 text-muted-foreground">Optional — add photos or videos now, or return to this link later.</p><KeepRemoteMediaContributor helpTarget={helpTarget} helpDisabled={confirmationOpen} onHelpRefresh={onRefresh} token={token} mediaCount={invite.mediaCount??0} contributorCount={remoteContributionCount(invite)} totalWordCount={remoteMomentWordCount(invite)} onBusyChange={setMediaBusy} onUploaded={count=>onUpdate(old=>old?{...old,mediaCount:count}:old)}/>
      <button type="button" disabled={mediaBusy} onClick={()=>setConfirmationOpen(true)} className="keep-contribution-action keep-contribution-action--finish"><span>Finish for now</span><span className="keep-contribution-action__icon" aria-hidden="true"><Check size={17}/></span></button>
    </>}
    <KeepContributorConfirmation open={confirmationOpen} onDone={()=>{setConfirmationOpen(false);onReturnToSpace?.();}} stage="memories" contributorName={invite.contributorName} creatorName={invite.creatorName} recipientName={invite.recipientName}/>
    <p className="text-center text-xs leading-5 text-muted-foreground">No account or download needed. Your words and moments are shared privately with the creator.</p>
  </main>;
}
export function KeepRemoteScriptReview({token,invite,onContinue}:{token:string;invite:RemoteInviteDetails;onContinue:(details:RemoteInviteDetails)=>void}) {
  const key="keep:guest-script:"+token;
  const base=draftFingerprint(invite.parts.map(({index,text})=>({index,text})));
  const [parts,setParts]=useState(()=>{
    const saved=readGuestDraft<{base:string;parts:typeof invite.parts}>(key);
    return saved?.base===base&&saved.parts?.length===invite.parts.length?saved.parts:invite.parts.map(p=>({...p}));
  });
  const [deviceSaved,setDeviceSaved]=useState(true);
  useLayoutEffect(()=>{
    if(draftFingerprint(parts.map(({index,text})=>({index,text})))===base){clearGuestDraft(key);setDeviceSaved(true);}
    else setDeviceSaved(saveGuestDraft(key,{base,parts}));
  },[key,base,parts]);

  const [busy,setBusy]=useState(false);const [error,setError]=useState("");
  return <main className="mx-auto min-h-dvh max-w-xl space-y-5 bg-[#F7F5F2] px-6 pb-12 pt-8 text-[#30271F]">
    <div className="flex items-center justify-between"><span className="font-display text-4xl">Keep</span><KeepCreativeHelp stage="message" mode="Remote contributor" disabled={busy}/></div><p className="eyebrow">YOUR OWN WORDS</p><h1 className="font-display text-4xl">Make these words yours.</h1><p className="text-sm leading-6 text-muted-foreground">{invite.selfDrafted?"These are your own words. Review them and change anything that doesn’t sound like you before recording.":"Keep brought everyone’s stories together. These are your own speaking parts. Review them and change anything that doesn’t sound like you before recording."}</p>
    {invite.reviewRequired&&<p className="rounded-xl border border-[#D7C9B9] bg-[#F1EAE1] p-4 text-sm leading-6">Only your own words are shown here. Your approval is sent privately to {invite.creatorName}. {invite.selfDrafted?"You can record as soon as you approve.":"Recording opens once everyone has approved."}</p>}
    <p className="rounded-xl border border-[#D7C9B9] bg-[#F1EAE1] p-4 text-sm leading-6">Your parts are about {formatKeepTime(estimateKeepSeconds(countKeepWords(parts.map(p=>p.text).join(" "))))} when read aloud. Aim for {keepLengthPolicy(remoteContributionCount(invite)).speakingGuide} of heartfelt words. There’s no need to rush or cut meaningful details.</p>
    {parts.map((part,i)=><label key={part.index} className="block text-xs font-semibold text-[#7D6A57]">YOUR PART {i+1}<textarea aria-label={`Your part ${i+1}`} className="mt-2 w-full rounded-xl border border-[#D7C9B9] bg-[#FFFDF9] p-4 text-base font-normal leading-7 text-[#30271F]" rows={5} maxLength={6500} value={part.text} disabled={busy} onChange={e=>setParts(old=>old.map((p,j)=>j===i?{...p,text:e.target.value}:p))}/></label>)}
    <p role="status" className="text-xs text-muted-foreground">{deviceSaved?"Your edits are automatically saved on this device. Approval is still your choice.":"Device backup unavailable. Keep this page open."}</p>
    {error&&<p role="alert" className="text-sm text-red-800">{error}</p>}
    <button type="button" className="keep-message-actions__primary w-full" disabled={busy||parts.some(p=>!p.text.trim())} onClick={async()=>{setBusy(true);setError("");try{if(invite.reviewRequired)await reviewRemoteParts(token,parts.map(({index,text})=>({index,text})),invite.parts.map(({index,text})=>({index,text})));else if(parts.some((p,i)=>p.text!==invite.parts[i]?.text))await reviewRemoteParts(token,parts.map(({index,text})=>({index,text})));clearGuestDraft(key);onContinue(invite.selfDrafted?await resolveRemoteInvitation(token):{...invite,...(invite.reviewRequired?{approvedAt:new Date().toISOString()}:{}),parts:parts.map(p=>({...p,text:p.text.trim()}))});}catch(e){setError(e instanceof Error?e.message:"Couldn't save your words.");}finally{setBusy(false);}}}><span>{busy?"Saving your words…":invite.reviewRequired?"Approve my words":"Ready to record my words"}</span><ArrowRight size={19}/></button>
  </main>;
}


export function KeepRemoteApprovalWaiting({invite,onRefresh}:{invite:RemoteInviteDetails;onRefresh:()=>void}){
  return <main className="mx-auto flex min-h-dvh max-w-xl flex-col bg-[#F7F5F2] px-6 pb-12 pt-8 text-[#30271F]">
    <div className="flex items-center justify-between"><span className="font-display text-4xl">Keep</span><KeepCreativeHelp stage="collaboration" mode="Remote contributor" onRetry={onRefresh}/></div>
    <section className="my-auto py-12 text-center">
      <div className="mx-auto mb-6 grid size-16 place-items-center rounded-full border border-[#D7C9B9] bg-[#EEE5D9]"><Check size={28} className="text-[#527052]"/></div>
      <p className="eyebrow">WORDS APPROVED</p>
      <h1 className="mt-4 font-display text-[clamp(38px,10vw,52px)] leading-tight">Your words are ready.</h1>
      <p className="mx-auto mt-4 max-w-sm text-sm leading-7 text-muted-foreground">Thank you, {invite.contributorName}. Your approved words have been sent back to {invite.creatorName}. Once everyone approves, your recording will be available right here.</p>
      <p className="mx-auto mt-4 max-w-sm text-xs leading-6 text-[#786959]">You can close this page and return to your same private link anytime. No need to submit your words again.</p>
      <button type="button" className="mt-7 keep-message-actions__secondary w-full" onClick={onRefresh}><RefreshCw size={16}/> Check recording status</button>
    </section>
  </main>;
}
