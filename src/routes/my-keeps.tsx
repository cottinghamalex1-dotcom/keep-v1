import { useKeepProductionOrders } from "@/lib/keep-production-orders";
import { useKeepDesktopWorkspace } from "@/lib/keep-desktop-workspace";
import { loadKeepLibraryThumbnails } from "@/lib/keep-cover-photo";
import { useKeepGiftActivities } from "@/components/keep-gift-activity";
import { activeKeepSession } from "@/lib/keep-cloud";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { KeepAppMenu } from "@/components/keep-app-menu";
import { KeepLoadingScreen } from "@/components/keep-loading-screen";
import { KeepMyKeepsCollection } from "@/components/keep-my-keeps-collection";
import type { KeepLibraryItem } from "@/components/keep-library-card";
import { copyTemporaryViewingLink } from "@/lib/keep-publish";
import { deleteOwnedKeep, keepDeleteConfirmation } from "@/lib/keep-delete";
import { clearDraft, loadDraft, projectBlobIds } from "@/lib/keep-project";
import { deleteBlobs } from "@/lib/keep-media-store";

export const Route = createFileRoute("/my-keeps")({ component: MyKeeps });
const endpoint = "https://lwkzhpwugtosbidxvdcr.supabase.co";
const publicKey = "sb_publishable_K8_SWJByLhV78h7gY4NySw_4sgjEVTi";
type Session = {access_token:string; refresh_token:string; expires_at?:number; user:{id:string}};
type KeepRecord = KeepLibraryItem & { owner_id: string };
type CardRef = {keep_id:string|null};

function MyKeeps() {
  const desktop = useKeepDesktopWorkspace();
  const [session,setSession] = useState<Session|null>(null);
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
          window.location.replace("/app?next=my-keeps");
          return;
        }
        const [records,cards]=await Promise.all([
          request("/rest/v1/keeps?select=id,owner_id,recipient_name,occasion,status,recipient_token,published_at,created_at,published_project,cover_photo_id,collaborative:draft_project->collaborativeCreative,recording_location:draft_project->>voiceRecordingLocation,voice_mode:draft_project->>voiceMode,draft_contributors:draft_project->contributors&owner_id=eq."+encodeURIComponent(current.user.id)+"&order=created_at.desc",current.access_token),
          request("/rest/v1/keep_cards?select=keep_id&creator_id=eq."+encodeURIComponent(current.user.id),current.access_token)
        ]);
        if(cancelled)return;
        setSession(current);setKeeps(records);setLinkedIds((cards as CardRef[]).map(c=>c.keep_id).filter((id):id is string=>!!id));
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

      {error ? <div role="alert" className="mt-6 rounded-[20px] border border-[#DECABB] bg-[#FFF9F3] px-6 py-8 text-[13px] leading-6 text-[#805442]">{error}</div> : session ?
      <KeepMyKeepsCollection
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
    </div>
  </main>;
}
