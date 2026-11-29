import { clearGuestDraft,readGuestDraft,saveGuestDraft } from "./keep-guest-draft";
import { deleteBlobs,getBlob,putBlob } from "./keep-media-store";
export type RemoteSelfieTake={blob:Blob;duration:number;partIndex:number;mime:string};
type StoredTake={partIndex:number;text:string;duration:number;voiceId?:string;selfieId?:string;selfieMime?:string};
const keyFor=(token:string)=>"keep:guest-take:"+token;
export async function saveRemoteTakeDraft(token:string,partIndex:number,text:string,blob:Blob,duration:number,selfie?:RemoteSelfieTake):Promise<boolean>{
  if(!token)return false;
  const key=keyFor(token),voiceId=key+":voice",selfieId=key+":selfie";
  if(!await putBlob(voiceId,blob))return false;
  if(selfie&&!await putBlob(selfieId,selfie.blob))return false;
  return saveGuestDraft(key,{partIndex,text,duration,voiceId,...(selfie?{selfieId,selfieMime:selfie.mime}:{})});
}
export async function restoreRemoteTakeDraft(token:string,parts:{index:number;text:string;completed:boolean}[]){
  if(!token)return null;
  const stored=readGuestDraft<StoredTake>(keyFor(token));
  if(!stored)return null;
  const part=parts.find(p=>p.index===stored.partIndex&&p.text===stored.text);
  if(!part)return null; // Never attach an old take to a different script.
  const voice=stored.voiceId&&!part.completed?await getBlob(stored.voiceId):null;
  const selfie=stored.selfieId?await getBlob(stored.selfieId):null;
  return {partIndex:part.index,voice:voice?{blob:voice,duration:stored.duration}:null,selfie:selfie?{blob:selfie,duration:stored.duration,partIndex:part.index,mime:stored.selfieMime||selfie.type}:null};
}
export async function clearRemoteTakeDraft(token:string,kind:"voice"|"selfie"|"all"="all"){
  if(!token)return;
  const key=keyFor(token),stored=readGuestDraft<StoredTake>(key);if(!stored)return;
  const ids:string[]=[];
  if(kind!=="selfie"&&stored.voiceId){ids.push(stored.voiceId);delete stored.voiceId;}
  if(kind!=="voice"&&stored.selfieId){ids.push(stored.selfieId);delete stored.selfieId;}
  if(!stored.voiceId&&!stored.selfieId)clearGuestDraft(key);else saveGuestDraft(key,stored);
  await deleteBlobs(ids);
}
