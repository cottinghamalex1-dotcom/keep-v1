import { createFileRoute } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock3, LockKeyhole } from 'lucide-react';
import { ProtectYourKeep, RecipientEditDecision } from '@/components/keep-recipient-edit';
import { ReturnToKeepVault, SaveToKeepVault } from '@/components/keep-vault';
import { isVaultCardGrant } from '@/lib/keep-vault';
import { KeepPublishedExperience } from '@/components/keep-published-experience';
import { KeepLoadingScreen } from '@/components/keep-loading-screen';
import { recordFirstExperience } from '@/lib/keep-gift-activity';
import { readKeepSession } from '@/lib/keep-cloud';
import { exchangeCardForViewingLink, ownerPublicationRequest, resolveRecipientKeep, resolvePrivateRecipient, renewPrivateCardAction, ViewingLinkExpired, type PublishedProject, type ContributorViewingDetails } from '@/lib/keep-publish';

export const Route = createFileRoute('/recipient')({
  validateSearch: (search: Record<string, unknown>) => ({
    keep:typeof search['keep']==='string'?search['keep']:undefined,
    view:typeof search['view']==='string'?search['view']:undefined,
    editConsent:search['editConsent']==='verify'?'verify' as const:search['editConsent']==='request'?'request' as const:undefined,
    owner:typeof search['owner']==='string'?search['owner']:undefined,
    vault:typeof search["vault"]==="string"&&/^[0-9a-f-]{36}$/i.test(search["vault"])?search["vault"]:undefined,
    vaultReturn:search["vaultReturn"]===true||search["vaultReturn"]==="true"||search["vaultReturn"]===1||search["vaultReturn"]==="1"?true:undefined,
    preview:search['preview']===true||search['preview']==='true'?true:undefined,
  }),
  head: () => ({meta:[{title:'A Keep for you — Keep'},{name:'description',content:'Something meaningful was kept for you.'},{name:'robots',content:'noindex, nofollow, noarchive'},{name:'referrer',content:'no-referrer'}]}),
  pendingComponent: () => <KeepLoadingScreen context="keep" />,
  component: RecipientRoute,
});

export function ViewingExpiredScreen({vaultReturn=false,privateView=false}:{vaultReturn?:boolean;privateView?:boolean}={}){
  return <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-7 text-center text-foreground">
    <span className="brand mb-10">Keep</span>
    <span className="mb-6 grid size-16 place-items-center rounded-full border border-border text-muted-foreground"><LockKeyhole size={26} strokeWidth={1.5}/></span>
    <h1 className="font-display text-4xl">Your viewing time has ended.</h1>
    <p className="mt-5 max-w-sm text-sm leading-6 text-muted-foreground">{privateView?"Your Keep is safe. Return to your private vault or tap your physical card again.":"Your Keep is safe. Tap your physical Keep card again to open a fresh 10-minute viewing window, or ask its creator to send a new link."}</p>
    {vaultReturn&&<div className="mt-8 w-full max-w-sm"><ReturnToKeepVault/></div>}
    <p className="mt-10 font-display text-lg italic text-muted-foreground">Some things are worth keeping.</p>
  </main>;
}

function RecipientRoute(){
  const {editConsent}=Route.useSearch();
  return editConsent?<RecipientEditDecision mode={editConsent}/>:<Recipient/>;
}

export function Recipient() {
  const {keep,view,owner,preview,vaultReturn,vault}=Route.useSearch();
  const [project,setProject]=useState<PublishedProject|null>(null);
  const [privateView,setPrivateView]=useState(false);
  const [privateCard,setPrivateCard]=useState(false);
  const [actionToken,setActionToken]=useState<string|undefined>();
  const renewCard=useCallback(()=>renewPrivateCardAction(view!),[view]);
  const activityToken=actionToken||view;
  const [contributor,setContributor]=useState<ContributorViewingDetails>();
  const [error,setError]=useState('');
  const [expired,setExpired]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const [seconds,setSeconds]=useState<number|null>(null);
  const deadline=useRef<{wall:number;monotonic:number}|null>(null);
  const experienceRequest = useRef<{token:string;inFlight:boolean;done:boolean;attempts:number;requireSession:boolean;timer?:number;cancelled?:boolean}>({token:"",inFlight:false,done:false,attempts:0,requireSession:false});
  const reportFirstExperience = () => {
    if(expired||!activityToken)return;
    if(experienceRequest.current.token!==activityToken)experienceRequest.current={token:activityToken,inFlight:false,done:false,attempts:0,requireSession:!!readKeepSession()};
    const event=experienceRequest.current;
    const send=()=>{
      if(event.inFlight||event.done||event.cancelled||event.attempts>=3)return;
      event.inFlight=true;event.attempts++;
      void recordFirstExperience(activityToken,event.requireSession).then(recorded=>{event.done=recorded;if(!recorded)event.cancelled=true;}).catch(()=>{}).finally(()=>{
        event.inFlight=false;
        if(!event.done&&!event.cancelled&&event.attempts<3)event.timer=window.setTimeout(send,event.attempts*2000);
      });
    };
    send();
  };
  useEffect(()=>()=>{const event=experienceRequest.current;if(event.token===activityToken){event.cancelled=true;if(event.timer)window.clearTimeout(event.timer);}},[activityToken]);
  useEffect(()=>{
    const controller=new AbortController();
    let active=true;
    setProject(null);setContributor(undefined);setError('');setExpired(false);setSeconds(null);setPrivateView(false);setPrivateCard(false);setActionToken(undefined);deadline.current=null;
    const expire=()=>{setProject(null);setExpired(true);deadline.current=null;const event=experienceRequest.current;event.cancelled=true;if(event.timer)window.clearTimeout(event.timer);};
    const tick=()=>{
      const end=deadline.current;
      if(!end)return;
      const left=Math.min(end.wall-Date.now(),end.monotonic-performance.now());
      if(left<=0){expire();return;}
      setSeconds(Math.ceil(left/1000));
    };
    const timer=window.setInterval(tick,250);
    window.addEventListener('focus',tick);
    window.addEventListener('pageshow',tick);
    document.addEventListener('visibilitychange',tick);
    const startWall=Date.now(),startMono=performance.now();
    const vaultAccount=vault?readKeepSession()?.user.id:undefined;
    const checkVaultAccount=()=>{if(vault&&readKeepSession()?.user.id!==vaultAccount){controller.abort();expire();}};
    window.addEventListener("storage",checkVaultAccount);
    window.addEventListener("focus",checkVaultAccount);
    const load=async()=>{
      if(view||vault){
        const privateResult=vault&&!view?await resolvePrivateRecipient({vaultId:vault},controller.signal):view?.startsWith("v3.")?await resolvePrivateRecipient({cardToken:view},controller.signal):null;
        const result=privateResult??(view?await resolveRecipientKeep(view,controller.signal):null);
        if(!result)throw new Error("Sign in to your private vault.");
        if(controller.signal.aborted)return;
        if(privateResult){setPrivateView(true);setPrivateCard(!!view);setActionToken(privateResult.actionToken);}
        const remaining=result.expiresAt-result.serverNow;
        deadline.current={wall:startWall+remaining,monotonic:startMono+remaining};
        if(Math.min(deadline.current.wall-Date.now(),deadline.current.monotonic-performance.now())<=0){expire();return;}
        tick();setContributor('contributor' in result?result.contributor:undefined);setProject(result.project);
      }else if(owner||preview){
        // An account preview is independently authorized; its URL is never an NFC credential.
        const result=await ownerPublicationRequest(owner || keep || '', true, !!preview&&!owner);
        if(!controller.signal.aborted){if(!result?.project)throw new Error("Your Keep could not load.");setProject(result.project);}
      }else if(keep){
        // Keep the card URL out of the address bar and browser history. A refresh
        // of the replaced address can only reload the existing grant.
        const timeout=window.setTimeout(()=>controller.abort(),12000);
        try{
          const destination=await exchangeCardForViewingLink(keep,controller.signal);
          if(!controller.signal.aborted)window.location.replace(destination);
        }finally{window.clearTimeout(timeout);}
      }else setError('Open your Keep by tapping its card, or ask the creator for a temporary viewing link.');
    };
    void load().catch(e=>{if(!active)return;if(controller.signal.aborted){if(keep&&!view)setError('Your Keep took too long to open. Tap the card again.');return;}if(e instanceof ViewingLinkExpired)expire();else setError(e instanceof Error?e.message:'Your Keep could not load.');});
    return ()=>{active=false;controller.abort();window.clearInterval(timer);window.removeEventListener('focus',tick);window.removeEventListener('pageshow',tick);document.removeEventListener('visibilitychange',tick);window.removeEventListener('storage',checkVaultAccount);window.removeEventListener('focus',checkVaultAccount);};
  },[keep,view,owner,preview,vault,attempt]);
  if(expired)return <ViewingExpiredScreen vaultReturn={!!vaultReturn||!!vault} privateView={privateView}/>;
  if(!project && !error) return <KeepLoadingScreen context="keep" />;
  if(!project) return <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-7 text-center text-foreground"><span className="brand mb-10">Keep</span><h1 className="font-display text-3xl">Your Keep couldn’t open</h1><p role="alert" className="mt-5 max-w-sm text-sm leading-6 text-muted-foreground">{error}</p>{vault&&<div className="mt-6 w-full max-w-sm"><ReturnToKeepVault/></div>}{(keep||view||owner||vault)&&<button className="mt-6 rounded-xl border border-border px-6 py-3" onClick={()=>setAttempt(x=>x+1)}>Try again</button>}</main>;
  return <>
    {seconds!==null&&seconds<=60&&!privateView&&<div role="status" className="fixed inset-x-0 top-[max(8px,env(safe-area-inset-top))] z-[100] mx-auto flex w-fit items-center gap-2 rounded-full border border-white/20 bg-[#171513]/90 px-3 py-1.5 text-xs text-[#F7F5F2] shadow-sm"><Clock3 size={13}/>{seconds}s of viewing time remaining</div>}
    <KeepPublishedExperience {...(contributor?{contributor}:{})} project={project} {...(view?.startsWith("v3.")&&!owner&&!preview&&!contributor?{recipientProtection:<ProtectYourKeep token={activityToken||view} {...(privateCard?{renew:renewCard}:{})}/>}:{})} {...(!owner&&!preview&&!contributor ? privateCard&&isVaultCardGrant(view) ? {recipientVault:<SaveToKeepVault token={view} {...(privateCard?{renew:renewCard}:{})}/>} : (vault||vaultReturn&&view?.startsWith("v1.")) ? {recipientVault:<ReturnToKeepVault/>} : {} : {})} key={view||owner||vault} experienceKey={owner||vault||view?.split(".")[1]||"owner-preview"} recipientPreview={!!owner||!!preview} onRefreshMedia={()=>setAttempt(x=>x+1)} {...(activityToken&&!owner&&!preview&&!contributor ? {onFirstExperience:reportFirstExperience} : {})}/>
  </>;
}
