import { clearGuestDraft,readGuestDraft,saveGuestDraft } from "@/lib/keep-guest-draft";
import { deleteBlobs,getBlob,putBlob } from "@/lib/keep-media-store";
import { newId } from "@/lib/keep-project";
import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent } from "react";
import { KeepCreativeHelp } from "@/components/keep-creative-help";
import { CheckCircle2, ImagePlus, Images, Loader2, Video } from "lucide-react";
import { uploadRemoteMedia } from "@/lib/keep-remote";
import { prepareRemoteMoment, REMOTE_MEDIA_LIMIT } from "@/lib/keep-remote-media-prep";
import { KEEP_VIDEO_LIMIT, KEEP_VIDEO_LIMIT_MESSAGE, isKeepVideoFile } from "@/lib/keep-video-upload";
import { KEEP_PHOTO_PACE } from "@/lib/keep-length";
import { remoteMomentGuide } from "@/lib/keep-remote-moment-guide";
import { KeepFramingReview } from "@/components/keep-framing-review";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { framingZoomPercent, momentFocus } from "@/lib/keep-framing";
import type { MediaItem } from "@/lib/keep-project";

type PendingMoment={file:File;moment:MediaItem};
type MomentDraft={index:number;items:{moment:MediaItem;fileName:string;fileType:string}[]};

type Props={token:string;mediaCount:number;onUploaded:(count:number)=>void;
  contributorCount?:number;totalWordCount?:number;onBusyChange?:(busy:boolean)=>void;helpTarget?:HTMLElement|null;helpDisabled?:boolean;onHelpRefresh?:()=>void};
export function KeepRemoteMediaContributor({token,mediaCount,onUploaded,contributorCount=1,totalWordCount=0,onBusyChange,helpTarget,helpDisabled,onHelpRefresh}:Props) {
  const guide=remoteMomentGuide(totalWordCount,contributorCount);
  const input=useRef<HTMLInputElement>(null);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");
  const [error,setError]=useState("");
  const [recent,setRecent]=useState<string[]>([]);
  const [added,setAdded]=useState(0);
  const [review,setReview]=useState<PendingMoment[]>([]);
  const [reviewIndex,setReviewIndex]=useState(0);
  const draftKey="keep:guest-moments:"+token;
  const backedUp=useRef(new Set<string>());
  const backupPromise=useRef<Promise<void>>(Promise.resolve());
  const currentReview=useRef(review),currentIndex=useRef(reviewIndex);
  const [deviceBackup,setDeviceBackup]=useState<"pending"|"saved"|"failed">("pending");
  const previewUrls=useRef<string[]>([]);
  const releasePreviews=()=>{
    previewUrls.current.forEach(url=>URL.revokeObjectURL(url));
    previewUrls.current=[];
  };
  const persistReview=(items:PendingMoment[],index:number)=>{
    if(!token)return false;
    if(!items.length)return false;
    // Record the full selection immediately so an interruption can never silently
    // hide files whose device backup was still in progress.
    const saved=saveGuestDraft(draftKey,{index,items:items.map(({file,moment})=>({fileName:file.name,fileType:file.type,moment:{...moment,url:""}}))} satisfies MomentDraft);
    return saved&&items.every(item=>backedUp.current.has(item.moment.id));
  };
  useLayoutEffect(()=>{
    currentReview.current=review;currentIndex.current=reviewIndex;
    if(review.length&&persistReview(review,reviewIndex))setDeviceBackup("saved");
  },[review,reviewIndex]);
  useEffect(()=>{
    let cancelled=false;
    const stored=token?readGuestDraft<MomentDraft>(draftKey):null;
    if(stored?.items.length)void(async()=>{
      const restored:PendingMoment[]=[];
      for(const item of stored.items){
        const blob=await getBlob(item.moment.id);if(cancelled)return;if(!blob?.size)continue;
        const file=new File([blob],item.fileName,{type:item.fileType});
        const url=URL.createObjectURL(file);previewUrls.current.push(url);
        backedUp.current.add(item.moment.id);restored.push({file,moment:{...item.moment,url}});
      }
      if(!cancelled&&!restored.length&&stored.items.length&&!currentReview.current.length){
        setError("The earlier selection was interrupted before device backup finished. Please choose those photos or videos again.");
        clearGuestDraft(draftKey);
      }
      if(!cancelled&&restored.length&&!currentReview.current.length){
        setReview(restored);setReviewIndex(Math.min(stored.index,restored.length-1));
        setDeviceBackup(restored.length===stored.items.length?"saved":"failed");
        if(restored.length!==stored.items.length)setError("Some selected files could not be restored. Your available moments are ready to review.");
        onBusyChange?.(true);
      }
    })();
    return()=>{cancelled=true;releasePreviews();};
  },[token]);
  const choose=(event:ChangeEvent<HTMLInputElement>)=>{
    const files=Array.from(event.target.files??[]);
    event.target.value="";
    if(!files.length||busy||review.length)return;
    const available=Math.max(0,REMOTE_MEDIA_LIMIT-mediaCount);
    if(files.length>available) {setError(`You can share up to ${REMOTE_MEDIA_LIMIT} moments. Please choose ${available} or fewer.`);return;}
    if(files.filter(isKeepVideoFile).length>KEEP_VIDEO_LIMIT){setError(KEEP_VIDEO_LIMIT_MESSAGE);return;}
    releasePreviews();
    const selected=files.map((file):PendingMoment=>{
      const kind=file.type.startsWith("video/")||/\.(mov|mp4|webm)$/i.test(file.name)?"video":"image";
      const url=URL.createObjectURL(file);
      previewUrls.current.push(url);
      return {file,moment:{id:newId("contribution"),kind,source:"upload",url,name:file.name,mimeType:file.type}};
    });
    setError("");setReviewIndex(0);setReview(selected);onBusyChange?.(true);setDeviceBackup("pending");
    currentReview.current=selected;currentIndex.current=0;
    persistReview(selected,0);
    backupPromise.current=(async()=>{
      // Queue the original writes together before any optimization or review.
      await Promise.all(selected.map(async item=>{
        if(await putBlob(item.moment.id,item.file))backedUp.current.add(item.moment.id);
        if(currentReview.current.some(p=>p.moment.id===item.moment.id))persistReview(currentReview.current,currentIndex.current);
        else if(backedUp.current.has(item.moment.id)){await deleteBlobs([item.moment.id]);backedUp.current.delete(item.moment.id);}
      }));
      if(currentReview.current.length)setDeviceBackup(persistReview(currentReview.current,currentIndex.current)?"saved":"failed");
    })();
  };
  const cancelReview=()=>{
    const ids=review.map(p=>p.moment.id);
    currentReview.current=[];clearGuestDraft(draftKey);void deleteBlobs(ids);
    ids.forEach(id=>backedUp.current.delete(id));
    releasePreviews();setReview([]);onBusyChange?.(false);
  };
  const removeReviewMoment=(id:string,nextIndex:number)=>{
    const item=currentReview.current.find(entry=>entry.moment.id===id);
    if(!item)return;
    const next=currentReview.current.filter(entry=>entry.moment.id!==id);
    currentReview.current=next;currentIndex.current=nextIndex;
    setReview(next);setReviewIndex(nextIndex);
    // Write the revised manifest immediately, before a background backup finishes.
    if(next.length){
      if(persistReview(next,nextIndex))setDeviceBackup("saved");
    }else{
      clearGuestDraft(draftKey);
      onBusyChange?.(false);
    }
    backedUp.current.delete(id);
    previewUrls.current=previewUrls.current.filter(url=>url!==item.moment.url);
    URL.revokeObjectURL(item.moment.url);
    // Wait for an in-flight original write, so a removed file cannot be recovered.
    void backupPromise.current.then(()=>deleteBlobs([id])).catch(()=>undefined);
  };
  const upload=async(batch:PendingMoment[])=>{
    if(!batch.length||busy)return;
    setBusy(true);setError("");
    await backupPromise.current;persistReview(batch,0);
    setReview([]);releasePreviews();
    let count=mediaCount;
    const success:string[]=[];
    let failure="";
    let remaining=batch;
    try{
      for(let i=0;i<batch.length;i++){
        const {file,moment}=batch[i]!;
        try {
          setStatus(`Preparing ${i+1} of ${batch.length}: ${file.name}`);
          const prepared=await prepareRemoteMoment(file,message=>setStatus(`${i+1} of ${batch.length} · ${message}`));
          setStatus(`Sending ${i+1} of ${batch.length} securely… Unfinished moments can be recovered when you return.`);
          const result=await uploadRemoteMedia(token,prepared.file,prepared.kind,prepared.durationSec,"moment",undefined,{...momentFocus(moment),zoom:framingZoomPercent(moment.zoom)/100,...(moment.videoEndSec !== undefined ? {videoStartSec:moment.videoStartSec??0,videoEndSec:moment.videoEndSec} : {})});
          count=result.count;success.push(file.name);
          onUploaded(count);
          remaining=batch.slice(i+1);
          if(remaining.length)persistReview(remaining,0);else clearGuestDraft(draftKey);
          backedUp.current.delete(moment.id);void deleteBlobs([moment.id]);
        }catch(issue){
          failure=`${file.name}: ${issue instanceof Error?issue.message:"Couldn't upload this moment."}`;
          break;
        }
      }
    }finally{
      setBusy(false);onBusyChange?.(false);setStatus("");
      if(success.length){setRecent(old=>[...success,...old].slice(0,8));setAdded(v=>v+success.length);}
      if(failure){
        setError(failure+" Previously uploaded moments are safely saved. Review and retry the remaining files.");
        const retry=remaining.map(item=>{const url=URL.createObjectURL(item.file);previewUrls.current.push(url);return {...item,moment:{...item.moment,url}};});
        setReview(retry);setReviewIndex(0);onBusyChange?.(true);
      }
    }
  };
  const disabled=busy||review.length>0||mediaCount>=REMOTE_MEDIA_LIMIT;
  const help=<KeepCreativeHelp stage="photos" mode="Remote contributor" menuTarget={helpTarget} disabled={helpDisabled||busy||review.length>0} issue={error?"Upload":undefined} onPhotos={!disabled?()=>input.current?.click():undefined} onRetry={onHelpRefresh}/>;
  return <section aria-label="Share photos and videos" className="rounded-[22px] border border-[#DCD0C0] bg-[#FFFCF8] p-5 shadow-[0_12px_32px_rgba(56,39,23,.05)]">
    {helpTarget===undefined?<div className="mb-3 flex justify-end">{help}</div>:help}
    <div className="flex items-center gap-3">
      <span className="flex size-11 items-center justify-center rounded-full border border-[#DDCDBA] bg-[#F5EADC]"><Images className="size-5 text-[#80664D]"/></span>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-[.17em] text-[#8B755D]">SHARE THE MOMENTS THAT MATTER</p>
        <h2 className="mt-1 font-display text-[27px] leading-none text-[#2F281F]">Add photos & videos.</h2>
      </div>
    </div>
    <div className="mt-4 rounded-xl border border-[#E1D2C0] bg-[#F5ECE0] px-4 py-4">
      <p className="text-[10px] font-semibold uppercase tracking-[.12em] text-[#87694D]">YOUR SUGGESTED CONTRIBUTION</p>
      <p className="mt-1 font-display text-[30px] leading-tight text-[#382B21]">{guide.min}–{guide.max} <span className="text-[20px]">photos & videos</span></p>
      <p className="mt-2 text-[11px] leading-5 text-[#715E4C]">That's your share of about {guide.totalMin}–{guide.totalMax} moments for the whole Keep, divided across {guide.people} {guide.people===1?"contributor":"contributors"}. We suggest a photo about every {KEEP_PHOTO_PACE} of narration so each memory has time to sink in. Mostly photos work beautifully, with a few optional videos.</p>
      <p className="mt-2 text-[11px] leading-5 text-[#715E4C]">This is a helpful goal, not a requirement. Even a few favorite memories are worth sharing.</p>
    </div>
    <p className="mt-3 rounded-lg bg-[#F3EBE0] px-3 py-2 text-[11px] leading-5 text-[#715E4C]">
      Mostly photos work best. Videos are optional, with up to five per Keep in total. You can choose longer videos now and trim them to your favorite <strong>3–5 seconds</strong> later.
    </p>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,video/mp4,video/quicktime,video/webm,.heic,.heif,.mov,.mp4"
      multiple aria-label="Choose photos and videos" onChange={choose} className="sr-only"/>
    <button type="button" disabled={disabled} aria-busy={busy} onClick={()=>input.current?.click()}
      className="mt-4 keep-contribution-action keep-contribution-action--upload">
      <span className="keep-contribution-action__icon" aria-hidden="true">
        {busy?<Loader2 className="size-[18px] animate-spin"/>:<ImagePlus className="size-[18px]"/>}
      </span>
      <span>{busy?"Preparing your moments…":mediaCount>=REMOTE_MEDIA_LIMIT?"Maximum moments shared":"Choose photos or videos"}</span>
    </button>
    {busy&&<p role="status" className="mt-3 text-center text-[11px] leading-5 text-[#7D6A58]">{status}</p>}

    {error&&<p role="alert" className="mt-3 rounded-lg border border-[#E4C2B8] bg-[#FFF0EB] p-3 text-[11px] leading-5 text-[#8F453B]">{error}</p>}
    <p className="mt-3 text-center text-[11px] text-[#817260]">{mediaCount} shared securely · Up to {REMOTE_MEDIA_LIMIT} per person</p>
    {!!recent.length&&<div className="mt-4 border-t border-[#E4DACD] pt-3">
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-[#517349]"><CheckCircle2 className="size-4"/> {added} moment{added===1?"":"s"} sent successfully</p>
      <ul className="space-y-1">{recent.map((name,i)=><li key={name+i} className="flex items-center gap-2 truncate text-[11px] text-[#77695C]"><CheckCircle2 className="size-3.5 shrink-0 text-[#64835A]"/><span className="truncate">{name}</span></li>)}</ul>
    </div>}
    <Dialog open={review.length>0} onOpenChange={open=>{if(!open&&!busy)cancelReview();}}>
      <DialogContent className="max-h-[100dvh] max-w-[480px] overflow-y-auto rounded-[24px] bg-[#F7F5F2] p-0 pt-5 sm:rounded-[24px]"
        aria-describedby={undefined} onInteractOutside={event=>event.preventDefault()}>
        <DialogTitle className="sr-only">Review your shared moments</DialogTitle>
        <p role="status" className="px-5 text-center text-xs text-muted-foreground">{deviceBackup==="saved"?"Selected moments and framing saved on this device.":deviceBackup==="pending"?"Backing up your selected moments…":"Device backup unavailable. Keep this page open."}</p>
        <KeepFramingReview moments={review.map(item=>item.moment)} index={reviewIndex} onIndex={setReviewIndex}
          onFocus={(id,focus)=>setReview(old=>old.map(item=>item.moment.id===id?{...item,moment:{...item.moment,...focus}}:item))}
          onTrim={(id,trim)=>setReview(old=>old.map(item=>item.moment.id===id?{...item,moment:{...item.moment,...trim}}:item))}
          onRemove={removeReviewMoment}
          onComplete={()=>void upload(review)} completeLabel="Finish & send"/>
      </DialogContent>
    </Dialog>
    <p className="mt-3 flex items-center gap-2 text-[10px] leading-4 text-[#948475]"><Video className="size-4 shrink-0"/> Only the Keep creator can collect your privately shared moments. If interrupted, reopen this invitation to recover any unfinished moments.</p>
  </section>;
}
