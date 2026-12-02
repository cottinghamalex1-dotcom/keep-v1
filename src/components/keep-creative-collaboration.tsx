import { KeepCreativeHelp } from "@/components/keep-creative-help";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Check, Clipboard, RefreshCw, Share2, ShieldCheck, Sparkles, Users } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { KeepCreativeInterview, emptyStory } from "./keep-creative-interview";
import { fetchCollaborativeDraft, suggestContributionOrder, type InterviewContext } from "@/lib/keep-ai";
import { activeKeepSession, saveCloudDraft } from "@/lib/keep-cloud";
import { createRemoteInvite, listRemoteInvites, type RemoteInviteStatus } from "@/lib/keep-remote";
import type { CreativeStory, KeepProject } from "@/lib/keep-project";
import { keepInvitationOccasion } from "@/lib/keep-invitation-occasion";
import { KeepSharedIntention } from "./keep-shared-intention";

const EXPECTED_COMBINE_MS = 20_000;

function CombineProgress({ startedAt }: { startedAt: number }) {
  const [elapsed, setElapsed] = useState(() => Math.max(0, Date.now() - startedAt));
  useEffect(() => {
    const tick = () => setElapsed(Math.max(0, Date.now() - startedAt));
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [startedAt]);
  // Fast generations need no separate waiting panel. We don't have measured
  // AI progress, so the bar is explicitly an estimate and never reaches 100%
  // until the request really succeeds.
  if (elapsed < 2_000) return null;
  const overdue = elapsed >= EXPECTED_COMBINE_MS;
  const fill = Math.min(92, Math.max(5, elapsed / EXPECTED_COMBINE_MS * 100));
  const secondsLeft = Math.max(5, Math.ceil((EXPECTED_COMBINE_MS - elapsed) / 5_000) * 5);
  return <div className="rounded-2xl border border-[#DDD5CB] bg-[#FFFDF9] p-4 text-center">
    <p role="status" className="text-sm font-medium">{overdue ? "Taking a little longer than expected…" : "Creating your shared message…"}</p>
    <div role="progressbar" aria-label="Bringing your stories together" aria-valuetext={overdue ? "Still working" : "Estimated progress"} className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#E7DED3]">
      <div aria-hidden="true" className={`h-full rounded-full bg-[#867158] transition-[width] duration-500 motion-reduce:transition-none ${overdue ? "motion-safe:animate-pulse" : ""}`} style={{width:`${fill}%`}}/>
    </div>
    <div className="mt-2 flex justify-between text-[11px] tabular-nums text-muted-foreground">
      <span role="timer" aria-live="off">{Math.floor(elapsed / 1000)}s elapsed</span>
      <span>{overdue ? "Still working" : `Est. ~${secondsLeft}s left`}</span>
    </div>
    <p className="mt-3 text-xs leading-5 text-muted-foreground">Everyone’s submitted words are safe. Your message will appear as soon as it’s ready.</p>
  </div>;
}

export function KeepCreativeCollaboration({project,onChange,onComplete,renderHeader}:{project:KeepProject;onChange:(change:Partial<KeepProject>)=>void;onComplete:(change:Partial<KeepProject>)=>void;renderHeader?:(onBack:(()=>void)|undefined,help:ReactNode)=>ReactNode}) {
  const people=project.contributors??[];
  const independent=!!project.independentContributions;
  const remote=independent||project.voiceRecordingLocation==="remote";
  const [active,setActiveState]=useState<string|null>(project.activeContributorId??null);
  const setActive=(id:string|null)=>{setActiveState(id);onChange({activeContributorId:id});};
  const [statuses,setStatuses]=useState<RemoteInviteStatus[]>([]);
  const [invitation,setInvitation]=useState<{id:string;name:string;mode:"share"|"copy"|"here";message:string;url:string}|null>(null);
  const [messageEdits,setMessageEdits]=useState<Record<string,string>>({});
  const [inviteError,setInviteError]=useState("");
  const [sharing,setSharing]=useState(false);
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [refreshError,setRefreshError]=useState("");
  const [combineStartedAt,setCombineStartedAt]=useState<number|null>(null);
  const combining=useRef(false);
  const [notice,setNotice]=useState("");
  const context:InterviewContext={recipientName:project.recipientName,relationship:project.relationship,occasion:project.occasion,occasionDetail:project.occasionDetail??"",intent:project.intent,recipientFeelings:project.recipientFeelings??[],answers:[]};
  const refresh=async()=>{if(!remote||!project.publicationId)return;try{setStatuses((await listRemoteInvites(project.publicationId)).invites);setRefreshError("");}catch{setRefreshError("Unable to refresh invitations right now. Please try again.");}};
  useEffect(()=>{if(!remote)return;void refresh();const timer=window.setInterval(()=>void refresh(),15000);const focus=()=>void refresh();window.addEventListener("focus",focus);return()=>{window.clearInterval(timer);window.removeEventListener("focus",focus);};},[remote,project.publicationId]);
  const storyOf=(id:string,index:number):CreativeStory|undefined=>remote&&(independent||index>0)?(statuses.find(s=>s.contributorId===id)?.creativeStory??people[index]?.story):people[index]?.story;
  const completed=(id:string)=>{const status=statuses.find(s=>s.contributorId===id);return !!status?.selfDrafted&&!!status.approvedAt&&status.total>0&&status.completed===status.total;};
  const ready=people.filter((p,i)=>independent?completed(p.id):storyOf(p.id,i)?.completed).length;
  const allReady=people.length>=2&&ready===people.length;
  const selected=independent?undefined:people.find(p=>p.id===active);
  const save=async(story:CreativeStory)=>{
    const contributors=people.map(p=>p.id===active?{...p,relationship:story.relationship,story}:p);
    onChange({contributors,collaborativeCreative:true});
  };
  const invitationText=(name:string)=>`Hi ${name}! I'd love to create a Keep with you for ${keepInvitationOccasion(project)}. This private link lets you share your own memories, photos and voice. No account needed:`;
  const prepareInvitation=async(id:string,name:string,mode:"share"|"copy"|"here")=>{
    setInvitation({id,name,mode,message:messageEdits[id]??invitationText(name),url:""});
    setBusy(id);setError("");setNotice("");setInviteError("");
    try{
      const session=await activeKeepSession();if(!session||!project.publicationId)throw new Error("Sign in to Keep to send a private invitation.");
      // A brand-new draft may not exist in the cloud yet. In that case
      // save it below before requesting its first invitation.
      const latest=await listRemoteInvites(project.publicationId).catch(()=>null);
      if(latest)setStatuses(latest.invites);
      const existing=latest?.invites.find(item=>item.contributorId===id);
      let url=existing?.url;
      if(!url){
        const person=people.find(p=>p.id===id)!;
        await saveCloudDraft({...project,stage:"collaboration",collaborativeCreative:true},session);
        const result=await createRemoteInvite({keepId:project.publicationId,contributorId:id,contributorName:person.name,creatorName:people[0]?.name??"",recipientName:project.recipientName,occasion:project.occasion,parts:[],creative:true,relationship:person.relationship||(id===people[0]?.id?project.relationship:"")});
        url=result.url;
        await refresh();
      }
      setInvitation(current=>current?.id===id?{...current,url}:current);
    }catch(e){setInviteError(e instanceof Error?e.message:"Couldn't prepare this invitation. Please try again.");}finally{setBusy("");}
  };
  const sendInvitation=async()=>{
    if(!invitation?.url||!invitation.message.trim()||sharing)return;
    const message=invitation.message.trim()+"\n\n"+invitation.url;
    setSharing(true);setInviteError("");
    try{
      if(invitation.mode==="here"){window.location.assign(invitation.url+(independent?"&sameDevice=1":""));return;}
      if(invitation.mode==="share"&&navigator.share){
        await navigator.share({text:message});
      }else{
        await navigator.clipboard.writeText(message);
        setNotice(invitation.mode==="copy"?"Invitation copied.":"Invitation copied. Paste it into your preferred messaging app.");
      }
      setInvitation(null);
    }catch(e){
      if(e instanceof Error&&e.name==="AbortError")return;
      setInviteError("Couldn't "+(invitation.mode==="copy"?"copy":"share")+" the invitation. Please try again.");
    }finally{setSharing(false);}
  };
  const combine=async()=>{
    if(combining.current||busy||!allReady)return;
    if(independent&&project.finalVoiceRecording){setError("Your combined voice is already saved. Continue editing your Keep rather than reassembling it.");return;}
    if((project.finalVoiceRecording||project.voiceParts?.length)&&!window.confirm("Creating a new shared message may require recording changed speaking parts again. Unchanged local recordings will be kept. Continue?"))return;
    combining.current=true;setBusy("combine");setError("");setRefreshError("");setCombineStartedAt(Date.now());
    try{
      const latest=remote&&project.publicationId?(await Promise.race([listRemoteInvites(project.publicationId),new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error("Unable to refresh contributor submissions. Please try again.")),8_000))])).invites:statuses;
      if(remote)setStatuses(latest);
      const contributors=people.map((p,i)=>({...p,story:remote&&(independent||i>0)?latest.find(s=>s.contributorId===p.id)?.creativeStory??p.story:p.story}));
      if(independent){
        const sections=people.flatMap(person=>{
          const status=latest.find(s=>s.contributorId===person.id);
          if(!status?.selfDrafted||!status.approvedAt||!status.parts?.length||status.total!==status.parts.length||status.completed!==status.total)throw new Error("Wait until every contributor has finished recording.");
          return status.parts.map(part=>({id:person.id+":"+part.index,name:person.name,contributorId:person.id,index:part.index,text:part.text.trim()}));
        });
        const order=await suggestContributionOrder(sections.map(({id,name,text})=>({id,name,text})));
        const ordered=order.map(id=>sections.find(part=>part.id===id)!);
        onComplete({contributors,collaborativeCreative:true,independentContributions:true,voiceRecordingLocation:"remote",messageParagraphs:ordered.map(p=>p.text),paragraphSpeakers:ordered.map(p=>p.contributorId),voiceParts:[],groupVoiceSignature:"",contributionSourceIndexes:ordered.map(p=>p.index),messageSource:"ai",remoteReviewFinished:true,remoteInviteStep:1});
        return;
      }
      if(contributors.some(p=>!p.story?.completed))throw new Error("Wait until everyone has submitted their memories.");
      const {parts,sourceFallback}=await fetchCollaborativeDraft(context,contributors.map(p=>({id:p.id,name:p.name,story:p.story!})));
      if(sourceFallback)throw new Error("We couldn’t write your shared message yet. Everyone’s submitted words are safe. Please try again.");
      onComplete({contributors,collaborativeCreative:true,messageParagraphs:parts.map(p=>p.text),paragraphSpeakers:parts.map(p=>p.contributorId),messageSource:"ai",remoteReviewFinished:false,remoteInviteStep:0,voiceParts:(project.voiceParts??[]).filter(part=>parts[part.paragraphIndex]?.contributorId===part.contributorId&&parts[part.paragraphIndex]?.text.trim()===part.textFingerprint&&!!part.audioId),groupVoiceSignature:"",finalVoiceRecording:null});
    }catch(e){
      const message=e instanceof Error?e.message:"";
      setError(message.startsWith("We couldn’t")||message.startsWith("Wait until")?message:"We couldn’t bring your stories together right now. Everyone’s submitted words are still safe. Please try again.");
    }finally{combining.current=false;setCombineStartedAt(null);setBusy("");}
  };
  const header=(onBack:(()=>void)|undefined,help:ReactNode)=>renderHeader?renderHeader(onBack,help):<div className="flex justify-end px-6 pt-4">{help}</div>;
  const [helpTarget,setHelpTarget]=useState<HTMLDivElement|null>(null);
  if(selected)return <>{header(()=>setActive(null),<div ref={setHelpTarget}/>)}<div className="mx-auto max-w-xl px-6 pb-12 pt-8">
    <KeepCreativeInterview helpTarget={helpTarget} helpMode={remote?"Remote creator":"Together"} cloudAutosave contributorCount={people.length} recoveryKey={project.publicationId?`keep:interview:${project.publicationId}:${selected.id}`:undefined} key={selected.id} name={selected.name} context={context} story={selected.story??(people[0]?.id===selected.id&&project.interviewAnswers.length?{relationship:selected.relationship||project.relationship,answers:project.interviewAnswers.filter(a=>a.transcript?.trim()).map(a=>({question:a.question,transcript:a.transcript!})).slice(0,4),completed:false}:(people[0]?.id===selected.id&&project.writtenText.trim()?{...emptyStory(selected.relationship||project.relationship),written:project.writtenText}:emptyStory(selected.relationship||(people[0]?.id===selected.id?project.relationship:""))))} onSave={save} onDone={()=>setActive(null)}/>
  </div></>;
  return <>{header(undefined,<KeepCreativeHelp stage="collaboration" mode={remote?"Remote creator":"Together"} disabled={!!busy||!!invitation} issue={error||refreshError?"Collaboration":undefined} onRetry={remote?()=>void refresh():undefined}/>)}<div className="mx-auto max-w-xl space-y-5 px-6 pb-12 pt-8 text-[#30271F]">
    <header><p className="eyebrow">CREATING TOGETHER</p><h1 className="mt-2 font-display text-[clamp(36px,9vw,48px)] leading-tight">Every story matters.</h1><p className="mt-3 text-sm leading-6 text-muted-foreground">{remote?"Share memories on this device or invite contributors from anywhere.":"Take turns sharing your own memories on this device."}</p></header>
    <KeepSharedIntention message={project.intent} feelings={project.recipientFeelings} note="Everyone brings their own perspective to this shared gift." />
    <div className="rounded-2xl border border-[#DDD5CB] bg-[#FFFDF9] p-4">
      <p className="eyebrow mb-2">YOUR COLLABORATION</p><h2 className="font-display text-2xl mb-2">{allReady?"Ready to bring it together":"Share your memories"}</h2><p className="mb-4 text-xs leading-5 text-muted-foreground">{independent?(allReady?"Everyone’s words and voices are saved. Bring the recordings together.":"Each person can complete their own words, voice and optional moments in one sitting."):(allReady?"Everyone has contributed. Create your shared message next.":"Everyone shares their own words first. Next, you’ll review the shared message and record your voices.")}</p><div className="flex items-center justify-between gap-3"><span aria-live="polite" className="text-sm font-medium">{ready} of {people.length} {independent?"contributions complete":"stories submitted"}</span>{remote&&<button className="flex items-center gap-1 text-xs" type="button" disabled={!!busy} onClick={()=>void refresh()}><RefreshCw size={14}/> Refresh</button>}</div>
      <div role="progressbar" aria-label="Stories submitted" aria-valuemin={0} aria-valuemax={people.length||1} aria-valuenow={ready} className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#E7DED3]"><div className="h-full rounded-full bg-[#867158]" style={{width:`${people.length?ready/people.length*100:0}%`}}/></div>
    </div>
    {people.map((p,i)=>{const story=storyOf(p.id,i);const local=!independent&&(!remote||i===0);const status=statuses.find(s=>s.contributorId===p.id);return <section key={p.id} className="space-y-3 rounded-2xl border border-[#DDD5CB] bg-[#FFFDF9] p-4">
      <div className="flex items-center gap-3"><div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#EEE5D9] font-display text-xl">{p.name.charAt(0).toUpperCase()}</div><div className="min-w-0 flex-1"><h2 className="font-display text-2xl">{p.name} {i===0&&<span className="font-sans text-xs text-muted-foreground">(You)</span>}</h2><p className="text-xs text-muted-foreground">{story?.relationship||p.relationship||"Contributor"}</p></div><span className="rounded-full bg-[#EEEAE3] px-2.5 py-1 text-[11px]">{independent?(completed(p.id)?"Complete ✓":status?.approvedAt?"Recording":status?.total?"Reviewing words":story?.completed?"Preparing words":status?"Invited":"Not started"):story?.completed?"Submitted ✓":(story?.answers.length||story?.written?.trim()||story?.question)?"In progress":status?"Invited":"Not started"}</span></div>
      {(!independent&&!story?.completed)&&<p className="text-xs leading-5 text-muted-foreground">{local?"Share your own memories by answering questions or writing in your own words.":status?"Waiting for their memories. You can resend the same private invitation.":"Send a private invitation so they can contribute from their own device."}</p>}
      {local?<button className="keep-message-actions__primary w-full" type="button" disabled={!!busy} onClick={()=>setActive(p.id)}><span>{story?.completed?"Review my memories":(story?.answers.length||story?.written?.trim()||story?.question)?"Continue my memories":"Start"}</span><span className="keep-message-actions__arrow" aria-hidden="true"><ArrowRight size={18}/></span></button>:(independent?!completed(p.id):!story?.completed)&&
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="keep-message-actions__primary col-span-2 w-full" disabled={!!busy} onClick={()=>void prepareInvitation(p.id,p.name,"here")}><span>{independent?(i===0?"Complete my contribution":"Contribute on this device"):"Share memories here"}</span><span className="keep-message-actions__arrow" aria-hidden="true"><ArrowRight size={18}/></span></button>
          <button type="button" className="keep-invite-action" disabled={!!busy} onClick={()=>void prepareInvitation(p.id,p.name,"share")}><Share2 size={16} aria-hidden="true"/>Share invitation</button>
          <button type="button" className="keep-invite-action keep-invite-action--copy" disabled={!!busy} onClick={()=>void prepareInvitation(p.id,p.name,"copy")}><Clipboard size={16} aria-hidden="true"/>Copy invitation</button>
        </div>}
      {story?.completed&&<details className="text-sm text-muted-foreground"><summary className="cursor-pointer">View submitted memories</summary><div className="mt-3 space-y-3">{story.answers.map((a,j)=><p key={j}><strong>{a.question}</strong><br/>{a.transcript}</p>)}{story.written&&<p>{story.written}</p>}</div></details>}
    </section>;})}
    <Dialog open={!!invitation} onOpenChange={open=>{if(!open&&!sharing)setInvitation(null);}}>
      <DialogContent className="max-h-[85dvh] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-[24px] border-[#DDD5CB] bg-[#FFFDF9] p-6 text-[#30271F]">
        <div className="space-y-2 pr-5">
          <p className="eyebrow">A PERSONAL INVITATION</p>
          <DialogTitle className="font-display text-[30px] font-normal leading-tight">Invite {invitation?.name}.</DialogTitle>
          <DialogDescription className="text-sm leading-6">{invitation?.mode==="here"?"Open their private contribution page on this device.":"Make this message your own before you send it."}</DialogDescription>
        </div>
        {invitation?.mode!=="here"&&<label className="space-y-2 text-xs font-medium text-[#6A5849]">
          Your invitation message
          <textarea className="keep-premium-field block min-h-40 w-full resize-y rounded-xl p-3 text-[16px] leading-6 text-[#30271F]" value={invitation?.message??""} disabled={sharing} onChange={event=>{
            const message=event.target.value;
            setInvitation(current=>current?{...current,message}:current);
            if(invitation)setMessageEdits(current=>({...current,[invitation.id]:message}));
          }}/>
        </label>}
        <div className="flex items-start gap-2 rounded-xl bg-[#F3EEE6] p-3 text-xs leading-5 text-[#6A5849]">
          <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden="true"/> {busy?"Preparing their private invitation…":invitation?.url?"Their private invitation link is automatically included.":"A private invitation link will be included when ready."}
        </div>
        {inviteError&&<p role="alert" className="text-sm text-[#9A4339]">{inviteError}</p>}
        <button type="button" className="keep-message-actions__primary w-full" disabled={!!busy||sharing||!invitation?.url||!invitation.message.trim()} onClick={()=>void sendInvitation()}>
          <span>{busy?"Preparing invitation…":sharing?"One moment…":invitation?.mode==="here"?"Open contribution page":invitation?.mode==="copy"?"Copy invitation":"Share invitation"}</span>
          <span className="keep-message-actions__arrow" aria-hidden="true">{invitation?.mode==="copy"?<Clipboard size={17}/>:<Share2 size={17}/>}</span>
        </button>
      </DialogContent>
    </Dialog>
    {notice&&<p role="status" className="text-sm">{notice}</p>}
    {(error||refreshError)&&<p role="alert" className="rounded-xl bg-[#FFF1ED] p-3 text-sm text-[#9A4339]">{error||refreshError}</p>}
    <button className="keep-message-actions__primary w-full" type="button" disabled={!allReady||!!busy} onClick={()=>void combine()}><span>{busy==="combine"?"Bringing your stories together…":independent?"Bring our stories together":project.collaborativeCreative&&project.messageParagraphs.length?"Regenerate transcript":"Bring our stories together"}</span><span className="keep-message-actions__arrow" aria-hidden="true"><Sparkles size={19}/></span></button>
    {busy==="combine"&&combineStartedAt!==null&&<CombineProgress startedAt={combineStartedAt}/>}
    <p className="flex items-center justify-center gap-2 text-center text-xs leading-5 text-muted-foreground">{ready===people.length?<Check size={15}/>:<Users size={15}/>} {independent?(allReady?"Every contribution is complete.":"No one needs to wait to finish their own contribution."):(ready===people.length?"Everyone’s story is ready.":"Once everyone has contributed, we’ll create your shared message.")}</p>
  </div></>;
}
