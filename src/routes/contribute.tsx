import { KeepVoiceRedoGuest } from "@/components/keep-voice-redo-guest";
import { clearRemoteTakeDraft,restoreRemoteTakeDraft,saveRemoteTakeDraft } from "@/lib/keep-remote-take-draft";
import { KeepCreativeHelp } from "@/components/keep-creative-help";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, CircleCheck, ImagePlus, Mic, Pause, RefreshCw, ShieldCheck, Square } from "lucide-react";
import { KeepRemoteCreativeGuest, KeepRemoteScriptReview, KeepRemoteApprovalWaiting } from "@/components/keep-remote-creative-guest";
import { KeepTeleprompter } from "@/components/keep-teleprompter";
import { KeepSelfieBackup } from "@/components/keep-selfie-backup";
import { KeepContributorConfirmation } from "@/components/keep-contributor-confirmation";
import { KEEP_TARGET_LENGTH, keepLengthPolicy, countKeepWords, estimateKeepSeconds, formatKeepTime } from "@/lib/keep-length";
import { remoteContributionCount } from "@/lib/keep-remote-moment-guide";
import { KeepRemoteMediaContributor } from "@/components/keep-remote-media-contributor";
import { useRecorder } from "@/hooks/use-recorder";
import { viewFinishedCollaboration, resolveRemoteInvitation, resumeOwnerCollaboration, uploadRemoteMedia, uploadRemoteRecording, type RemoteInviteDetails } from "@/lib/keep-remote";

import { KeepCollaborationSpace, isCollaborationCreator } from "@/components/keep-collaboration-space";
import { KeepPublishedExperience } from "@/components/keep-published-experience";
import { activeKeepSession } from "@/lib/keep-cloud";
import { keepCollaborationFinishPath, COLLABORATION_SIGN_IN_TOKEN } from "@/lib/keep-entry-intent";
import type { PublishedProject } from "@/lib/keep-publish";

export const Route=createFileRoute("/contribute")({
  head:()=>({meta:[
    {title:"A voice for someone special · Keep"},
    {name:"robots",content:"noindex,nofollow,noarchive"},
    {name:"referrer",content:"no-referrer"},
  ]}),
  component:KeepRemoteContributor,
});
export function KeepRemoteContributor() {
  const redo=useMemo(()=>typeof window==="undefined"?"":new URLSearchParams(window.location.search).get("redo")||"",[]);
  return redo ? <KeepVoiceRedoGuest token={redo}/> : <KeepRemoteContributorFlow/>;
}
function KeepRemoteContributorFlow() {
  const token=useMemo(()=>typeof window==="undefined"?"":new URLSearchParams(window.location.search).get("invite")||"",[]);
  const [helpTarget,setHelpTarget]=useState<HTMLDivElement|null>(null);
  const [invite,setInvite]=useState<RemoteInviteDetails|null>(null);
  const [loading,setLoading]=useState(true);
  const [spaceOpen,setSpaceOpen]=useState(true);
  const [spaceMediaOnly,setSpaceMediaOnly]=useState(false);
  const [spaceRefreshing,setSpaceRefreshing]=useState(false);
  const spaceRequest=useRef(0);
  const [spaceError,setSpaceError]=useState("");
  const [ownerOpening,setOwnerOpening]=useState(false);
  const [ownerError,setOwnerError]=useState("");
  const [finishedProject,setFinishedProject]=useState<PublishedProject|null>(null);
  const [error,setError]=useState("");
  const [sending,setSending]=useState(false);
  const [currentIndex,setCurrentIndex]=useState(0);
  const [started,setStarted]=useState(false);
  const [reviewed,setReviewed]=useState(false);
  const [welcomeOpen,setWelcomeOpen]=useState(true);
  const [selfieSelected,setSelfieSelected]=useState(false);
  const [selfieBackupOpen,setSelfieBackupOpen]=useState(false);
  const [selfieRetry,setSelfieRetry]=useState<{blob:Blob;duration:number;partIndex:number;mime:string}|null>(null);
  const [mediaMode,setMediaMode]=useState(false);
  const [mediaBusy,setMediaBusy]=useState(false);
  const [restartNonce,setRestartNonce]=useState(0);
  const [uploadRetry,setUploadRetry]=useState<{blob:Blob;duration:number}|null>(null);
  const [sent,setSent]=useState(false);
  const [completionOpen,setCompletionOpen]=useState(false);
  const recorder=useRecorder();
  const pending=invite?.parts.filter(part=>!part.completed)??[];
  const currentPart=pending.find(part=>part.index===currentIndex)??pending[0];
  const load=async()=>{
    setLoading(true);setError("");
    try{
      const details=await resolveRemoteInvitation(token);
      setInvite(details);
      const first=details.parts.find(part=>!part.completed);
      setCurrentIndex(first?.index??0);
      const recovered=await restoreRemoteTakeDraft(token,details.parts);
      if(recovered?.voice){
        setCurrentIndex(recovered.partIndex);setUploadRetry(recovered.voice);setSelfieRetry(recovered.selfie);
        setStarted(true);setWelcomeOpen(false);setSpaceOpen(false);
        setError("Your unfinished upload was recovered from this device. Tap Retry upload to save your recording.");
      }else if(recovered?.selfie){
        setSelfieRetry(recovered.selfie);setSpaceOpen(false);setMediaMode(true);setWelcomeOpen(false);
      }
    }catch(issue){setError(issue instanceof Error?issue.message:"This invitation couldn't be opened.");}
    finally{setLoading(false);}
  };
  useEffect(()=>{void load();},[token]);
  const refreshCreative=useCallback(()=>{void resolveRemoteInvitation(token).then(details=>setInvite(details)).catch(()=>{});},[token]);
  // Poll only while viewing the shared space: never overwrite an active
  // interview, script editor or recording with an asynchronous refresh.
  const refreshSpace=useCallback(async()=>{
    const request=++spaceRequest.current;
    setSpaceRefreshing(true);
    try{const details=await resolveRemoteInvitation(token);if(request===spaceRequest.current){setInvite(details);setSpaceError("");}}
    catch(issue){if(request===spaceRequest.current)setSpaceError(issue instanceof Error?issue.message:"Couldn't refresh progress. Please try again.");}
    finally{if(request===spaceRequest.current)setSpaceRefreshing(false);}
  },[token]);
  const hasSpace=!!invite?.collaboration;
  useEffect(()=>{
    if(!spaceOpen||!hasSpace||finishedProject)return;
    const poll=()=>{if(document.visibilityState!=="hidden")void refreshSpace();};
    const timer=window.setInterval(poll,15000);
    window.addEventListener("focus",poll);
    return()=>{window.clearInterval(timer);window.removeEventListener("focus",poll);};
  },[spaceOpen,hasSpace,finishedProject,refreshSpace]);
  const returnToSpace=()=>{
    setSpaceOpen(true);setSpaceMediaOnly(false);setMediaMode(false);setStarted(false);
    setReviewed(false);setCompletionOpen(false);setError("");setOwnerError("");setFinishedProject(null);
    void refreshSpace();
    window.scrollTo(0,0);
  };
  const openFinished=async()=>{
    setSpaceRefreshing(true);setSpaceError("");
    try{const {project}=await viewFinishedCollaboration(token);setFinishedProject(project);window.scrollTo(0,0);}
    catch(issue){setSpaceError(issue instanceof Error?issue.message:"Couldn't open the finished Keep. Try again.");}
    finally{setSpaceRefreshing(false);}
  };
  const openOwnerKeep=async()=>{
    if(!invite||!isCollaborationCreator(invite)||ownerOpening)return;
    setOwnerOpening(true);setOwnerError("");
    try{
      const session=await activeKeepSession();
      if(!session){
        sessionStorage.setItem(COLLABORATION_SIGN_IN_TOKEN,token);
        window.location.assign("/app?next=collaboration");
        return;
      }
      const {keepId}=await resumeOwnerCollaboration(token);
      window.location.assign(keepCollaborationFinishPath(keepId));
    }catch(issue){setOwnerError(issue instanceof Error?issue.message:"Couldn't open your Keep. Try again.");}
    finally{setOwnerOpening(false);}
  };
  const waitingForApprovals=!!invite?.reviewRequired&&!!invite.approvedAt&&!invite.recordingUnlocked&&invite.parts.some(p=>!p.completed);
  useEffect(()=>{
    if(!waitingForApprovals||hasSpace)return;
    const timer=window.setInterval(refreshCreative,10000);
    window.addEventListener("focus",refreshCreative);
    return()=>{window.clearInterval(timer);window.removeEventListener("focus",refreshCreative);};
  },[waitingForApprovals,refreshCreative,hasSpace,spaceOpen]);
  const uploadSelfie=async(take:{blob:Blob;duration:number;partIndex:number;mime:string})=>{
    const extension=take.mime.includes("mp4")?"mp4":"webm";
    const file=new File([take.blob],`Selfie-part-${take.partIndex+1}.${extension}`,{type:take.mime||take.blob.type});
    await uploadRemoteMedia(token,file,"video",take.duration,"selfie",take.partIndex);
    const updated=await resolveRemoteInvitation(token);
    setInvite(updated);
    setSelfieRetry(null);
    await clearRemoteTakeDraft(token,"selfie");
  };
  // Ask about photos first. The front camera is only an optional fallback
  // when the contributor hasn't shared any visual memories.
  const beginRecording=(selfie:boolean)=>{
    setSelfieBackupOpen(false);setMediaMode(false);setStarted(true);setError("");
    setSelfieSelected(selfie);
    if(!selfie)recorder.disableSelfie();
  };
  const continueFromMedia=()=>{
    if(spaceMediaOnly){returnToSpace();return;}
    if(!pending.length){setMediaMode(false);setCompletionOpen(true);return;}
    if(started){setMediaMode(false);setError("");return;}
    if((invite?.mediaCount??0)===0){setSelfieBackupOpen(true);return;}
    beginRecording(false);
  };
  const startTake=async()=>{
    setError("");setSent(false);
    const success=await recorder.start({selfie:selfieSelected,countdown:true});
    if(success===false)setError(selfieSelected
      ?"Camera or microphone is unavailable. You can continue with voice only."
      :"Allow microphone access in your browser to record your message.");
  };
  const submit=async(blob:Blob,duration:number,selfie?:{blob:Blob;duration:number;partIndex:number;mime:string})=>{
    if(!currentPart)return;
    const partIndex=currentPart.index;
    if(selfie)setSelfieRetry(selfie);
    setSending(true);setError("");setUploadRetry({blob,duration});
    try{
      const localSaved=await saveRemoteTakeDraft(token,partIndex,currentPart.text,blob,duration,selfie);
      if(token&&!localSaved)setError("Device backup unavailable. Keep this page open while your voice uploads.");
      await uploadRemoteRecording(token,partIndex,blob,duration);
      await clearRemoteTakeDraft(token,"voice");
      const next=await resolveRemoteInvitation(token);
      setUploadRetry(null);
      let mediaSaved=true;
      // Wait for the optional video too, but never require a successful camera
      // upload to keep a successfully saved voice take.
      if(selfie){
        try{await uploadSelfie(selfie);}
        catch(issue){
          mediaSaved=false;
          setInvite(next);
          setError(issue instanceof Error?issue.message:"Selfie upload wasn't completed. Your voice was saved.");
          setMediaMode(true);
        }
      } else setInvite(next);
      // Do not show the introduction again between sections.
      setSent(true);
      const nextPart=next.parts.find(part=>!part.completed);
      if(nextPart){setCurrentIndex(nextPart.index);setStarted(true);}
      else if(mediaSaved&&next.parts.length>0){setCompletionOpen(true);}
    }catch(issue){setError(issue instanceof Error?issue.message:"Your recording didn't upload. Tap Retry to send it again.");}
    finally{setSending(false);}
  };
  const restartSection=async()=>{
    if(sending)return;
    recorder.cancel(); // Discard this unsaved take; previously uploaded sections stay safe.
    setRestartNonce(value=>value+1);
    setSent(false);setError("");setUploadRetry(null);
    await clearRemoteTakeDraft(token);
    const success=await recorder.start({selfie:selfieSelected,countdown:true});
    if(success===false)setError(selfieSelected?"Camera or microphone is unavailable. You can continue with voice only.":"Couldn't restart the microphone. Try Start recording again.");
  };
  const finish=async()=>{
    const result=await recorder.stop();
    if(!result||result.durationSec<.25){setError("That recording was too short. Try again.");return;}
    const selfie=result.selfieBlob?{
      blob:result.selfieBlob,duration:result.durationSec,partIndex:currentPart!.index,
      mime:result.selfieMimeType||result.selfieBlob.type
    }:undefined;
    // Keep the chosen mode for every remaining section, not just the first.
    await submit(result.blob,result.durationSec,selfie);
  };
  const recording=recorder.status==="recording"||recorder.status==="paused";
  const recordingPreparing=recorder.status==="countdown"||recorder.status==="requesting";
  if(loading)return <main className="flex min-h-dvh flex-col items-center justify-center bg-[#F7F5F2] px-7 text-[#30271F]">
    <span className="font-display text-[58px]">Keep</span><p className="mt-5 text-xs text-[#7B6A57]">Opening your private invitation…</p></main>;
  if(!invite)return <main className="flex min-h-dvh flex-col items-center justify-center bg-[#F7F5F2] px-7 text-center text-[#30271F]">
    <header className="flex w-full max-w-xl items-center justify-between"><span className="font-display text-[38px]">Keep</span><KeepCreativeHelp stage="collaboration" mode="Remote contributor" issue="Collaboration" onRetry={()=>void load()}/></header><h1 className="mt-8 font-display text-3xl">This invitation isn't available.</h1>
    <p role="alert" className="mt-3 max-w-xs text-sm leading-6 text-[#79695B]">{error||"Ask the creator for a new private link."}</p>
    <button type="button" onClick={()=>void load()} className="mt-6 flex min-h-12 items-center gap-2 rounded-xl border border-[#BEAD9C] px-5 text-xs"><RefreshCw className="size-4"/>Try again</button>
  </main>;
  if(finishedProject)return <>
    <div className="sticky top-0 z-[70] flex items-center justify-center border-b border-[#D8D0C7] bg-[#F7F5F2] px-4 py-2"><button type="button" onClick={returnToSpace} className="flex min-h-10 items-center gap-2 text-xs font-medium text-[#6E5946]"><ArrowLeft size={16}/> Back to collaboration</button></div>
    <KeepPublishedExperience project={finishedProject} experienceKey="collaboration"/>
  </>;
  if(invite.collaboration&&spaceOpen)return <KeepCollaborationSpace invite={invite} helpMenu={<KeepCreativeHelp stage="collaboration" mode="Remote contributor" issue={spaceError?"Collaboration":undefined} onRetry={()=>void refreshSpace()} disabled={ownerOpening}/>}
    onRefresh={()=>void refreshSpace()} refreshing={spaceRefreshing} error={spaceError}
    onWatch={()=>void openFinished()} onFinish={()=>void openOwnerKeep()} finishing={ownerOpening} finishError={ownerError}
    onContinue={()=>{spaceRequest.current++;setSpaceRefreshing(false);setSpaceOpen(false);setSpaceMediaOnly(false);setMediaMode(false);setStarted(false);setCurrentIndex(invite.parts.find(p=>!p.completed)?.index??0);window.scrollTo(0,0);}}
    onMedia={()=>{spaceRequest.current++;setSpaceRefreshing(false);setSpaceOpen(false);setSpaceMediaOnly(true);setMediaMode(true);window.scrollTo(0,0);}}/>;
  if(!spaceMediaOnly&&invite.creativeStory&&!invite.parts.length)return <KeepRemoteCreativeGuest token={token} invite={invite} onUpdate={setInvite} onRefresh={refreshCreative} {...(hasSpace?{onReturnToSpace:returnToSpace}:{})}/>;
  if(!spaceMediaOnly&&invite.reviewRequired&&invite.parts.length&&!invite.approvedAt)return <KeepRemoteScriptReview key={JSON.stringify(invite.parts)} token={token} invite={invite} onContinue={details=>{setInvite(details);if(details.selfDrafted){setSpaceOpen(false);setReviewed(true);}else if(hasSpace)returnToSpace();else refreshCreative();}}/>;
  if(!spaceMediaOnly&&waitingForApprovals)return <KeepRemoteApprovalWaiting invite={invite} onRefresh={refreshCreative}/>;
  if(!spaceMediaOnly&&!invite.reviewRequired&&invite.creativeStory&&invite.parts.length&&!reviewed&&!invite.parts.some(p=>p.completed))return <KeepRemoteScriptReview token={token} invite={invite} onContinue={details=>{setInvite(details);setReviewed(true);}}/>;
  if(mediaMode)return <main className="mx-auto min-h-dvh max-w-[590px] bg-[#F7F5F2] px-6 pb-14 pt-7 text-[#30271F]">
    <div className="flex items-center justify-between"><span className="font-display text-[38px]">Keep</span>
      <div className="flex items-center gap-3"><span className="rounded-full border border-[#D8C9BA] px-3 py-1.5 text-[10px] text-[#7D6A57]">Private invitation</span><div ref={setHelpTarget}/></div></div>
    {spaceMediaOnly&&<button type="button" disabled={mediaBusy||sending} className="flex min-h-10 items-center gap-2 text-xs text-[#7D6A57]" onClick={returnToSpace}><ArrowLeft size={15}/> Back to collaboration</button>}
    <p className="mt-9 text-[10px] font-semibold uppercase tracking-[.18em] text-[#8D735A]">A KEEP FOR {invite.recipientName.toUpperCase()}</p>
    <h1 className="mt-3 font-display text-[clamp(36px,9vw,49px)] leading-[1.1] tracking-[-.03em]">The moments that matter.</h1>
    <p className="mb-6 mt-3 text-[13px] leading-6 text-[#76695E]">Share the photos and short videos you’d love them to relive{pending.length>0?" before recording your message":""}. They’ll be shared privately with the Keep creator.</p>
    {selfieRetry&&<section className="mb-5 rounded-xl border border-[#C9B095] bg-[#FFF9ED] p-4">
      <p className="text-[12px] font-semibold">Your voice was received. The selfie video still needs to upload.</p>
      <p className="mt-1 text-[11px] leading-5 text-[#776454]">Retry without re-recording your voice.</p>
      <button type="button" disabled={sending} onClick={async()=>{
        setSending(true);setError("");
        try{await uploadSelfie(selfieRetry);}
        catch(issue){setError(issue instanceof Error?issue.message:"The selfie couldn't be sent. Try again.");}
        finally{setSending(false);}
      }} className="mt-3 flex min-h-11 w-full items-center justify-center rounded-lg bg-[#211B17] text-xs font-semibold text-white disabled:opacity-50">
        {sending?"Sending selfie…":"Retry selfie upload"}
      </button>
      <button type="button" className="mt-2 min-h-9 w-full text-xs text-[#7D6550]" onClick={()=>{setSelfieRetry(null);setError("");void clearRemoteTakeDraft(token,"selfie");}}>Skip selfie video</button>
      {error&&<p role="alert" className="mt-2 text-[11px] text-[#9D4C3B]">{error}</p>}
    </section>}
    <KeepRemoteMediaContributor helpTarget={helpTarget} helpDisabled={sending||selfieBackupOpen} token={token} mediaCount={invite.mediaCount??0}
      contributorCount={remoteContributionCount(invite)} totalWordCount={invite.totalWordCount??0}
      onBusyChange={setMediaBusy} onUploaded={count=>setInvite(old=>old?{...old,mediaCount:count}:old)}/>
    <button type="button" disabled={mediaBusy||sending||!!selfieRetry} onClick={continueFromMedia} className="mt-4 keep-contribution-action keep-contribution-action--finish">
      <span>{spaceMediaOnly?"Return to collaboration":pending.length>0?(started?"Return to recording":"Continue to recording"):"I'm finished · Thank you"}</span>
      <span className="keep-contribution-action__icon" aria-hidden="true">
        {pending.length>0?<ArrowRight className="size-[17px]"/>:<Check className="size-[17px]"/>}
      </span>
    </button>
    <KeepSelfieBackup open={selfieBackupOpen} momentCount={invite.mediaCount??0}
      onClose={()=>setSelfieBackupOpen(false)} onVoice={()=>beginRecording(false)} onSelfie={()=>beginRecording(true)}/>
  </main>;
  if(!pending.length)return <main className="flex min-h-dvh flex-col items-center justify-center bg-[#F7F5F2] px-7 text-center text-[#30271F]">
    <header className="mb-8 flex w-full max-w-xl items-center justify-between"><span className="font-display text-[38px]">Keep</span><KeepCreativeHelp stage="collaboration" mode="Remote contributor" disabled={completionOpen||sending} onRetry={hasSpace?()=>void refreshSpace():undefined}/></header>
    <div className="flex size-16 items-center justify-center rounded-full border border-[#D7C9BA] bg-[#F1E5D6]"><CircleCheck className="size-8 text-[#648364]"/></div>
    <p className="mt-7 text-[10px] font-semibold uppercase tracking-[.2em] text-[#8F775E]">CONTRIBUTION COMPLETE</p>
    <h1 className="mt-4 font-display text-[clamp(40px,11vw,58px)] leading-[1.05]">Your part is kept.</h1>
    <p className="mt-5 max-w-xs text-sm leading-7 text-[#6E6257]">
      {isCollaborationCreator(invite)? "Your recordings and shared moments are safely saved. Return to the collaboration to finish your Keep when everyone is ready.":<>Thank you, {invite.contributorName}. Your recordings and any photos or videos you shared are safely with {invite.creatorName}, who will finish the Keep for {invite.recipientName}.</>}
    </p>
    <p className="mt-5 max-w-xs rounded-xl border border-[#E3D9CB] bg-[#F0E9DF] px-5 py-4 text-sm leading-6 text-[#4B3E32]">{isCollaborationCreator(invite)?<><strong className="block">Your voice is saved.</strong> Return to the collaboration for your next step.</>:<><strong className="block">You’re all done.</strong> You can safely close this page. There’s nothing else you need to do.</>}</p>
    {invite.independentContributions&&typeof window!=="undefined"&&new URLSearchParams(window.location.search).get("sameDevice")==="1"&&<button type="button" className="mt-7 keep-message-actions__primary w-full max-w-xs" onClick={()=>window.history.back()}>Return to the creator’s device <ArrowRight size={18}/></button>}
    {hasSpace&&<button type="button" className="mt-7 keep-message-actions__primary w-full max-w-xs" onClick={returnToSpace}><span>Back to collaboration</span><ArrowRight size={18}/></button>}
    <button type="button" onClick={()=>setMediaMode(true)} className="mt-9 flex min-h-12 items-center gap-2 rounded-xl border border-[#BFAE9D] bg-[#FFFCF8] px-5 text-sm font-medium"><ImagePlus className="size-4"/> Add more photos or videos</button>
    <p className="mt-12 font-display text-2xl italic text-[#806B56]">Some things are worth keeping.</p>
    <KeepContributorConfirmation open={completionOpen&&!sending&&!selfieRetry} onDone={()=>{setCompletionOpen(false);if(hasSpace&&!invite.independentContributions)returnToSpace();}} stage="complete" isCreator={isCollaborationCreator(invite)} contributorName={invite.contributorName} creatorName={invite.creatorName} recipientName={invite.recipientName}/>
  </main>;

  if(!started)return <main className="mx-auto min-h-dvh max-w-[590px] bg-[#F7F5F2] px-6 pb-14 pt-7 text-[#30271F]"><div className="flex items-center justify-between"><span className="font-display text-[38px]">Keep</span><div className="flex items-center gap-3"><span className="rounded-full border border-[#D8C9BA] px-3 py-1.5 text-[10px] text-[#7D6A57]">PRIVATE RECORDING</span><KeepCreativeHelp stage="recording" mode="Remote contributor" disabled={welcomeOpen}/></div></div>
    {hasSpace&&<button type="button" className="mt-3 flex min-h-10 items-center gap-2 text-xs text-[#7D6A57]" onClick={returnToSpace}><ArrowLeft size={15}/> Back to collaboration</button>}
    <p className="mt-10 text-[10px] font-semibold uppercase tracking-[.18em] text-[#8D735A]">YOUR RECORDING PLAN</p>
    <h1 className="mt-3 font-display text-[clamp(38px,10vw,50px)] leading-[1.08] tracking-[-.03em]">A few short sections. One meaningful message.</h1>
    <p className="mt-4 text-[13px] leading-7 text-[#76695E]">
      You have {invite.parts.length} {invite.parts.length===1?"section":"sections"} to record for {invite.recipientName}. Your own words appear in the teleprompter, one section at a time. Your parts are about {formatKeepTime(estimateKeepSeconds(countKeepWords(invite.parts.map(part=>part.text).join(" "))))} aloud. The whole Keep is ideally {invite.independentContributions?keepLengthPolicy(remoteContributionCount(invite)).targetLength:KEEP_TARGET_LENGTH}.
    </p>
    <div className="mt-7 rounded-[20px] border border-[#DFD3C5] bg-[#FFFCF7] p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[.12em] text-[#8A725A]">YOUR PROGRESS</p>
        <p className="text-[12px] font-semibold text-[#4E4237]">{invite.parts.length-pending.length} of {invite.parts.length} saved</p>
      </div>
      <div className="mt-4 space-y-2">
        {invite.parts.map((part,index)=><div key={part.index} className="flex items-center gap-3 rounded-xl bg-[#F4EEE6] px-3 py-3">
          <span className={`flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${part.completed?"bg-[#DFEDDB] text-[#456E42]":"bg-[#E7D9C7] text-[#624C37]"}`}>{part.completed?<Check className="size-4"/>:index+1}</span>
          <span className="flex-1 text-[12px] font-medium">Section {index+1} of {invite.parts.length}</span>
          <span className="text-[11px] text-[#7A6B5D]">{part.completed?"Saved":part.index===currentPart?.index?"Up next":"To record"}</span>
        </div>)}
      </div>
    </div>
    <p className="mt-5 text-center text-[12px] leading-6 text-[#716456]">First, share any photos or short videos you have. Then record your message somewhere quiet. After each section saves, Keep takes you directly to the next one.</p>
    <button type="button" onClick={()=>{setError("");setMediaMode(true);}} className="mt-5 flex min-h-14 w-full items-center justify-between rounded-xl bg-[#151310] px-5 text-[13px] font-semibold text-[#FAF4EB]">
      Continue to photos &amp; videos <ArrowRight className="size-5"/>
    </button>
    <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-[#8A7865]"><ShieldCheck className="size-3.5"/> Your recordings and moments are private.</p>
    {welcomeOpen&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-[#211C17]/65 px-4 py-7 backdrop-blur-sm">
      <section role="dialog" aria-modal="true" aria-labelledby="keep-contributor-welcome" className="max-h-[calc(100dvh-3rem)] w-full max-w-[480px] overflow-y-auto rounded-[28px] border border-[#E0D4C8] bg-[#FFFCF7] p-7 text-[#30271F] shadow-[0_25px_80px_rgba(0,0,0,.19)]">
        <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#8F775E]">A PERSONAL INVITATION</p>
        <h2 id="keep-contributor-welcome" className="mt-6 font-display text-[clamp(37px,9vw,50px)] leading-[1.08] tracking-[-.035em]">Your voice & memories matter, {invite.contributorName}.</h2>
        <p className="mt-5 text-[13px] leading-7 text-[#776B60]">
          {invite.creatorName} is creating a personal Keep for <strong className="font-medium text-[#3B3026]">{invite.recipientName}</strong>{invite.occasion?` for ${invite.occasion.toLowerCase()}`:""}—and would love for you to be part of it.
        </p>
        <p className="mt-4 text-[12px] leading-6 text-[#776B60]">Everything you record will be shared privately with the creator and woven into this meaningful gift.</p>
        <button type="button" onClick={()=>setWelcomeOpen(false)} className="mt-7 flex min-h-14 w-full items-center justify-between rounded-xl bg-[#171512] px-5 text-[13px] font-semibold text-[#F8F1E8]">
          I'm ready <ArrowRight className="size-5"/>
        </button>
      </section>
    </div>}
  </main>;
  return <main className="flex h-[100dvh] min-h-0 flex-col overflow-hidden bg-[#F7F5F2] px-3 pb-[max(8px,env(safe-area-inset-bottom))] pt-[max(7px,env(safe-area-inset-top))] text-[#30271F]">
    <div className="mx-auto flex w-full max-w-[620px] shrink-0 items-center justify-between gap-2 px-2 pb-2">
      <div><p className="text-[10px] font-semibold uppercase tracking-[.15em] text-[#8F775E]">KEEP · REMOTE RECORDING</p>
        <p className="font-display text-[21px]">{invite.contributorName}'s turn</p></div>
      <div className="flex flex-col items-end gap-1"><p className="text-[11px] text-[#827568]">Section {invite.parts.findIndex(p=>p.index===currentPart!.index)+1} of {invite.parts.length} · {pending.length-1} after this</p><KeepCreativeHelp stage="recording" mode="Remote contributor" disabled={recording||recordingPreparing||sending} issue={error?uploadRetry?"Upload":"Recording":undefined} onRetry={uploadRetry?()=>void submit(uploadRetry.blob,uploadRetry.duration,selfieRetry??undefined):undefined} onVoiceOnly={selfieSelected&&!uploadRetry?()=>{recorder.disableSelfie();setSelfieSelected(false);setError("");}:undefined}/></div>
    </div>
    {sent&&!recording&&!sending&&<p role="status" className="mx-auto mb-2 w-full max-w-[620px] rounded-lg bg-[#EAF3E6] px-3 py-2 text-center text-[11px] font-semibold text-[#517449]">Section saved successfully · {pending.length} {pending.length===1?"section":"sections"} remaining</p>}
    <div className="mx-auto flex w-full max-w-[620px] min-h-0 flex-1 flex-col">
      <KeepTeleprompter key={currentPart!.index} label="YOUR EXACT WORDS" speaker={invite.contributorName}
        text={currentPart!.text} cameraStream={selfieSelected?recorder.previewStream:null}
        isRecording={recording} isPaused={recorder.status==="paused"} elapsed={recorder.elapsed} countdown={recorder.countdown} preparing={recordingPreparing}
        onRestartRecording={restartSection} restartNonce={restartNonce}/>
    </div>
    <div className="mx-auto w-full max-w-[620px] shrink-0 pt-2">
      {error&&<p role="alert" className="mb-2 rounded-lg border border-[#E0B0A7] bg-[#FFF1ED] px-3 py-2 text-[11px] text-[#9A4339]">{error}</p>}
      {sending? <p role="status" className="rounded-xl bg-[#E9DFD3] p-4 text-center text-[12px] font-medium">Uploading your voice securely… If interrupted, reopen this invitation to recover your take.</p>
      : uploadRetry ? <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={()=>void submit(uploadRetry.blob,uploadRetry.duration,selfieRetry??undefined)} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#171512] px-2 text-xs font-medium text-[#F9F1E7]"><RefreshCw className="size-4"/>Retry upload</button>
          <button type="button" onClick={()=>{if(!window.confirm("Discard this saved take and record again?"))return;setUploadRetry(null);setSelfieRetry(null);setError("");void clearRemoteTakeDraft(token);}} className="min-h-12 rounded-xl border border-[#C9B9AA] px-2 text-xs">Record again</button>
        </div>
      : recording ? <div className={recorder.canPause?"grid grid-cols-2 gap-2":"grid grid-cols-1 gap-2"}>
          {recorder.canPause&&<button type="button" onClick={recorder.status==="paused"?recorder.resume:recorder.pause} className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#BEB0A1] bg-[#FCF8F3] text-sm">
            {recorder.status==="paused"?<Mic className="size-4"/>:<Pause className="size-4"/>}{recorder.status==="paused"?"Resume":"Pause"}
          </button>}
          <button type="button" onClick={()=>void finish()} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#161411] px-4 text-sm font-medium text-white"><Square className="size-4" fill="currentColor"/> {pending.length===1?"Save final section":"Save & next section"}</button>
        </div>
      : <button type="button" disabled={recordingPreparing||recorder.supported!==true} onClick={()=>void startTake()}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#171512] text-sm font-semibold text-[#FAF5ED] disabled:opacity-50"><Mic className="size-4"/> {recordingPreparing?"Getting ready…":"Start recording"}</button>}
      {selfieSelected&&error&&!recording&&!recordingPreparing&&!sending&&!uploadRetry&&<button type="button"
        onClick={()=>{recorder.disableSelfie();setSelfieSelected(false);setError("");}}
        className="mt-2 min-h-10 w-full rounded-lg border border-[#C9B9AA] text-xs font-medium text-[#69523E]">
        Continue with voice only
      </button>}
    </div>
  </main>;
}
