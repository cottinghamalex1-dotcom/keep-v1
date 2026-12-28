import { activeKeepSession, readKeepSession, type KeepSession } from "./keep-cloud";
import { validViewingGrant } from "./keep-view-access";

const endpoint="https://fypbcagmxsxghsuurpeg.supabase.co";
const publicKey="sb_publishable_m4KagIC51V7g9yQLiUvQbA_VR47md-O";
export const VAULT_PENDING="keep-vault-pending-card";
export const VAULT_PATH="/my-keeps#received";
export type VaultItem={id:string;savedAt:string;recipientName?:string;senderName?:string;occasion?:string;coverUrl?:string;unavailable?:boolean};
export type VaultPage={items:VaultItem[];nextOffset:number|null};

// Only the card-origin grant is eligible even on the client. The server
// independently verifies its signature, expiry, and account ownership.
export function isVaultCardGrant(token:unknown):token is `v3.${string}` {
 return typeof token==="string"&&token.startsWith("v3.")&&token.length<=1100;
}
export function pendingVaultCard():string|null{
 try{const token=sessionStorage.getItem(VAULT_PENDING);return isVaultCardGrant(token)?token:null;}catch{return null;}
}
export function clearVaultCard(){try{sessionStorage.removeItem(VAULT_PENDING);}catch{/* no persistent fallback */}}
export function beginVaultSave(token:string){
 if(!isVaultCardGrant(token))throw new Error("Tap your physical Keep card to save your gift.");
 sessionStorage.setItem(VAULT_PENDING,token);
 // Keep the card grant in this tab only, never copy it into an auth return URL.
 window.location.assign("/app?next=vault#vault");
}
async function requestVault(body:Record<string,unknown>,expected?:KeepSession){
 const session=await activeKeepSession();
 if(!session||expected&&expected.user.id!==session.user.id)throw new Error("Sign in to your private vault.");
 const claim=body.action==="claim";
 const res=await fetch(claim?"/api/keep-vault-claim":endpoint+"/functions/v1/keep-vault",{
  method:"POST",headers:{apikey:publicKey,Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},
  body:JSON.stringify(claim?{token:body.token}:body),credentials:claim?"same-origin":"omit",cache:"no-store",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(15000),
 });
 const data=await res.json().catch(()=>null);
 if(readKeepSession()?.user.id!==session.user.id)throw new Error("Your account changed. Please sign in again.");
 if(!res.ok||!data)throw new Error(data?.error||"Your vault could not load. Please try again.");
 return data;
}
export async function saveVaultCard(token:string,session:KeepSession){
 if(!isVaultCardGrant(token))throw new Error("Tap your physical Keep card to save this Keep.");
 const result=await requestVault({action:"claim",token},session);
 if(result.saved!==true)throw new Error("Your Keep could not be saved. Please try again.");
 clearVaultCard();
}
export async function listVault(session:KeepSession,offset=0):Promise<VaultPage>{
 const result=await requestVault({action:"list",offset},session);
 if(!Array.isArray(result.items)||!(result.nextOffset===null||Number.isInteger(result.nextOffset)))throw new Error("Your vault could not load.");
 return result;
}
export async function vaultViewingLink(id:string,session:KeepSession,action:"open"|"share"){
 // Opening a vault gift is account-authorized at its private recipient
 // endpoint. Only explicit Share creates a transferable ten-minute link.
 if(action==="open")return "/recipient?vault="+encodeURIComponent(id)+"&vaultReturn=1";
 const result=await requestVault({action,keepId:id},session);
 if(!validViewingGrant(result)||!result.token.startsWith("v1."))throw new Error("This Keep could not open. Please try again.");
 // Always issue the same ten-minute viewing grant as existing sharing.
 return new URL("/recipient?view="+encodeURIComponent(result.token),window.location.origin).toString();
}
