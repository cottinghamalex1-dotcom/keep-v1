import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { KeepPublishedExperience } from '@/components/keep-published-experience';
import { KeepLoadingScreen } from '@/components/keep-loading-screen';
import { recordFirstExperience } from '@/lib/keep-gift-activity';
import { readKeepSession } from '@/lib/keep-cloud';
import { resolveRecipientKeep, type PublishedProject } from '@/lib/keep-publish';

export const Route = createFileRoute('/recipient')({
  validateSearch: (search: Record<string, unknown>) => ({keep: typeof search['keep']==='string'?search['keep']:'', ...(search['preview']===true || search['preview']==='true' ? {preview:true} : {})}),
  head: () => ({meta:[{title:'A Keep for you — Keep'},{name:'description',content:'Something meaningful was kept for you.'},{name:'robots',content:'noindex, nofollow'},{name:'referrer',content:'no-referrer'}]}),
  pendingComponent: () => <KeepLoadingScreen context="keep" />,
  component: Recipient,
});
function Recipient() {
  const {keep,preview}=Route.useSearch();
  const [project,setProject]=useState<PublishedProject|null>(null);
  const [error,setError]=useState('');
  const [attempt,setAttempt]=useState(0);
  const experienceRequest = useRef<{token:string;inFlight:boolean;done:boolean;attempts:number;requireSession:boolean;timer?:number;cancelled?:boolean}>({token:"",inFlight:false,done:false,attempts:0,requireSession:false});
  const reportFirstExperience = () => {
    if(experienceRequest.current.token!==keep)experienceRequest.current={token:keep,inFlight:false,done:false,attempts:0,requireSession:!!readKeepSession()};
    const event=experienceRequest.current;
    const send=()=>{
      if(event.inFlight||event.done||event.cancelled||event.attempts>=3)return;
      event.inFlight=true;event.attempts++;
      void recordFirstExperience(keep,event.requireSession).then(recorded=>{event.done=recorded;if(!recorded)event.cancelled=true;}).catch(()=>{ /* Never interrupt the gift. */ }).finally(()=>{
        event.inFlight=false;
        if(!event.done&&!event.cancelled&&event.attempts<3)event.timer=window.setTimeout(send,event.attempts*2000);
      });
    };
    send();
  };
  useEffect(()=>()=>{const event=experienceRequest.current;if(event.token===keep){event.cancelled=true;if(event.timer)window.clearTimeout(event.timer);}},[keep]);
  useEffect(()=>{
    const controller=new AbortController();setProject(null);setError('');
    if(!keep){setError('Open the viewing link from your Keep card or ask its creator for the link.');return;}
    void resolveRecipientKeep(keep, controller.signal).then(data=>{if(!controller.signal.aborted)setProject(data);}).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Your Keep could not load.');});
    return ()=>controller.abort();
  },[keep,attempt]);
  if(!project && !error) return <KeepLoadingScreen context="keep" />;
  if(!project) return <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-7 text-center text-foreground"><span className="brand mb-10">Keep</span><h1 className="font-display text-3xl">{error?'Your Keep couldn’t open':'Opening your Keep…'}</h1>{error && <><p role="alert" className="mt-5 max-w-sm text-sm leading-6 text-muted-foreground">{error}</p>{keep&&<button className="mt-6 rounded-xl border border-border px-6 py-3" onClick={()=>setAttempt(x=>x+1)}>Try again</button>}</>}</main>;
  return <KeepPublishedExperience project={project} key={`${keep}:${!!preview}`} experienceKey={keep} recipientPreview={!!preview} onRefreshMedia={()=>setAttempt(x=>x+1)} {...(!preview ? {onFirstExperience:reportFirstExperience} : {})}/>;
}
