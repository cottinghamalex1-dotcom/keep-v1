import { getBlob, putBlob } from "./keep-media-store";
import { readVoiceSourceBlob } from "./keep-voice-source";
import { acknowledgeDraftRevision, rememberDraftRevision, newProject, type KeepProject } from "./keep-project";
import { memoryImages } from "@/components/keep-player";

const endpoint = "https://lwkzhpwugtosbidxvdcr.supabase.co";
const publicKey = "sb_publishable_K8_SWJByLhV78h7gY4NySw_4sgjEVTi";
export const SESSION_KEY = "keep-app-session";
export type KeepSession = { access_token: string; refresh_token: string; expires_at?: number; expires_in?: number; user: { id: string; email?: string; user_metadata?: { first_name?: string; given_name?: string; display_name?: string; full_name?: string; name?: string } } };
export function readKeepSession(storageKey = SESSION_KEY): KeepSession | null {
  try { const raw = localStorage.getItem(storageKey); return raw ? JSON.parse(raw) as KeepSession : null; } catch { return null; }
}
const pendingRefresh = new Map<string, Promise<KeepSession | null>>();
export async function activeKeepSession(storageKey = SESSION_KEY): Promise<KeepSession | null> {
  const session = readKeepSession(storageKey);
  if (!session?.user?.id || !session.access_token) return null;
  if (!session.expires_at || session.expires_at > Math.floor(Date.now()/1000) + 90) return session;
  const key = storageKey + ":" + session.user.id + ":" + session.refresh_token;
  const existing = pendingRefresh.get(key);
  if (existing) return existing;
  const stillCurrent = () => {
    const current = readKeepSession(storageKey);
    return current?.user.id === session.user.id && current.refresh_token === session.refresh_token;
  };
  const refresh = async () => {
    const res = await withTimeout(signal => fetch(endpoint + "/auth/v1/token?grant_type=refresh_token", {
      method:"POST", headers: { apikey: publicKey, "Content-Type":"application/json" },
      body: JSON.stringify({refresh_token: session.refresh_token}), signal,
    }), 15000);
    // A late reply must never sign a user back in or replace another account.
    if (!stillCurrent()) return null;
    if (!res.ok) {
      if ([400,401,403].includes(res.status)) { localStorage.removeItem(storageKey); return null; }
      throw new Error("Keep couldn't refresh your session. Your draft is safe; check your connection and retry.");
    }
    const renewed = await res.json();
    if (!stillCurrent()) return null;
    if (renewed.user?.id !== session.user.id || !renewed.access_token || !renewed.refresh_token) throw new Error("Invalid session renewal. Please sign in again.");
    const next: KeepSession = { ...renewed, expires_at: Math.floor(Date.now()/1000) + renewed.expires_in };
    localStorage.setItem(storageKey, JSON.stringify(next));
    return next;
  };
  const promise = refresh().finally(() => pendingRefresh.delete(key));
  pendingRefresh.set(key, promise);
  return promise;
}
async function request(path: string, session: KeepSession, options: RequestInit = {}) {
  const perform = (signal: AbortSignal) => fetch(endpoint + path, { ...options, signal, headers: { apikey:publicKey, Authorization:"Bearer "+session.access_token, ...options.headers } });
  const res = options.signal ? await perform(options.signal) : await withTimeout(perform, 20000);
  if (!res.ok) { const err = await res.text(); throw new Error("Cloud sync failed ("+res.status+"): "+err.slice(0,160)); }
  return res;
}
/**
 * Read the creator's original voice for caption re-sync even when an iPhone
 * could not restore its temporary blob: URL during the full media download.
 * Storage access uses the signed-in owner's token; no public URLs are created.
 */
export async function loadSavedVoiceForCaptionSync(audioId: string, audioUrl?: string): Promise<Blob> {
  if (!audioId?.trim()) throw new Error("This Keep has no saved voice recording.");
  try {
    const local = await readVoiceSourceBlob(audioId, audioUrl);
    if (local?.size) return local;
  } catch { /* IndexedDB may be unavailable on iOS; use the owner's cloud copy. */ }
  const session = await activeKeepSession();
  if (!session) throw new Error("Sign in to Keep again to restore your voice recording.");
  const path = encodeURIComponent(session.user.id) + "/" + encodeURIComponent(audioId);
  let response: Response;
  try {
    response = await request("/storage/v1/object/authenticated/keep-draft-media/" + path, session);
  } catch {
    throw new Error("The voice backup couldn't be downloaded. Check your connection and retry; your published Keep is safe.");
  }
  const blob = await response.blob();
  if (!blob.size) throw new Error("The voice backup was empty. Please retry.");
  // The cloud copy is authoritative; an IndexedDB quota failure should not
  // prevent the caption sync from proceeding with the recovered voice.
  try { await withTimeout(() => putBlob(audioId, blob), 2500); } catch { /* safe to process in memory */ }
  return blob;
}

function fileRefs(project: KeepProject): string[] {
  return Array.from(new Set([
    ...project.memories.filter(m=>m.source==="upload").map(m=>m.blobId??m.id),
    ...(project.selfieVideos??[]).filter(m=>m.source==="upload").map(m=>m.blobId??m.id),
    ...(project.selfieBaseMedia??[]).filter(m=>m.source==="upload").map(m=>m.blobId??m.id),
    ...project.interviewAnswers.map(a=>a.audioId).filter((v):v is string=>!!v),
    ...(project.finalVoiceRecording?.audioId ? [project.finalVoiceRecording.audioId] : []),
    ...(project.finalVoiceRecording?.originalAudioId ? [project.finalVoiceRecording.originalAudioId] : []),
    ...(project.voiceParts ?? []).map(part => part.audioId)
  ]));
}
function safeProject(project: KeepProject): KeepProject {
  return {
    ...project,
    publicationToken: project.publicationToken ? project.publicationId : undefined,
    memories: project.memories.map(m=>({...m,url:m.source==="text"?m.url:""})),
    selfieVideos: (project.selfieVideos??[]).map(m=>({...m,url:""})),
    selfieBaseMedia: (project.selfieBaseMedia??[]).map(m=>({...m,url:m.source==="text"?m.url:""})),
    interviewAnswers: project.interviewAnswers.map(a=>({...a,audioUrl:undefined})),
    finalVoiceRecording: project.finalVoiceRecording ? (({audioUrl: _url, ...safe}) => safe)(project.finalVoiceRecording) : null,
    voiceParts: (project.voiceParts ?? []).map(({audioUrl:_url,...part})=>part)
  };
}
const uploadedThisSession = new Set<string>();
async function uploadBlob(session:KeepSession,id:string,blob:Blob) {
  const cacheKey=session.user.id+":"+id;
  if(uploadedThisSession.has(cacheKey)) return;
  const path = encodeURIComponent(session.user.id)+"/"+encodeURIComponent(id);
  await withTimeout(signal=>request("/storage/v1/object/keep-draft-media/"+path,session,{method:"POST",headers:{"Content-Type":blob.type||"application/octet-stream","x-upsert":"true"},body:blob,signal}),120000);
  uploadedThisSession.add(cacheKey);
}
/** Abort slow storage requests; no one image may keep the editor loading forever. */
async function withTimeout<T>(work: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work(controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error("A media transfer timed out"));
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
async function downloadBlob(session:KeepSession,id:string,budgetMs = 10000,forceCloud = false) {
  // Previously restored files should reopen instantly, even on slow cellular.
  let cached: Blob | null = null;
  try { cached = await withTimeout(() => getBlob(id), Math.min(2000, budgetMs)); } catch { /* IndexedDB unavailable */ }
  if (!forceCloud && cached?.size) return URL.createObjectURL(cached);

  const path=encodeURIComponent(session.user.id)+"/"+encodeURIComponent(id);
  const blob = await withTimeout(async (signal) => {
    const res = await request("/storage/v1/object/authenticated/keep-draft-media/"+path,session,{signal});
    const file = await res.blob();
    if (!file.size) throw new Error("Empty media response");
    return file;
  }, Math.max(1500,budgetMs));
  // Never let a blocked IndexedDB transaction freeze the editor either.
  // The editor and publisher require the source blob, not just a temporary URL.
  // Do not report a successful cross-device restore if it cannot be reopened.
  if (!await withTimeout(() => putBlob(id,blob), 2500)) throw new Error("This device could not store the downloaded file.");
  uploadedThisSession.add(session.user.id+":"+id);
  return URL.createObjectURL(blob);
}
// Media uploads and draft autosaves can overlap after quick editing actions.
// Serialize per-owner writes so a slow, older save cannot overwrite newer edits.
const cloudMutationQueue = new Map<string, Promise<void>>();
function enqueueCloudMutation(session: KeepSession, persist: () => Promise<void>): Promise<void> {
  const owner = session.user.id;
  const previous = cloudMutationQueue.get(owner) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(persist);
  cloudMutationQueue.set(owner, current);
  void current.finally(() => {
    if (cloudMutationQueue.get(owner) === current) cloudMutationQueue.delete(owner);
  }).catch(() => undefined);
  return current;
}
/** The baseline is the actual per-Keep row, not the account's recent pointer.
 * A conditional write is atomic in PostgREST, even across browsers. */
type DraftBaseline = { revision?: string | undefined; hadRow: boolean; legacySavedAt?: number | undefined };
const draftBaselines = new Map<string, DraftBaseline>();
const baselineKey = (session: KeepSession, id: string) => session.user.id + ":" + id;
function trackDraftBaseline(session: KeepSession, id: string, draft?: Partial<KeepProject> | null) {
  draftBaselines.set(baselineKey(session,id), { hadRow:true, revision:draft?.draftRevision, legacySavedAt:draft?.draftSavedAt });
  if (draft?.draftRevision) rememberDraftRevision(session.user.id,id,draft.draftRevision);
}
export class KeepDraftConflictError extends Error {
  constructor() {
    super("This Keep was updated on another device. Your edits remain on this device. Open your latest saved Keep before continuing.");
    this.name = "KeepDraftConflictError";
  }
}
export class KeepDraftNotFoundError extends Error {
  constructor() { super("This Keep could not be found in your account."); this.name = "KeepDraftNotFoundError"; }
}
async function writeEditableDraft(project: KeepProject, session: KeepSession, snapshot: KeepProject) {
  const id = project.publicationId!;
  const key = baselineKey(session,id);
  const baseline = draftBaselines.get(key) ?? (project.draftRevision ? {hadRow:true,revision:project.draftRevision} : undefined);
  const fields = { recipient_name: project.recipientName || "someone special", occasion: project.occasion, draft_project: snapshot, updated_at: new Date().toISOString() };
  // New IDs are random. Never upsert an unrecognized existing ID: that could
  // silently overwrite edits from a different device after a lost response.
  const response = baseline?.hadRow
    ? await request("/rest/v1/keeps?select=id&id=eq."+encodeURIComponent(id)+"&owner_id=eq."+encodeURIComponent(session.user.id)
        + (baseline.revision ? "&draft_project->>draftRevision=eq."+encodeURIComponent(baseline.revision) : "&draft_project->>draftRevision=is.null")
        + (!baseline.revision ? (baseline.legacySavedAt == null ? "&draft_project->>draftSavedAt=is.null" : "&draft_project->>draftSavedAt=eq."+baseline.legacySavedAt) : ""),
        session,{method:"PATCH",headers:{"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify(fields)})
    : await request("/rest/v1/keeps?on_conflict=id&select=id",session,{method:"POST",headers:{"Content-Type":"application/json",Prefer:"resolution=ignore-duplicates,return=representation"},body:JSON.stringify({id,owner_id:session.user.id,...fields})});
  const rows = await response.json();
  if (!Array.isArray(rows) || !rows.some(row=>row.id===id)) throw new KeepDraftConflictError();
  trackDraftBaseline(session,id,snapshot);
  acknowledgeDraftRevision(session.user.id,id,snapshot.draftRevision!,snapshot.draftSavedAt!);
}
export async function saveCloudDraft(project:KeepProject,session:KeepSession,savedAt=Date.now()):Promise<void> {
  if (!project.active) return;
  if (project.draftOwnerId && project.draftOwnerId !== session.user.id) throw new Error("This draft belongs to a different Keep account.");
  if (project.restoreIncomplete) throw new Error("Restore the missing media before backing up this Keep.");
  const snapshot = safeProject({...project, draftOwnerId: session.user.id, draftSavedAt: savedAt, draftRevision: crypto.randomUUID(), draftCloudSavedAt: undefined});
  if (project.finalVoiceRecording && !project.finalVoiceRecording.demo && !project.finalVoiceRecording.audioId)
    throw new Error("Your voice wasn't saved to this device. Keep the editor open and retry recording before relying on cloud backup.");
  return enqueueCloudMutation(session, async () => {
  // Back up originals so restored drafts can render at full source quality.
  // Do not commit metadata pointing at files that failed to upload.
  for(const id of fileRefs(project)) {
    if (uploadedThisSession.has(session.user.id+":"+id)) continue;
    const voice = project.finalVoiceRecording;
    const original = voice?.audioId === id
      ? await readVoiceSourceBlob(id, voice.audioUrl)
      : await getBlob(id);
    if (!original) throw new Error("A recording or photo is missing from this device. Sync was not completed.");
    await uploadBlob(session,id,original);
  }
  if (project.publicationId) {
    // Omit status, published_project and recipient_token: autosave never republishes.
    await writeEditableDraft(project,session,snapshot);
  }
  const res=await request("/rest/v1/keep_drafts?on_conflict=owner_id",session,{method:"POST",headers:{"Content-Type":"application/json",Prefer:"resolution=merge-duplicates"},body:JSON.stringify({owner_id:session.user.id,project:snapshot,updated_at:new Date().toISOString()})});
  await res.text();
  });
}
export async function loadCloudDraft(session:KeepSession,onProgress?: (progress: KeepRestoreProgress) => void, expectedId?: string):Promise<KeepProject|null> {
  const res=await request("/rest/v1/keep_drafts?select=project,updated_at&owner_id=eq."+encodeURIComponent(session.user.id)+"&limit=1",session);
  const rows=await res.json() as {project:Partial<KeepProject>;updated_at?:string}[];
  if (!rows.length || (expectedId && rows[0]!.project.publicationId !== expectedId)) return null;
  const updatedAt = Date.parse(rows[0]!.updated_at || "");
  return hydrateCloudProject(!rows[0]!.project.draftSavedAt && Number.isFinite(updatedAt) ? {...rows[0]!.project,draftSavedAt:updatedAt} : rows[0]!.project, session, onProgress);
}
export type KeepRestoreProgress = { completed: number; total: number; kind: "media" };
async function hydrateCloudProject(project: Partial<KeepProject>, session: KeepSession, onProgress?: (progress: KeepRestoreProgress) => void, forceIds?: ReadonlySet<string>): Promise<KeepProject> {
  const p:KeepProject={...newProject(),...project,publicationToken:project.publicationToken ? project.publicationId : undefined,captionWordsPerCue:project.captionWordsPerCue??5,captionLines:project.captionLines??2,creativeLevel:project.creativeLevel,creativePrepared:project.creativePrepared,draftOwnerId:session.user.id,draftCloudSavedAt:project.draftSavedAt};
  type Need = { id: string; url: string | undefined };
  const needs: Need[] = [
    ...(p.finalVoiceRecording?.audioId ? [{ id: p.finalVoiceRecording.audioId, url: p.finalVoiceRecording.audioUrl }] : []),
    ...(p.finalVoiceRecording?.originalAudioId && p.finalVoiceRecording.originalAudioId !== p.finalVoiceRecording.audioId ? [{ id: p.finalVoiceRecording.originalAudioId, url: undefined }] : []),
    ...(p.voiceParts ?? []).map(part=>({id:part.audioId,url:part.audioUrl})), 
    ...p.memories.filter((m) => m.source === "upload").map((m) => ({id:m.blobId??m.id,url:m.url})),
    ...(p.selfieVideos??[]).filter(m=>m.source==="upload").map(m=>({id:m.blobId??m.id,url:m.url})),
    ...(p.selfieBaseMedia??[]).filter(m=>m.source==="upload").map(m=>({id:m.blobId??m.id,url:m.url})),
    ...p.interviewAnswers.filter((a) => !!a.audioId).map((a) => ({id:a.audioId!,url:a.audioUrl})),
  ];
  const total = new Set(needs.map(need => need.id)).size;
  const urls = new Map<string,string>();
  const missing = new Set<string>();
  let completed = 0;
  const progress = () => onProgress?.({completed,total,kind:"media"});
  for (const need of needs) {
    if (!forceIds?.has(need.id) && need.url?.startsWith("blob:") && !urls.has(need.id)) {
      urls.set(need.id,need.url);
      completed++;
    }
  }
  progress();
  const remaining = [...new Set(needs.filter((need) => !urls.has(need.id)).map((need) => need.id))];
  let next = 0;
  // Hard overall restoration budget; any incomplete files remain safely in cloud
  // and can be retried from the editor without deleting or overwriting them.
  const deadline = Date.now() + 28000;
  const worker = async () => {
    while (next < remaining.length) {
      const id = remaining[next++]!;
      const left = deadline - Date.now();
      if (left < 1500) { missing.add(id); continue; }
      try {
        const url = await downloadBlob(session,id,Math.min(9500,left),!!forceIds?.has(id));
        urls.set(id,url);
        completed += 1;
        progress();
      } catch {
        // A second attempt helps with transient cellular drops, within budget.
        const retryBudget = Math.min(5500,deadline-Date.now());
        if (retryBudget >= 1800) {
          try {
            const url = await downloadBlob(session,id,retryBudget,!!forceIds?.has(id));
            urls.set(id,url);
            completed += 1;
            progress();
            continue;
          } catch { /* continue opening with available media */ }
        }
        missing.add(id);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(5,remaining.length) }, () => worker()));
  const memories = p.memories.map((m) => {
    if (m.source === "sample") return {...m,url:memoryImages[m.sampleIndex??0]??""};
    if (m.source === "text") return m;
    return {...m,url:urls.get(m.blobId??m.id)??"",persisted:!!urls.get(m.blobId??m.id)};
  });
  const selfieBaseMedia=(p.selfieBaseMedia??[]).map(item=>item.source==="sample"
    ?{...item,url:memoryImages[item.sampleIndex??0]??""}
    :item.source==="text"?item
    :{...item,url:urls.get(item.blobId??item.id)??"",persisted:!!urls.get(item.blobId??item.id)});
  const selfieVideos=(p.selfieVideos??[]).map(item=>({
    ...item,url:urls.get(item.blobId??item.id)??"",
    persisted:!!urls.get(item.blobId??item.id)
  }));
  const interviewAnswers = p.interviewAnswers.map((a) => ({...a,audioUrl:a.audioId ? urls.get(a.audioId) : a.audioUrl}));
  const finalVoiceRecording = p.finalVoiceRecording?.audioId
    ? {...p.finalVoiceRecording,audioUrl:urls.get(p.finalVoiceRecording.audioId)}
    : p.finalVoiceRecording;
  const voiceParts = (p.voiceParts ?? []).map(part => {
    const {audioUrl: _previous, ...rest} = part;
    const url = urls.get(part.audioId);
    return url ? {...rest,audioUrl:url} : rest;
  });
  if (p.finalVoiceRecording?.originalAudioId && p.finalVoiceRecording.originalAudioId !== p.finalVoiceRecording.audioId) {
    const originalUrl = urls.get(p.finalVoiceRecording.originalAudioId);
    if (originalUrl?.startsWith("blob:")) URL.revokeObjectURL(originalUrl);
  }
  return {...p,memories,selfieVideos,selfieBaseMedia,interviewAnswers,finalVoiceRecording,voiceParts,
    restoreIncomplete:missing.size>0,restoreMissingCount:missing.size};
}

/** Retry just the unfinished media without ever replacing text or recorded audio. */
export async function retryMissingCloudMedia(project: KeepProject, session: KeepSession, onProgress?: (progress: KeepRestoreProgress) => void, forceIds?: ReadonlySet<string>): Promise<KeepProject> {
  if (project.draftOwnerId && project.draftOwnerId !== session.user.id) throw new Error("This draft belongs to another account.");
  return hydrateCloudProject(project,session,onProgress,forceIds);
}
export async function removeCloudDraft(session:KeepSession):Promise<void> {
  return enqueueCloudMutation(session, async () => {
    await request("/rest/v1/keep_drafts?owner_id=eq."+encodeURIComponent(session.user.id),session,{method:"DELETE"});
  });
}

export async function loadKeepDisplayName(session: KeepSession): Promise<string> {
  const res = await request("/rest/v1/keep_profiles?select=display_name&user_id=eq." + encodeURIComponent(session.user.id) + "&limit=1", session);
  const rows = await res.json() as { display_name: string | null }[];
  return rows[0]?.display_name?.trim() || "";
}

/** Open a recent-draft link by identity, even if another Keep is now the most recent.
 * Falls back only to a matching legacy pointer or to the caller's exact local copy. */
export async function loadResumeDraft(session: KeepSession, id: string | null, onProgress?: (progress: KeepRestoreProgress)=>void):Promise<KeepProject|null> {
  if (id) {
    try { return await loadEditableKeep(id,session,onProgress); }
    catch (error) { if (!(error instanceof KeepDraftNotFoundError)) throw error; }
    return loadCloudDraft(session,onProgress,id);
  }
  const recent = await loadCloudDraft(session,onProgress);
  if (recent?.publicationId) {
    try { return await loadEditableKeep(recent.publicationId,session,onProgress); }
    catch (error) { if (!(error instanceof KeepDraftNotFoundError)) throw error; }
  }
  return recent;
}

/** Load exactly the selected creation using the owner's authenticated API access. */
export async function loadEditableKeep(id: string, session: KeepSession, onProgress?: (progress: KeepRestoreProgress) => void): Promise<KeepProject> {
  const owner = encodeURIComponent(session.user.id);
  const response = await request("/rest/v1/keeps?select=id,published_at,draft_project,published_project,updated_at&id=eq." + encodeURIComponent(id) + "&owner_id=eq." + owner + "&limit=1", session);
  const rows = await response.json();
  const keep = rows[0];
  if (!keep) throw new KeepDraftNotFoundError();
  trackDraftBaseline(session,id,keep.draft_project);
  // Preserve work from the previous single-draft editor when it belongs to this Keep.
  const latestResponse = await request("/rest/v1/keep_drafts?select=project,updated_at&owner_id=eq." + owner + "&limit=1", session);
  const latestRow = (await latestResponse.json())[0];
  const latest = latestRow?.project;
  const timestamp = (draft: Partial<KeepProject> | undefined, fallback: string | undefined) =>
    draft?.draftSavedAt ?? (Date.parse(fallback ?? "") || 0);
  const draft = latest?.publicationId === id &&
    (!keep.draft_project || (!keep.draft_project.draftRevision && timestamp(latest, latestRow.updated_at) >= timestamp(keep.draft_project, keep.updated_at)))
      ? latest : keep.draft_project;
  if (draft) return { ...await hydrateCloudProject(draft, session, onProgress), active: true, publicationId: id, publicationToken: keep.published_at ? id : undefined };
  const published = keep.published_project;
  if (!published?.memories?.length || !published.voicePath) throw new Error("This Keep has no saved editing project yet.");
  const restore = async (path: string, blobId: string) => {
    if (!path.startsWith(session.user.id + "/publications/" + id + "/")) throw new Error("A saved media path does not belong to this Keep.");
    const blob = await withTimeout(async signal => {
      const file = await request("/storage/v1/object/authenticated/keep-media/" + path.split("/").map(encodeURIComponent).join("/"), session, {signal});
      return file.blob();
    }, 20_000);
    if (!blob.size || !await putBlob(blobId, blob)) throw new Error("The published media could not be stored on this device. Your original Keep is safe. Free some storage or retry.");
    return URL.createObjectURL(blob);
  };
  const memories: KeepProject["memories"] = [];
  const total = published.memories.length + 1;
  let completed = 0;
  onProgress?.({completed,total,kind:"media"});
  for (const memory of published.memories) {
    // Unique local IDs prevent an older published copy replacing another draft's media.
    const blobId = crypto.randomUUID();
    const { storagePath, ...settings } = memory;
    memories.push({ ...settings, id: blobId, blobId, source: "upload" as const, persisted: true, url: await restore(storagePath, blobId) });
    completed += 1;
    onProgress?.({completed,total,kind:"media"});
  }
  const audioId = crypto.randomUUID();
  const audioUrl = await restore(published.voicePath, audioId);
  completed += 1;
  onProgress?.({completed,total,kind:"media"});
  const { voicePath, renderVoicePath: _renderVoicePath, voiceDuration, memories: oldMemories, ...settings } = published;
  const idMap = new Map(oldMemories.map((m: {id: string}, i: number) => [m.id, memories[i]!.id]));
  return { ...newProject(), ...settings, captionWordsPerCue: 5, captionLines: settings.captionLines ?? 2, creativeLevel: undefined, creativePrepared: true, active: true, stage: "editor", draftOwnerId: session.user.id, publicationId: id, publicationToken: id, memories, readMemoryOrder: (published.readMemoryOrder ?? []).map((oldId: string) => idMap.get(oldId)).filter(Boolean), finalVoiceRecording: { audioId, audioUrl, durationSec: voiceDuration ?? 0, demo: false } };
}
