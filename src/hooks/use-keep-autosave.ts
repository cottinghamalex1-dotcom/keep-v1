import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { activeKeepSession, KeepDraftConflictError, saveCloudDraft } from "@/lib/keep-cloud";
import { saveDraft, type KeepProject } from "@/lib/keep-project";

export type KeepSaveStatus = "saving" | "saved" | "device" | "failed" | "paused";
type Checkpoint = {project: KeepProject; time: number; local: boolean};

/** Immediate, exact device checkpoints; coalesced, ordered account writes.
 * Unload network requests are best-effort, so local recovery is authoritative until acknowledged. */
export function useKeepAutosave(project:KeepProject,stage:string,enabled:boolean,cloudAllowed:boolean,onConflict:()=>void) {
  const [status,setStatus]=useState<KeepSaveStatus>("saving");
  const latest=useRef<Checkpoint|null>(null),confirmed=useRef<Checkpoint|null>(null);
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const running=useRef(false),mounted=useRef(false),allowed=useRef(false),firstPending=useRef(0),failures=useRef(0);
  const conflict=useRef(onConflict);conflict.current=onConflict;
  const update=(next:KeepSaveStatus)=>{if(mounted.current)setStatus(next);};
  const clearTimer=()=>{clearTimeout(timer.current);timer.current=undefined;};
  const schedule=(delay:number)=>{clearTimer();timer.current=setTimeout(()=>void flush(),delay);};

  async function flush(){
    clearTimer();
    if(!allowed.current||running.current||!latest.current||latest.current===confirmed.current)return;
    const entry=latest.current;running.current=true;update("saving");
    try{
      const session=await activeKeepSession();
      if(!session||entry.project.draftOwnerId!==session.user.id)throw new Error("Sign in to sync");
      if(!allowed.current||entry!==latest.current)return;
      await saveCloudDraft(entry.project,session,entry.time);
      confirmed.current=entry;failures.current=0;
      if(entry===latest.current)update("saved");
    }catch(error){
      failures.current++;
      if(error instanceof KeepDraftConflictError){allowed.current=false;conflict.current();}
      if(entry===latest.current)update(entry.local?"device":"failed");
    }finally{
      running.current=false;
      if(allowed.current&&latest.current&&latest.current!==confirmed.current&&mounted.current)
        schedule(failures.current?Math.min(30000,2000*2**Math.min(failures.current-1,4)):0);
    }
  }
  const retry=()=>{
    const entry=latest.current;
    if(entry&&!entry.local)entry.local=saveDraft(entry.project,entry.time);
    failures.current=0;void flush();
  };
  useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;clearTimer();};},[]);
  useLayoutEffect(()=>{
    allowed.current=enabled&&project.active&&cloudAllowed&&!project.restoreIncomplete;
    if(!enabled||!project.active||project.restoreIncomplete){
      latest.current=null;clearTimer();if(project.restoreIncomplete)update("paused");return;
    }
    const snapshot=project.stage===stage?project:{...project,stage};
    const prior=latest.current;
    const time=Math.max(Date.now(),(prior?.time??0)+1);
    const entry={project:snapshot,time,local:saveDraft(snapshot,time)};
    latest.current=entry;update(entry.local?"saving":"failed");
    if(!allowed.current){update(entry.local?"device":"failed");return;}
    if(!firstPending.current||prior===confirmed.current)firstPending.current=Date.now();
    const stageChanged=!prior||prior.project.stage!==stage||prior.project.publicationId!==project.publicationId;
    schedule(stageChanged?0:Math.max(0,Math.min(650,4000-(Date.now()-firstPending.current))));
  },[project,stage,enabled,cloudAllowed]);
  useEffect(()=>{
    const checkpoint=()=>{if(latest.current&&!latest.current.local)latest.current.local=saveDraft(latest.current.project,latest.current.time);void flush();};
    const visibility=()=>{checkpoint();};
    const protect=(event:BeforeUnloadEvent)=>{if(latest.current&&latest.current!==confirmed.current){event.preventDefault();event.returnValue="";}};
    window.addEventListener("online",checkpoint);window.addEventListener("pagehide",checkpoint);
    window.addEventListener("pageshow",checkpoint);window.addEventListener("focus",checkpoint);
    window.addEventListener("beforeunload",protect);document.addEventListener("visibilitychange",visibility);
    return()=>{window.removeEventListener("online",checkpoint);window.removeEventListener("pagehide",checkpoint);window.removeEventListener("pageshow",checkpoint);window.removeEventListener("focus",checkpoint);window.removeEventListener("beforeunload",protect);document.removeEventListener("visibilitychange",visibility);};
  },[]);
  return {status,retry,flush};
}
