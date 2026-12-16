import { useEffect, useLayoutEffect, useId, useRef, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { KeepCreativeHelp } from "@/components/keep-creative-help";
import { alternateHelpQuestion } from "@/lib/keep-creative-help";
import { ArrowRight, Mic, Square, Sparkles } from "lucide-react";
import { fetchCreativeQuestion, transcribeAudio, type InterviewContext } from "@/lib/keep-ai";
import type { CreativeStory } from "@/lib/keep-project";
import { clearGuestDraft,draftFingerprint,readGuestDraft,saveGuestDraft } from "@/lib/keep-guest-draft";
import { useRecorder } from "@/hooks/use-recorder";
import { keepContributorWordGuide, keepLengthPolicy } from "@/lib/keep-length";

export const emptyStory=(relationship=""):CreativeStory=>({relationship,answers:[],completed:false});
const primary="keep-message-actions__primary w-full";
const field="keep-creative-interview__field keep-premium-field";
const secondary="keep-invite-action keep-invite-action--copy w-full";
const actionIcon=(icon:ReactNode)=><span className="keep-message-actions__arrow" aria-hidden="true">{icon}</span>;

type InterviewPhase = "saving" | "preparing" | "microphone" | "transcribing";

const phaseLabels: Record<InterviewPhase, string> = {
  saving: "Saving your words…",
  preparing: "Preparing your next question…",
  microphone: "Getting your microphone ready…",
  transcribing: "Turning your voice into words…",
};

function InterviewTransition({ phase, answerSaved = false }: { phase: InterviewPhase; answerSaved?: boolean }) {
  return (
    <div className="keep-creative-interview__transition" role="status" aria-live="polite" aria-atomic="true">
      <span className="keep-creative-interview__loader" aria-hidden="true"><Sparkles size={18} strokeWidth={1.4}/></span>
      <p className="keep-creative-interview__transition-title">{phaseLabels[phase]}</p>
      {phase === "preparing" && answerSaved && <p className="keep-creative-interview__transition-note">Your answer is saved.</p>}
    </div>
  );
}

type Recovery = { base:string; draft:CreativeStory; answer:string; mode:"choice"|"guided"|"written" };
function recover(key:string|undefined,story:CreativeStory):Recovery|null {
  if(!key||typeof window==="undefined")return null;
  const saved=readGuestDraft<Recovery>(key);
  return saved&&(saved.base===draftFingerprint(story)||saved.base===JSON.stringify(story))?saved:null;
}
export function KeepCreativeInterview({name,context,story,onSave,onDone,recoveryKey,cloudAutosave=false,contributorCount=2,helpMode,helpTarget}:{helpMode?:"Together"|"Remote creator"|"Remote contributor";helpTarget?:HTMLElement|null|undefined;contributorCount?:number;cloudAutosave?:boolean;recoveryKey?:string|undefined;name:string;context:InterviewContext;story:CreativeStory;onSave:(story:CreativeStory)=>Promise<void|CreativeStory>;onDone:()=>void}) {
  const writingGuideId = useId();
  const wordGuide = keepContributorWordGuide(contributorCount);
  const [restored]=useState(()=>recover(recoveryKey,story));
  const [savedBase,setSavedBase]=useState(()=>draftFingerprint(story));
  const [mode,setMode]=useState<"choice"|"guided"|"written">(restored?.mode??story.interviewMode??(story.question||story.answers.length?"guided":story.written?"written":"choice"));
  const [draft,setDraft]=useState(restored?.draft??story);
  const [answer,setAnswer]=useState(restored?.answer??story.unfinishedAnswer??"");
  // Existing guided/written drafts and saved choice checkpoints have already entered the interview.
  const [relationshipConfirmed,setRelationshipConfirmed]=useState(()=>!!draft.relationship.trim()&&!!(draft.interviewMode||draft.question||draft.answers.length||draft.written||draft.unfinishedAnswer||mode!=="choice"));
  const [relationshipEdit,setRelationshipEdit]=useState(draft.relationship);
  const [editingRelationship,setEditingRelationship]=useState(!draft.relationship.trim());
  const [deviceSaved,setDeviceSaved]=useState(true);
  useLayoutEffect(()=>{
    if(!recoveryKey||!relationshipConfirmed)return;
    const next={...draft,unfinishedAnswer:answer||undefined,interviewMode:mode};
    if(draftFingerprint(next)===savedBase){clearGuestDraft(recoveryKey);setDeviceSaved(true);}
    else setDeviceSaved(saveGuestDraft(recoveryKey,{base:savedBase,draft,answer,mode}));
  },[recoveryKey,savedBase,draft,answer,mode,relationshipConfirmed]);
  const [phase,setPhase]=useState<InterviewPhase|null>(null);
  const busy=phase!==null;
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const recorder=useRecorder();
  const [cloudSaving,setCloudSaving]=useState(false);
  const pendingCloud=useRef<Promise<void>|null>(null);
  const [cloudNotice,setCloudNotice]=useState("");
  const [retryNonce,setRetryNonce]=useState(0);
  const failedCloud=useRef("");
  const saveRef=useRef(onSave);saveRef.current=onSave;
  useEffect(()=>{
    if(!relationshipConfirmed||!cloudAutosave||busy||cloudSaving||draft.completed||!draft.relationship.trim())return;
    const next={...draft,unfinishedAnswer:answer||undefined,interviewMode:mode,completed:false};
    const serialized=draftFingerprint(next);
    if(serialized===savedBase)return;
    const timer=window.setTimeout(()=>{
      setCloudSaving(true);
      pendingCloud.current=saveRef.current(next).then(result=>{
        failedCloud.current="";setSavedBase(draftFingerprint(result??next));
        setDraft(current=>current===draft?(result??next):current);
        setCloudNotice("");
      }).catch(()=>{failedCloud.current=serialized;setCloudNotice("Cloud backup paused. Keep will retry.");})
      .finally(()=>{pendingCloud.current=null;setCloudSaving(false);});
    },failedCloud.current===serialized?10000:800);
    return()=>window.clearTimeout(timer);
  },[relationshipConfirmed,cloudAutosave,busy,cloudSaving,draft,answer,mode,savedBase,retryNonce]);
  useEffect(()=>{const online=()=>{failedCloud.current="";setRetryNonce(n=>n+1);};window.addEventListener("online",online);return()=>window.removeEventListener("online",online);},[]);
  const save=async(next:CreativeStory)=>{
    next={...next,unfinishedAnswer:undefined,interviewMode:mode};
    await pendingCloud.current;const result=await saveRef.current(next);const saved=result??next;
    setSavedBase(draftFingerprint(saved));setDraft(saved);
  };
  const run=async(initialPhase:InterviewPhase,fn:()=>Promise<void>)=>{setPhase(initialPhase);setError("");setNotice("");try{await fn();}catch(e){setError(e instanceof Error?e.message:"Something went wrong. Please try again.");}finally{setPhase(null);}};
  const confirmRelationship=()=>void run("saving",async()=>{
    const relationship=relationshipEdit.trim();
    if(!relationship)return;
    // The existing persisted interviewMode is the checkpoint; no new backend schema is needed.
    const next={...draft,relationship,unfinishedAnswer:answer||undefined,interviewMode:mode};
    await pendingCloud.current;
    const result=await saveRef.current(next);
    const saved=result??next;
    setSavedBase(draftFingerprint(saved));setDraft(saved);setRelationshipConfirmed(true);
  });
  const question=async(answers:CreativeStory["answers"])=>fetchCreativeQuestion({...context,relationship:draft.relationship,contributors:[],contributorCount,answers},name);
  const advance=()=>void run("saving",async()=>{
    const answers=[...draft.answers,{question:draft.question!,transcript:answer.trim()}];
    if(answers.length>=5){await save({...draft,answers,question:undefined,completed:true});onDone();return;}
    // Persist each answer before requesting a follow-up. A failed AI call never loses it.
    const saved={...draft,answers,question:undefined,completed:false};
    await save(saved);setAnswer("");
    setPhase("preparing");
    await save({...saved,question:await question(answers)});
  });
  const start=()=>void run("preparing",async()=>{
    setMode("guided");
    const saved={...draft,completed:false};
    await save(saved);
    if(!saved.question)await save({...saved,question:await question(saved.answers)});
  });
  const helpRecording=["recording","paused","requesting","countdown"].includes(recorder.status);
  const replacementHistory=useRef<{slot:number; prompts:string[]}>({slot:-1,prompts:[]});
  const canChangeQuestion=!busy&&!helpRecording&&!!draft.question&&!answer.trim();
  const changeQuestion=()=>void run("saving",async()=>{
    if(!canChangeQuestion||!draft.question)return;
    const slot=draft.answers.length;
    const history=replacementHistory.current.slot===slot ? replacementHistory.current.prompts : [];
    const prompts=[...history,draft.question];
    const replacement=alternateHelpQuestion(draft.question,context.occasion,[...draft.answers.map(a=>a.question),...prompts]);
    if(replacement===draft.question)return;
    await save({...draft,question:replacement});
    replacementHistory.current={slot,prompts};
  });
  const switchToWriting=()=>void run("saving",async()=>{if(answer.trim()&&draft.question){await save({...draft,answers:[...draft.answers,{question:draft.question,transcript:answer.trim()}],question:undefined});setAnswer("");}setMode("written");});
  const help=<KeepCreativeHelp stage={draft.completed?"message":mode==="guided"?"interview":"writing"} mode={helpMode??(cloudAutosave?"Remote contributor":"Together")} menuTarget={helpTarget} disabled={busy||helpRecording} question={draft.question} occasion={context.occasion} stepKey={draft.answers.length}
    idle={!draft.completed&&mode==="guided"&&!!draft.question&&!answer.trim()} issue={error? "AI question":undefined}
    onAlternate={mode==="guided"&&!!draft.question&&!answer.trim()?changeQuestion:undefined}
    onSkip={mode==="guided"&&!!draft.question&&!answer.trim()?changeQuestion:undefined}
    onWrite={mode==="guided"?switchToWriting:undefined}/>;
  const header=helpTarget===undefined?<div className="flex justify-end">{help}</div>:help;
  if(draft.completed)return <>{header}<section className="keep-creative-interview"><h2 className="keep-editorial-title">{name}’s memories</h2>{recoveryKey&&<p role="status" className="text-xs text-muted-foreground">{deviceSaved?"Changes saved on this device until you submit.":"Device backup unavailable. Keep this page open."}</p>}{draft.answers.map((a,i)=><label key={i} className="block text-sm font-medium">{a.question}<textarea className={field} rows={4} disabled={busy} value={a.transcript} onChange={e=>setDraft({...draft,answers:draft.answers.map((x,j)=>j===i?{...x,transcript:e.target.value}:x)})}/></label>)}{draft.written!==undefined&&<textarea aria-label="Your own words" className={field} rows={6} disabled={busy} value={draft.written} onChange={e=>setDraft({...draft,written:e.target.value})}/>}{phase?<InterviewTransition phase={phase}/>:<button type="button" className={primary} disabled={busy||(!draft.answers.some(a=>a.transcript.trim())&&!draft.written?.trim())} onClick={()=>void run("saving",async()=>{await save(draft);onDone();})}><span>Save my memories</span>{actionIcon(<ArrowRight size={18}/>)}</button>}{error&&<p role="alert">{error}</p>}</section></>;
  return <>{header}<section className="keep-creative-interview">
    <header><h2 className="keep-editorial-title">{name}, let’s find your words.</h2></header>
    {recoveryKey&&!deviceSaved&&<p role="alert" className="text-xs text-[#9A4339]">Device backup unavailable. Keep this page open.</p>}
    {cloudAutosave&&cloudNotice&&<p role="alert" className="text-xs text-[#9A4339]">{cloudNotice}</p>}
    {!relationshipConfirmed&&<Dialog.Root open>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[210] bg-[#171311]/55 backdrop-blur-[6px]"/>
        <Dialog.Content onEscapeKeyDown={e=>e.preventDefault()} onPointerDownOutside={e=>e.preventDefault()} className="fixed left-1/2 top-1/2 z-[211] max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[460px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[28px] border border-[#D8CCBE] bg-[#FFFCF8] px-6 py-8 text-center text-[#30271F] shadow-[0_25px_80px_rgba(0,0,0,.19)]">
          <Dialog.Title className="font-display text-4xl leading-tight">Just to confirm, {name}.</Dialog.Title>
          <Dialog.Description className="mt-4 text-sm text-[#6E6257]">Your relationship to {context.recipientName}:</Dialog.Description>
          <div className="my-5">
            {editingRelationship?<input aria-label="Your relationship" autoFocus className={field} value={relationshipEdit} maxLength={100} placeholder="e.g. mother, husband, friend" disabled={busy} onChange={e=>setRelationshipEdit(e.target.value)}/>:<p className="rounded-xl border border-[#D8CCBE] bg-white/50 p-4 font-display text-2xl">{relationshipEdit}</p>}
          </div>
          {busy?<InterviewTransition phase="saving"/>:<>
            <button type="button" className={primary} disabled={!relationshipEdit.trim()} onClick={confirmRelationship}><span>{editingRelationship?"Save and continue":"I approve"}</span>{actionIcon(<ArrowRight size={18}/>)}</button>
            {!editingRelationship&&<button type="button" className="mt-4 text-sm font-medium underline underline-offset-4" onClick={()=>setEditingRelationship(true)}>Change relationship</button>}
          </>}
          {error&&<p role="alert" className="mt-3 text-sm text-[#9A4339]">{error}</p>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>}
    {relationshipConfirmed&&<>
    {mode==="choice"&&<div className="keep-creative-interview__actions">
      <button type="button" className={primary} disabled={!draft.relationship.trim()||busy} onClick={start}><span>Help me find the words</span>{actionIcon(<Sparkles size={18}/>)}</button>
      <button type="button" className={secondary} disabled={!draft.relationship.trim()||busy} onClick={()=>setMode("written")}>I know what I want to say <ArrowRight size={18}/></button>
    </div>}
    {mode==="guided"&&<div className="keep-creative-interview__question">
      <div className="keep-creative-interview__progress"><p>Question {Math.min(5,draft.answers.length+1)} of 5</p>
      <div className="keep-creative-interview__track" role="progressbar" aria-label="Interview progress" aria-valuemin={0} aria-valuemax={5} aria-valuenow={draft.answers.length}><div style={{width:`${draft.answers.length*20}%`}}/></div></div>
      {phase?<InterviewTransition phase={phase} answerSaved={draft.answers.length>0}/>:draft.question?<><h3 className="keep-creative-interview__prompt" aria-live="polite">{draft.question}</h3>
        <button type="button" disabled={!canChangeQuestion} className="keep-creative-interview__alternate" onClick={changeQuestion}>Change question</button>
        <textarea aria-label="Your answer" value={answer} onChange={e=>setAnswer(e.target.value)} className={field} rows={5} maxLength={6000} placeholder="Take your time. Share as much as you like." disabled={busy}/>
        <button type="button" disabled={busy||recorder.status==="requesting"} className={secondary} onClick={()=>void run(recorder.status==="recording"?"transcribing":"microphone",async()=>{if(recorder.status==="recording"){const take=await recorder.stop();if(take){const words=await transcribeAudio(take.blob,take.mimeType);if(!words)throw new Error("No words were detected. Please type your answer.");setAnswer(old=>[old,words].filter(Boolean).join(" "));}}else if(!await recorder.start())throw new Error("Microphone unavailable. You can type instead.");})}>{recorder.status==="recording"?<><Square size={18}/> Stop and transcribe</>:<><Mic size={18}/> Speak your answer</>}</button>
        <button type="button" className={primary} disabled={!answer.trim()||busy||recorder.status==="recording"} onClick={advance}><span>{draft.answers.length===4?"Submit my memories":"Continue"}</span>{actionIcon(<ArrowRight size={18}/>)}</button>
      </>:<button type="button" className={primary} onClick={start}><span>Continue interview</span>{actionIcon(<ArrowRight size={18}/>)}</button>}
      {!busy&&<button type="button" disabled={recorder.status==="recording"} className="keep-creative-interview__alternate" onClick={()=>void run("saving",async()=>{if(answer.trim()&&draft.question){await save({...draft,answers:[...draft.answers,{question:draft.question,transcript:answer.trim()}],question:undefined});setAnswer("");}setMode("written");})}>Write my own words instead</button>}
    </div>}
    {mode==="written"&&<div className="keep-creative-interview__question">
      <div id={writingGuideId} className="keep-creative-interview__writing-guide">
        <h3>A little guidance.</h3>
        <p>Aim for <strong>{wordGuide.min}–{wordGuide.max} words</strong> as your share of the group’s roughly {keepLengthPolicy(contributorCount).targetLength} spoken Keep. This is a guide, not a limit. Share a specific memory, what they mean to you, and something you’ve always wanted them to know. Your words don’t have to be perfect.</p>
      </div>
      <textarea aria-label="Your own words" aria-describedby={writingGuideId} value={draft.written??""} maxLength={12000} rows={8} className={field} onChange={e=>setDraft({...draft,written:e.target.value})} placeholder="A memory, a thank you, something you have always wanted to say…" disabled={busy}/>
      {phase?<InterviewTransition phase={phase}/>:<button type="button" className={primary} disabled={!draft.relationship.trim()||!draft.written?.trim()} onClick={()=>void run("saving",async()=>{await save({...draft,completed:true});onDone();})}><span>Submit my words</span>{actionIcon(<ArrowRight size={18}/>)}</button>}
      {!busy&&<button type="button" className={secondary} disabled={!draft.relationship.trim()||!draft.written?.trim()} onClick={()=>void run("saving",async()=>{await save({...draft,completed:false});setNotice("Your draft is saved. You can return and finish later.");})}>Save draft for later</button>}
      {!busy&&<button type="button" className="keep-creative-interview__alternate" disabled={!draft.relationship.trim()||draft.answers.length>=5} onClick={start}>Prefer guided questions? {draft.answers.length?"Continue interview":"Start interview"}</button>}
      {!busy&&draft.answers.length>0&&<p className="text-xs text-muted-foreground">Your earlier answers are kept and included with your written words.</p>}
    </div>}
    {notice&&<p role="status" className="rounded-lg bg-[#F1EBE2] p-3 text-sm">{notice}</p>}
    {error&&<p role="alert" className="rounded-lg bg-[#FFF1ED] p-3 text-sm text-[#9A4339]">{error}</p>}
    </>}
  </section></>;
}
