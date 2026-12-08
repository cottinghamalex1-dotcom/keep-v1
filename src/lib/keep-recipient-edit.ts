import { activeKeepSession } from "./keep-cloud";
import { keepCommerceRequest } from "./keep-commerce-client";
const endpoint="https://lwkzhpwugtosbidxvdcr.supabase.co";
const publicKey="sb_publishable_K8_SWJByLhV78h7gY4NySw_4sgjEVTi";
export type EditStatus={status:"editable"|"production"|"needs_recipient"|"locked"|"pending"|"unlocked";expiresAt?:string};
export async function ownerEditStatus(keepId:string):Promise<EditStatus>{
  const session=await activeKeepSession();
  if(!session)throw new Error("Sign in to manage your Keep.");
  return keepCommerceRequest<EditStatus>("/rest/v1/rpc/keep_recipient_edit_status",session,{method:"POST",body:JSON.stringify({p_keep:keepId}),cache:"no-store"});
}
export async function requestRecipientEdit(keepId:string,reason:string):Promise<EditStatus>{
  const session=await activeKeepSession();
  if(!session)throw new Error("Sign in to request an edit.");
  return keepCommerceRequest<EditStatus>("/rest/v1/rpc/keep_request_recipient_edit",session,{method:"POST",body:JSON.stringify({p_keep:keepId,p_reason:reason})});
}
export async function recipientEditAction(token:string,action:"recipient-edit-contact"|"recipient-edit-decision",values:{email?:string;decision?:string}={}){
  const res=await fetch(endpoint+"/functions/v1/keep-publish",{method:"POST",headers:{apikey:publicKey,"Content-Type":"application/json"},body:JSON.stringify({action,token,...values}),cache:"no-store",referrerPolicy:"no-referrer"});
  const data=await res.json();
  if(!res.ok)throw new Error(data?.error||"Unable to complete your request. Please try again.");
  return data as {status:string;reason?:string;recipient?:string;expiresAt?:string};
}
export function editWindowActive(status:EditStatus|null,now=Date.now()){
  return status?.status==="unlocked"&&!!status.expiresAt&&Date.parse(status.expiresAt)>now;
}
export function editWindowTime(expiresAt:string|undefined){return expiresAt?new Date(expiresAt).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"}):"";}
