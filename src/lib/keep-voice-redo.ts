import { activeKeepSession } from "./keep-cloud";
import type { KeepProject } from "./keep-project";

const base = "https://lwkzhpwugtosbidxvdcr.supabase.co";
const apiKey = "sb_publishable_K8_SWJByLhV78h7gY4NySw_4sgjEVTi";
export type RedoRequest = { id: string; contributorId: string; contributorName: string; completed: boolean; expiresAt: string; count: number; total: number };
export type RedoStatus = { people: { id: string; name: string }[]; requests: RedoRequest[] };
export type RedoDetails = { contributorName: string; recipientName: string; parts: { index: number; text: string; completed: boolean }[]; finished: boolean };
export type RedoRecording = { index: number; text: string; originalAudioId: string; contributorId: string; signedUrl: string; durationSec: number; mimeType: string };
async function timedFetch(url: string, init: RequestInit) {
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(),120000);
  try { return await fetch(url,{ ...init, signal: abort.signal, referrerPolicy:"no-referrer" }); }
  catch { throw new Error("The connection was interrupted. Please retry."); }
  finally { clearTimeout(timer); }
}
async function call<T>(payload: Record<string, unknown>, owner = false): Promise<T> {
  const session = owner ? await activeKeepSession() : null;
  if (owner && !session) throw new Error("Sign in to Keep first.");
  const res = await timedFetch(base+"/functions/v1/keep-voice-redo", {
    method:"POST", headers:{ apikey:apiKey,"Content-Type":"application/json",...(session ? {Authorization:"Bearer "+session.access_token} : {}) },body:JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data["error"] || "Couldn't complete the recording request.");
  return data as T;
}
export const redoStatus = (keepId: string) => call<RedoStatus>({ action:"owner-status", keepId },true);
export const createRedo = (keepId: string, contributorId: string) => call<{ url: string; id:string; expiresAt: string }>({action:"owner-create",keepId,contributorId},true);
export const downloadRedo = (keepId: string, requestId: string) => call<{request:RedoRequest;recordings:RedoRecording[]}>({action:"owner-download",keepId,requestId},true);
export const resolveRedo = (token: string) => call<RedoDetails>({action:"resolve",token});
export async function uploadRedo(token:string, paragraphIndex:number, blob:Blob, durationSec:number) {
  if (!blob.size || blob.size>20*1024*1024) throw new Error("Audio must be smaller than 20 MB.");
  const mimeType=blob.type.split(";")[0] || "application/octet-stream";
  const {signedUrl,path}=await call<{signedUrl:string;path:string}>({action:"prepare",token,paragraphIndex,mimeType,size:blob.size});
  const uploaded = await timedFetch(new URL(signedUrl,base).toString(), {method:"PUT",headers:{"Content-Type":mimeType,"x-upsert":"false"},body:blob});
  if (!uploaded.ok) throw new Error("Audio didn't finish uploading. Retry without re-recording.");
  return call<RedoDetails>({action:"complete",token,paragraphIndex,path,durationSec});
}
export function redoMessage(name:string, recipient:string, url:string) {
  return `Hi ${name}! Could you re-record your voice for ${recipient}'s Keep? Your words are already there. Find a quiet spot, open the private link, and record your message again. No login or photos needed. Thank you!\n\n${url}`;
}
/** A replacement can never overwrite a different script or a newer local take. */
export function verifyRedoParts(project: KeepProject, contributorId:string, recordings:RedoRecording[]) {
  const people=project.contributors ?? [];
  const speaker=(i:number)=>project.paragraphSpeakers?.[i] || people[i%Math.max(1,people.length)]?.id;
  const expected=project.messageParagraphs.flatMap((text,index)=>text.trim()&&speaker(index)===contributorId?[index]:[]);
  if (!expected.length || recordings.length!==expected.length || new Set(recordings.map(r=>r.index)).size!==expected.length ||
    expected.some(index=>!recordings.some(r=>r.index===index && r.contributorId===contributorId && r.text===project.messageParagraphs[index]?.trim() &&
      project.voiceParts?.some(p=>p.paragraphIndex===index&&p.contributorId===contributorId&&p.textFingerprint===r.text&&p.audioId===r.originalAudioId))))
    throw new Error("The contributor’s words or recorded takes changed after the request. Send a new recording link.");
}
