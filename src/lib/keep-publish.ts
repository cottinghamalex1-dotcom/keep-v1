import { validViewingGrant } from "./keep-view-access";
export { exchangeCardForViewingLink } from "./keep-view-access";
import { activeTier } from "./keep-tier-limits";
import { activeKeepSession, readKeepSession, type KeepSession } from './keep-cloud';
import { getBlob } from './keep-media-store';
import { readVoiceSourceBlob } from './keep-voice-source';
import { optimizeKeepPhoto } from './keep-photo-optimization';
import type { KeepProject, MediaItem } from './keep-project';
import { renderKeepVoice } from './keep-voice-render';
import { publicationVoiceMix } from './keep-voice-profiles';
import { normalizeCaptionSize, CAPTION_SIZE_DEFAULT } from '../../supabase/functions/keep-render/composition';

const endpoint = 'https://fypbcagmxsxghsuurpeg.supabase.co';
const publicKey = 'sb_publishable_m4KagIC51V7g9yQLiUvQbA_VR47md-O';
// Only production/admin NFC programming may use this permanent credential.
const sandboxOrigin=()=>typeof window==="undefined"?"":window.location.origin;
export const viewingLink = (token: string) => `${sandboxOrigin()}/recipient?keep=${encodeURIComponent(token)}`;
export const temporaryViewingLink = (token: string) => `${sandboxOrigin()}/recipient?view=${encodeURIComponent(token)}`;
export const ownerViewingPath = (keepId: string) => `/recipient?owner=${encodeURIComponent(keepId)}`;
export type ContributorViewingDetails = {name:string;cardVariant:"basic"|"signature"};
export class ViewingLinkExpired extends Error {
  constructor() { super("Tap your Keep card or ask the creator for a new 10-minute viewing link."); this.name="ViewingLinkExpired"; }
}
export async function ownerPublicationRequest(keepId:string, includeArchive=true, legacyCardToken=false) {
  const session=await activeKeepSession();
  if(!session)throw new Error("Sign in to your Keep account to continue.");
  return publicationRequest({action:"resolve-owner",...(legacyCardToken?{token:keepId}:{keepId}),...(!includeArchive?{includeArchive:false}:{})},session);
}
export async function createTemporaryViewingLink(keepId:string) {
  const session=await activeKeepSession();
  if(!session)throw new Error("Sign in to share your Keep.");
  const data=await publicationRequest({action:"share",keepId},session);
  if(!validViewingGrant(data))throw new Error("A viewing link could not be created. Please try again.");
  return temporaryViewingLink(data.token);
}
/**
 * On Safari, clipboard.write must start during the tap, before the async
 * authenticated link request finishes. The promised Blob keeps it user-initiated.
 * Always return the already-created temporary URL for a manual-copy fallback.
 */
export async function copyTemporaryViewingLink(keepId:string):Promise<{url:string;copied:boolean}> {
  const pending=createTemporaryViewingLink(keepId);
  void pending.catch(()=>{});
  let copied=false;
  if(typeof ClipboardItem!=="undefined"&&typeof navigator.clipboard?.write==="function"){
    try{
      await navigator.clipboard.write([new ClipboardItem({"text/plain":pending.then(url=>new Blob([url],{type:"text/plain"}))})]);
      copied=true;
    }catch{ /* manual fallback below */ }
  }
  const url=await pending;
  if(!copied)try{await navigator.clipboard.writeText(url);copied=true;}catch{ /* manual copy */ }
  return {url,copied};
}
export type PublishedProject = Pick<KeepProject, 'recipientName' | 'openingMessage' | 'closingLine' | 'engraveOpeningMessage' | 'occasion' | 'messageParagraphs' | 'readMemoryOrder' | 'musicMood' | 'voiceMusicBalance' | 'voiceVolume' | 'musicVolume' | 'audioMix' | 'captionStyle' | 'captionPosition' | 'captionLines' | 'captionSize' | 'captionCues' | 'visualStyle' | 'cardEngraving' | 'cardEngravingLayout' | 'voiceMode' | 'contributors' | 'paragraphSpeakers' | 'keepOrder'> & {
  senderName?: string; memories: MediaItem[]; voiceUrl?: string; renderedVideoUrl?: string; voiceDuration: number; coverPhotoId?: string | null; speakerHandoffs?: number[];
};
async function boundedFetch(url: string, init: RequestInit, timeoutMs = 120_000): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetch(url, {...init, signal:controller.signal}); }
  catch { throw new Error("The connection was interrupted while saving your Keep. Your draft remains available; check your connection and retry."); }
  finally { clearTimeout(timeout); }
}
export async function publicationRequest(body: unknown, session?: KeepSession | null) {
  const res = await boundedFetch(endpoint + '/functions/v1/keep-publish', {
    method: 'POST', headers: { apikey: publicKey, 'Content-Type': 'application/json', ...(session ? { Authorization: 'Bearer ' + session.access_token } : {}) }, body: JSON.stringify(body),cache:'no-store',referrerPolicy:'no-referrer',
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Your Keep could not be loaded. Please try again.');
  return data;
}
/**
 * Viewer-only read: a stalled request must never leave the recipient waiting
 * indefinitely. Retry a transient network/server failure once, but never retry
 * a missing/private link. Each attempt obtains fresh short-lived media URLs.
 * Do not use this retry policy for publication writes.
 */
export async function resolveRecipientKeep(token: string, signal: AbortSignal, timeoutMs = 12_000): Promise<{project:PublishedProject;expiresAt:number;serverNow:number;contributor?:ContributorViewingDetails}> {
  const connectionError = "Your Keep is taking longer to open. Check your connection and try again.";
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal.aborted) throw new DOMException("Opening cancelled", "AbortError");
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener("abort", cancel, { once: true });
    const timeout = setTimeout(cancel, timeoutMs);
    try {
      let response: Response | undefined, data: any;
      try {
        response = await fetch(endpoint + "/functions/v1/keep-publish", {
          method: "POST", headers: { apikey: publicKey, "Content-Type": "application/json" },
          body: JSON.stringify({ action: "resolve", token }), signal: controller.signal, cache: "no-store", referrerPolicy:"no-referrer",
        });
        data = await response.json();
      } catch {
        if (signal.aborted) throw new DOMException("Opening cancelled", "AbortError");
        if (attempt === 0 && (!response || response.ok || response.status === 408 || response.status >= 500)) continue;
        throw new Error(connectionError);
      }
      if (signal.aborted) throw new DOMException("Opening cancelled", "AbortError");
      if (!response.ok) {
        if(response.status===410)throw new ViewingLinkExpired();
        if (attempt === 0 && (response.status === 408 || response.status >= 500)) continue;
        throw new Error(typeof data?.error === "string" ? data.error : connectionError);
      }
      // A malformed response is not an invitation to use demonstration media.
      if (!data?.project || !Array.isArray(data.project.memories) || !Array.isArray(data.project.messageParagraphs) ||
          !Array.isArray(data.project.captionCues) || !Array.isArray(data.project.readMemoryOrder) || !Array.isArray(data.project.cardEngraving)) {
        if (attempt === 0) continue;
        throw new Error("Your Keep couldn’t load fully. Please try again.");
      }
      if(!Number.isFinite(data.expiresAt)||!Number.isFinite(data.serverNow)||data.expiresAt<=data.serverNow||data.expiresAt-data.serverNow>600_000)
        throw new ViewingLinkExpired();
      const contributor=data.contributor;
      if(token.startsWith("v2.")&&(!contributor||typeof contributor.name!=="string"||!["basic","signature"].includes(contributor.cardVariant)))throw new ViewingLinkExpired();
      return {project:data.project as PublishedProject,expiresAt:data.expiresAt,serverNow:data.serverNow,...(contributor?{contributor}: {})};
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
    }
  }
  throw new Error(connectionError);
}
// Authenticated account/private-card reads cannot be obtained from a guest
// viewing URL alone. Public resolveRecipientKeep above remains hard-capped.
export type PrivateRecipientResult={project:PublishedProject;expiresAt:number;serverNow:number;actionToken:string;privateView:true};
export async function resolvePrivateRecipient(input:{cardToken:string}|{vaultId:string},signal:AbortSignal):Promise<PrivateRecipientResult|null>{
 const isCard="cardToken" in input;
 const session=isCard?null:await activeKeepSession();
 if(!isCard&&!session)throw new Error("Sign in to your private vault.");
 const requestController=new AbortController();
 const abort=()=>requestController.abort();
 signal.addEventListener("abort",abort,{once:true});
 if(signal.aborted)abort();
 const timer=setTimeout(abort,20000);
 let response:Response;
 try{response=await fetch(isCard?"/api/keep-private-view":endpoint+"/functions/v1/keep-publish-vault-long-qa",{
  method:"POST",headers:{"Content-Type":"application/json",...(isCard?{}:{apikey:publicKey,Authorization:"Bearer "+session!.access_token})},
  body:JSON.stringify(isCard?{action:"resolve",token:input.cardToken}:{action:"resolve-private-vault",keepId:input.vaultId}),
  cache:"no-store",credentials:isCard?"same-origin":"omit",referrerPolicy:"no-referrer",signal:requestController.signal
 });}finally{clearTimeout(timer);signal.removeEventListener("abort",abort);}
 // No private card cookie: the original URL may still be a valid 10-minute
 // guest link. Never fall back to public viewing for an account vault ID.
 if(isCard&&response.status===403)return null;
 if(response.status===410)throw new ViewingLinkExpired();
 const data=await response.json();
 if(!response.ok)throw new Error(data?.error||"Your Keep could not open.");
 if(!isCard&&readKeepSession()?.user.id!==session!.user.id)throw new Error("Your account changed. Sign in again.");
 if(data?.privateView!==true||!data.project||!Array.isArray(data.project.memories)||!Array.isArray(data.project.messageParagraphs)||
  !Array.isArray(data.project.captionCues)||!Array.isArray(data.project.readMemoryOrder)||!Array.isArray(data.project.cardEngraving)||
  !Number.isFinite(data.expiresAt)||!Number.isFinite(data.serverNow)||data.expiresAt<=data.serverNow||data.expiresAt-data.serverNow>15_300_000||
  typeof data.actionToken!=="string"||!data.actionToken.startsWith(isCard?"v3.":"v1."))throw new Error("Your private Keep could not load.");
 return data;
}
export async function renewPrivateCardAction(cardToken:string){
 const res=await fetch("/api/keep-private-view",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"renew",token:cardToken}),
  credentials:"same-origin",cache:"no-store",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(15000)});
 const data=await res.json();
 if(!res.ok||!validViewingGrant(data)||!data.token.startsWith("v3."))throw new Error("Tap your physical Keep card again to continue.");
 return data.token;
}
export function publicationSettings(p: KeepProject) {
  const basic = activeTier(p.keepOrder) === "basic";
  return { ...(p.keepOrder?.pricingVersion ? {keepOrder:p.keepOrder} : {}), voiceMode: p.voiceMode ?? "solo", contributors: (p.contributors ?? []).map(({id,name})=>({id,name})), paragraphSpeakers: p.paragraphSpeakers ?? [], ...(p.voiceMode === "together" && p.finalVoiceRecording?.speakerHandoffs?.length ? {speakerHandoffs: p.finalVoiceRecording.speakerHandoffs} : {}), recipientName: p.recipientName, openingMessage: (p.openingMessage ?? '').trim().slice(0, 160), closingLine: (p.closingLine ?? '').trim().slice(0, 90), engraveOpeningMessage: !basic && !!p.engraveOpeningMessage && !!p.openingMessage?.trim(), occasion: p.occasion, messageParagraphs: p.messageParagraphs, readMemoryOrder: p.readMemoryOrder,
    musicMood: p.musicMood, voiceMusicBalance: p.voiceMusicBalance, voiceVolume: p.voiceVolume ?? 60, musicVolume: p.musicVolume ?? 60,
    // Omit the unchanged default to preserve fingerprints of previously rendered Keeps.
    ...(normalizeCaptionSize(p.captionSize) !== CAPTION_SIZE_DEFAULT ? {captionSize: normalizeCaptionSize(p.captionSize)} : {}),
    audioMix: publicationVoiceMix(p.audioMix), captionStyle: p.captionStyle, captionPosition: p.captionPosition, captionLines: p.captionLines,
    captionCues: p.captionCues, visualStyle: p.visualStyle, cardEngraving: basic ? [] : p.cardEngraving, ...(!basic && p.cardEngravingLayout ? { cardEngravingLayout: p.cardEngravingLayout } : {}), voiceDuration: p.finalVoiceRecording?.durationSec ?? 0 };
}
// Hash only saved source identities and the authored film settings, not temporary
// URLs, timestamps, or private interview answers. A no-op Done must not replace
// a finished render with another revision just because upload paths changed.
function sceneSettings(m: MediaItem) {
  return {id:m.id,kind:m.kind,source:m.source,displayDurationSec:m.displayDurationSec,videoStartSec:m.videoStartSec,videoEndSec:m.videoEndSec,videoDurationSec:m.videoDurationSec,isSelfie:m.isSelfie,selfieRole:m.selfieRole,focusX:m.focusX,focusY:m.focusY,zoom:m.zoom,motion:m.motion,transition:m.transition};
}
export async function publicationFingerprint(p: KeepProject): Promise<string | undefined> {
  if (!crypto.subtle) return undefined;
  const snapshot = {
    version: 1, settings: publicationSettings(p), audioId: p.finalVoiceRecording?.audioId,
    scenes: p.memories.map(m => ({...sceneSettings(m), sourceIdentity: m.source === "upload" ? m.blobId ?? m.id : m.url || m.sampleIndex})),
  };
  // Stable across JSON key reordering by the database and restoration.
  const canonical = JSON.stringify(snapshot, (_key, value) => value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key,value[key]])) : value);
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2,"0")).join("");
}
// Only explicitly initiated saves are recoverable. Scope checkpoints to the
// owner, Keep and exact creative fingerprint, never to a recipient link.
const publishRecoveryKey = (owner:string,id:string) => "keep:publish-pending:"+owner+":"+id;
type PublishRecovery = {fingerprint:string; paths:Record<string,string>};
function readPublishRecovery(owner:string,id:string):PublishRecovery|null {
  try { return JSON.parse(localStorage.getItem(publishRecoveryKey(owner,id))??"null"); }
  catch { return null; }
}
function writePublishRecovery(owner:string,id:string,value:PublishRecovery) {
  try { localStorage.setItem(publishRecoveryKey(owner,id),JSON.stringify(value)); } catch { /* device backup optional */ }
}
export function pendingPublicationFingerprint(owner:string,id:string):string|undefined {
  return readPublishRecovery(owner,id)?.fingerprint;
}
export function clearPendingPublication(owner:string,id:string) {
  try { localStorage.removeItem(publishRecoveryKey(owner,id)); } catch { /* best effort */ }
}
export async function markPendingPublication(p:KeepProject,keepId:string):Promise<void> {
  if(!p.draftOwnerId)return;
  const fingerprint=await publicationFingerprint(p);
  if(!fingerprint)return;
  const previous=readPublishRecovery(p.draftOwnerId,keepId);
  if(previous?.fingerprint!==fingerprint)writePublishRecovery(p.draftOwnerId,keepId,{fingerprint,paths:{}});
}

export async function publishKeep(p: KeepProject, keepId: string, progress: (message: string) => void, recoverable = false): Promise<{keepId: string; token: string; unchanged?: boolean}> {
  const session = await activeKeepSession();
  if (!session) throw new Error('Sign in to your Keep account below, then return to publish. Your draft stays saved on this phone.');
  if (p.draftOwnerId && p.draftOwnerId !== session.user.id) throw new Error("Sign in to the account that owns this Keep.");
  if (p.restoreIncomplete) throw new Error("Restore the missing media before publishing.");
  if (!p.finalVoiceRecording?.audioId || p.finalVoiceRecording.demo) throw new Error('Record your voice before publishing your Keep.');
  if (!p.messageParagraphs.some(x => x.trim())) throw new Error('Add your message before publishing.');
  if (!p.memories.length) throw new Error('Create your story before publishing.');
  const sourceFingerprint = await publicationFingerprint(p);
  if (sourceFingerprint && (p.publicationToken || recoverable)) {
    progress("Checking your saved Keep…");
    const response = await boundedFetch(endpoint + "/rest/v1/keeps?select=id,published_project,published_at&id=eq." + encodeURIComponent(keepId) + "&owner_id=eq." + encodeURIComponent(session.user.id) + "&limit=1", {
      headers: {apikey:publicKey, Authorization:"Bearer "+session.access_token},
    });
    if (!response.ok) throw new Error("Couldn't check your existing Keep. No published film was changed. Please retry.");
    const [existing] = await response.json();
    if (existing?.published_at && existing.published_project?.sourceFingerprint === sourceFingerprint)
      return {keepId:existing.id, token:existing.id, unchanged:true};
  }
  const prefix = `${session.user.id}/publications/${keepId}/${crypto.randomUUID()}`;
  const recovery = recoverable && sourceFingerprint ? readPublishRecovery(session.user.id,keepId) : null;
  const paths: Record<string,string> = recovery?.fingerprint === sourceFingerprint && recovery?.paths ? recovery.paths : {};
  let done = 0;
  const tone = p.audioMix?.voiceTone ?? "natural";
  const needsTreatment = tone !== "natural" && !p.audioMix?.voiceMuted;
  const total = new Set(p.memories.map(m => m.source === "upload" ? m.blobId ?? m.id : m.id)).size + 1 + Number(needsTreatment);
  async function upload(blob: Blob, name: string) {
    if (!blob.size) throw new Error('A saved file is empty. Return to the editor and restore that memory or recording before saving.');
    const prior = paths[name];
    if (typeof prior === "string" && prior.startsWith(`${session!.user.id}/publications/${keepId}/`) && prior.endsWith("/"+name)) {
      progress(`Saving memories ${++done} of ${total}…`);
      return prior;
    }
    const path = `${prefix}/${name}`;
    const res = await boundedFetch(endpoint + '/storage/v1/object/keep-media/' + path, {method:'POST',headers:{apikey:publicKey,Authorization:'Bearer '+session!.access_token,'Content-Type':blob.type || 'application/octet-stream'},body:blob});
    if (!res.ok) throw new Error('A file could not upload. Keep this page open and try publishing again. Your existing link has not changed.');
    if(recoverable && sourceFingerprint) {
      paths[name]=path;
      writePublishRecovery(session!.user.id,keepId,{fingerprint:sourceFingerprint,paths});
    }
    progress(`Saving memories ${++done} of ${total}…`);
    return path;
  }
  const memories = [];
  const uploadedSourcePaths=new Map<string,string>();
  for (const m of p.memories) {
    // A selfie used for both opening and closing must upload just once. Both
    // authored scenes safely reference that same private storage object.
    const sourceKey=m.source==='upload'?(m.blobId??m.id):m.id;
    let storagePath=uploadedSourcePaths.get(sourceKey);
    if(!storagePath){
      let blob:Blob|undefined;
      if(m.source==='upload')blob=(await getBlob(sourceKey))??undefined;
      else{const response=await fetch(m.url);if(response.ok)blob=await response.blob();}
      if(!blob)throw new Error('A photo or video is missing. Reopen your saved draft or add that memory again.');
      // Preserve original-quality pixels for the saved online experience.
      // HEIC/HEIF may require a quality-checked compatible format.
      if (m.kind === "image" && (/image\/hei[cf]/i.test(blob.type) || /\.hei[cf]$/i.test(m.name ?? ""))) {
        progress(`Preparing original-quality photo ${memories.length + 1} of ${p.memories.length}…`);
        const compatible = await optimizeKeepPhoto(blob, { zoom: 2, ...(m.name !== undefined ? {name: m.name} : {}) });
        if (compatible) blob = compatible;
      }
      storagePath=await upload(blob,`memory-${memories.length}`);
      uploadedSourcePaths.set(sourceKey,storagePath);
    }
    memories.push({...sceneSettings(m),storagePath});
  }
  const voice = await readVoiceSourceBlob(p.finalVoiceRecording.audioId, p.finalVoiceRecording.audioUrl);
  if (!voice) throw new Error('Your voice recording is missing from this phone. Reopen your saved draft or record it again.');
  const voicePath = await upload(voice, 'voice');
  let renderVoicePath: string | undefined;
  if (needsTreatment) {
    progress('Preparing your selected voice sound…');
    const rendered = await renderKeepVoice(voice, tone);
    renderVoicePath = await upload(rendered, 'voice-treated');
  }
  progress('Connecting your Keep to its card…');
  const published = await publicationRequest({action:'publish',keepId,project:{...publicationSettings(p),sourceFingerprint,memories,voicePath,...(renderVoicePath ? {renderVoicePath} : {}) }}, session);
  return {keepId: published.keepId, token: published.keepId};
}
