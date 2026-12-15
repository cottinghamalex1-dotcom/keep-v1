import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowLeft, Loader2 } from "lucide-react";
import { KeepPublishedExperience } from "@/components/keep-published-experience";
import { ownerPublicationRequest, type PublishedProject } from "@/lib/keep-publish";

export function KeepProductionFilmPreview({keepId,onClose,restoreFocus}: {keepId:string;onClose:()=>void;restoreFocus:()=>void}) {
  const [project,setProject]=useState<PublishedProject|null>(null);
  const [error,setError]=useState(false);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true;
    setError(false);
    setProject(null);
    const timeout=window.setTimeout(()=>{if(active){active=false;setError(true);}},20000);
    void ownerPublicationRequest(keepId,false).then(result=>{
      if(!active)return;
      if(!result?.project?.voiceUrl || !result.project.memories?.length) throw new Error("Missing saved film");
      setProject(result.project);
    }).catch(()=>{if(active)setError(true);}).finally(()=>window.clearTimeout(timeout));
    return ()=>{active=false;window.clearTimeout(timeout);};
  },[keepId,attempt]);
  return <Dialog.Root open onOpenChange={open=>{if(!open)onClose();}}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[85] bg-[#f7f4ef]" />
      <Dialog.Content className="fixed inset-0 z-[90] isolate overflow-y-auto overscroll-contain bg-[#f7f4ef] text-[#231f1b]"
        onCloseAutoFocus={event=>{event.preventDefault();restoreFocus();}}>
        <Dialog.Title className="sr-only">Production film preview</Dialog.Title>
        <Dialog.Description className="sr-only">Watch the saved film without sending it to production.</Dialog.Description>
        <div className="pointer-events-none fixed inset-x-0 top-0 z-[95] px-3 pt-[max(24px,env(safe-area-inset-top))]">
          <button type="button" onClick={onClose} aria-label="Exit preview and go back to production review" className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full border border-white/25 bg-[#211e1b] px-4 text-xs font-medium text-[#faf7f1] shadow-lg focus-visible:outline-2">
            <ArrowLeft className="size-4" aria-hidden="true"/> Back to production review
          </button>
        </div>
        {project?<KeepPublishedExperience project={project} experienceKey={keepId} recipientPreview onReturnFromProductionPreview={onClose}/>:
          <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-8 text-center">
            {error?<><p role="alert">We couldn’t open your saved film. Your production review is still here.</p><button type="button" className="min-h-11 underline" onClick={()=>setAttempt(value=>value+1)}>Try preview again</button></>:
              <p role="status" className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" aria-hidden="true"/> Opening your saved Keep…</p>}
          </div>}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
