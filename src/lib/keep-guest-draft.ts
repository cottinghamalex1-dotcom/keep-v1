/** Invitation-scoped device drafts remain private and never imply approval. */
export function draftFingerprint(value:unknown):string {
  return JSON.stringify(value,(_key,item)=>{
    if(!item||Array.isArray(item)||typeof item!=="object")return item;
    return Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]]));
  });
}
export function readGuestDraft<T>(key:string):T|null {
  try{const raw=localStorage.getItem(key)??sessionStorage.getItem(key);return raw?JSON.parse(raw) as T:null;}catch{return null;}
}
export function saveGuestDraft(key:string,value:unknown):boolean {
  try{localStorage.setItem(key,JSON.stringify(value));sessionStorage.removeItem(key);return true;}catch{return false;}
}
export function clearGuestDraft(key:string):void {
  try{localStorage.removeItem(key);sessionStorage.removeItem(key);}catch{/* optional storage */}
}
