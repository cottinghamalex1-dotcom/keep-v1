import type { VerifiedViewingGrant } from '../keep-publish/access.ts';
export function canSaveToVault(grant:VerifiedViewingGrant|null):boolean{
 return !!grant?.cardOrigin&&!grant.contributorId;
}
export function vaultPageOffset(value:unknown):number|null{
 return value===undefined?0:typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<=100000?value:null;
}
