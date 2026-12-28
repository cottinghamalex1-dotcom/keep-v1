import { useKeepProductionOrders } from "@/lib/keep-production-orders";
import { useKeepDesktopWorkspace } from "@/lib/keep-desktop-workspace";
import { loadKeepLibraryThumbnails } from "@/lib/keep-cover-photo";
import { useKeepGiftActivities } from "@/components/keep-gift-activity";
import { activeKeepSession, readKeepSession, type KeepSession } from "@/lib/keep-cloud";
import { createFileRoute, Link, useLocation, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { KeepAppMenu } from "@/components/keep-app-menu";
import { KeepLoadingScreen } from "@/components/keep-loading-screen";
import { KeepCollectionSwitch, type CollectionKind } from "@/components/keep-collection-switch";
import { KeepRecipientVault } from "@/components/keep-vault";
import { pendingVaultCard } from "@/lib/keep-vault";
import { KeepCreateCTA } from "@/components/keep-create-cta";
import { KeepMyKeepsCollection } from "@/components/keep-my-keeps-collection";
import type { KeepLibraryItem } from "@/components/keep-library-card";
import { copyTemporaryViewingLink } from "@/lib/keep-publish";
import { deleteOwnedKeep, keepDeleteConfirmation } from "@/lib/keep-delete";
import { clearDraft, loadDraft, projectBlobIds } from "@/lib/keep-project";
import { deleteBlobs } from "@/lib/keep-media-store";

export const Route = createFileRoute("/my-keeps")({ component: MyKeeps });
const endpoint = "https://fypbcagmxsxghsuurpeg.supabase.co";
const publicKey = "sb_publishable_m4KagIC51V7g9yQLiUvQbA_VR47md-O";
type Session = KeepSession;
type KeepRecord = KeepLibraryItem & { owner_id: string };
type CardRef = {keep_id:string|null};

function MyKeeps() {
  const desktop = useKeepDesktopWorkspace();
  const [session,setSession] = useState<Session|null>(null);
  const location=useLocation();
  const navigate=useNavigate();
  const hash=location.hash.replace(/^#/,"");
  const [collection,setCollection] = useState<CollectionKind>(()=>hash==="received"?"received":"given");
  const selectCollection=(kind:CollectionKind)=>{setCollection(kind);void navigate({to:"/my-keeps",hash:kind,replace:true,resetScroll:false});};
  const [keeps,setKeeps] = useState<KeepRecord[]>([]);
  const productionOrders=useKeepProductionOrders(session?.user.id);
  const gift = useKeepGiftActivities(session ? keeps.filter(k=>k.status==="ready"&&k.published_at).map(k=>k.id) : []);
  const [linkedIds,setLinkedIds] = useState<string[]>([]);
  const [thumbs,setThumbs] = useState<Record<string,string>>({});
  const [expanded,setExpanded] = useState<string|null>(null);
  const [copied,setCopied] = useState<string|null>(null);
  const [deleting,setDeleting] = useState<string|null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  useEffect(()=>{
    if(hash==="received"||(!hash&&pendingVaultCard()))setCollection("received");else if(hash==="given")setCollection("given");
  },[hash]);
  useEffect(()=>{
    if(!session)return;
    const check=()=>{
      if(readKeepSession()?.user.id!==session.user.id){
        setSession(null);setKeeps([]);setThumbs({});setLinkedIds([]);setLoading(true);
        window.location.replace("/app?next="+(collection==="received"?"vault":"my-keeps"));
      }
    };
    const storage=(event:StorageEvent)=>{if(event.key==="keep-app-session"||event.key===null)check();};
    window.addEventListener("storage",storage);window.addEventListener("focus",check);
    return()=>{window.removeEventListener("storage",storage);window.removeEventListener("focus",check);};
  },[session?.user.id,collection]);
  useEffect(() => {
    let cancelled = false;
    async function request(path:string, token:string, options:RequestInit={}) {
      const res=await fetch(endpoint+path,{...options,headers:{"apikey":publicKey,"Authorization":"Bearer "+token,"Content-Type":"application/json",...options.headers}});
      const data=await res.json().catch(()=>null);
      if(!res.ok)throw new Error(data?.message||data?.error||"Could not load your Keeps");
      return data;
    }
    async function load() {
      try {
        const current = await activeKeepSession();
        if(cancelled)return;
        if(!current) {
          // Reuse the canonical sign-in screen instead of an intermediate prompt.
          window.location.replace("/app?next="+(hash==="received"||pendingVaultCard()?"vault":"my-keeps"));
          return;
        }
        setSession(current);
        const [records,cards]=await Promise.all([
          request("/rest/v1/keeps?select=id,owner_id,recipient_name,occasion,status,published_at,created_at,published_project,cover_photo_id,collaborative:draft_project->collaborativeCreative,recording_location:draft_project->>voiceRecordingLocation,voice_mode:draft_project->>voiceMode,draft_contributors:draft_project->contributors&owner_id=eq."+encodeURIComponent(current.user.id)+"&order=created_at.desc",current.access_token),
          request("/rest/v1/keep_cards?select=keep_id&creator_id=eq."+encodeURIComponent(current.user.id),current.access_token)
        ]);
        if(cancelled||readKeepSession()?.user.id!==current.user.id)return;
        setKeeps(records);
        if(!hash&&(!records.length||pendingVaultCard()))setCollection("received");
        setLinkedIds((cards as CardRef[]).map(c=>c.keep_id).filter((id):id is string=>!!id));
        setLoading(false);
        void loadKeepLibraryThumbnails(records as KeepRecord[], (id, url) => {
          setThumbs(prev => id in prev ? prev : {...prev, [id]:url});
        }, () => cancelled);
      } catch(e) {if(!cancelled){setError(e instanceof Error?e.message:"Could not load your Keeps");setLoading(false);}}
    }
    void load();return()=>{cancelled=true;};
  },[]);
  const remove = async (keep:KeepRecord) => {
    if(!session||deleting)return;
    const published = keep.status === "ready" && !!keep.published_at;
    if(!window.confirm(keepDeleteConfirmation(keep.recipient_name,published,linkedIds.includes(keep.id))))return;
    setDeleting(keep.id);
    try {
      const result=await deleteOwnedKeep(keep.id,session.access_token);
      const local=loadDraft(keep.id);
      if(local?.publicationId===keep.id) {
        clearDraft(keep.id);
        void deleteBlobs(projectBlobIds(local));
      }
      setKeeps(items=>items.filter(item=>item.id!==keep.id));
      setLinkedIds(ids=>ids.filter(id=>id!==keep.id));
      setThumbs(items=>{const next={...items};delete next[keep.id];return next;});
      setExpanded(null);
      if(result.mediaCleanupPending) toast.warning("Keep deleted and viewing link disabled, but some media cleanup needs attention.");
      else toast.success(published?"Keep permanently deleted. Viewing link disabled.":"Keep deleted.");
    }catch(e){toast.error(e instanceof Error?e.message:"Could not delete this Keep");}
    finally{setDeleting(null);}
  };
  if (loading) return <KeepLoadingScreen />;
  return <main className="min-h-dvh bg-background text-foreground">
    <div className={`mx-auto min-h-dvh max-w-[540px] px-6 pb-20 pt-9 ${session && desktop ? "keep-desktop-workspace" : ""}`}>
      <header className="flex items-center justify-between border-b border-border/70 pb-6">
        <Link to="/app" className="keep-wordmark" aria-label="Keep home">Keep</Link>
        <KeepAppMenu />
      </header>
      <Link to="/app" className="mb-5 mt-8 inline-flex min-h-10 items-center gap-2 text-xs font-medium text-[#776451] transition-colors hover:text-[#2C221A]">
        <ArrowLeft className="size-4" aria-hidden="true" strokeWidth={1.6}/> Back to home
      </Link>

      <section className="keep-creations-frame relative isolate overflow-hidden rounded-[24px] p-6 text-[#FCF7EF] sm:p-8">
        <div className="relative z-10 flex items-center justify-between gap-3"><p className="text-[10px] font-medium uppercase tracking-[.2em] text-[#CFB99E]">Your personal collection</p><LockKeyhole size={20} strokeWidth={1.4} aria-hidden="true"/></div>
        <h1 className="relative z-10 mt-6 font-display text-[clamp(39px,9vw,53px)] leading-[1.08] tracking-[-.045em]">My <span className="italic text-[#E4D1BA]">Keeps.</span></h1>
        <p className="relative z-10 mt-4 max-w-sm text-[14px] leading-6 text-[#D2C6B9]">The gifts you've received and the stories you've made for others. All together in your private account.</p>
      </section>
      <div className="my-6"><KeepCollectionSwitch selected={collection} onSelect={selectCollection}/></div>
      {collection==="received"&&session?<KeepRecipientVault key={session.user.id} session={session} embedded onSignOut={()=>{localStorage.removeItem("keep-app-session");window.location.replace("/app");}}/>:
      error ? <div role="alert" className="mt-6 rounded-[20px] border border-[#DECABB] bg-[#FFF9F3] px-6 py-8 text-[13px] leading-6 text-[#805442]">{error}</div> : session ?
      <KeepMyKeepsCollection embedded
        keeps={keeps.map(k=>({...k,productionStatus:productionOrders[k.id]}))} thumbnails={thumbs} giftActivities={gift.activities} giftActivityFailed={gift.failed}
        expandedId={expanded} copiedId={copied} deletingId={deleting}
        onToggle={id=>setExpanded(expanded===id?null:id)}
        onCopy={keep=>void (async()=>{
          try {
            const result=await copyTemporaryViewingLink(keep.id);if(!result.copied){window.prompt("Copy this private link — it expires in 10 minutes.",result.url);return;}
            setCopied(keep.id);
            toast.success("10-minute viewing link copied");
          } catch { toast.error("Could not create a viewing link. Please try again."); }
        })()}
        onCoverChange={(keep,choice)=>{
          setKeeps(items=>items.map(item=>item.id===keep.id?{...item,cover_photo_id:choice.id}:item));
          setThumbs(items=>({...items,[keep.id]:choice.url}));
          toast.success("Cover photo updated.");
        }}
        onDelete={keep=>{ const selected = keeps.find(item=>item.id===keep.id); if (selected) void remove(selected); }}
      /> : null}
      {session&&<div className="mt-4"><KeepCreateCTA newPurchase/></div>}
    </div>
  </main>;
}
