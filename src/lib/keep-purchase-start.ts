// The pre-confirmation questions are a private, browser-tab draft only.
// Never store passwords, tokens, payment entitlements, or uploaded media here.
export type PurchaseStart = { email:string; recipientName:string; relationship:string; occasion:string; occasionDetail:string; stage:"recipient"|"occasion"|"voices" };
const key=(receipt:string)=>"keep-purchase-start:"+receipt;
export function readPurchaseStart(receipt:string):PurchaseStart|null {
  try { const item=JSON.parse(sessionStorage.getItem(key(receipt))||"null"); if(!item||typeof item.email!=="string"||!["recipient","occasion","voices"].includes(item.stage))return null;
    return {email:item.email.slice(0,254),recipientName:String(item.recipientName||"").slice(0,60),relationship:String(item.relationship||"").slice(0,50),occasion:String(item.occasion||"").slice(0,160),occasionDetail:String(item.occasionDetail||"").slice(0,160),stage:item.stage};
  } catch {return null;}
}
export function writePurchaseStart(receipt:string,draft:PurchaseStart){try{sessionStorage.setItem(key(receipt),JSON.stringify(draft));}catch{/* in-memory draft remains available */}}
export function clearPurchaseStart(receipt:string){try{sessionStorage.removeItem(key(receipt));if(sessionStorage.getItem("keep-purchased-handoff")===receipt)sessionStorage.removeItem("keep-purchased-handoff");}catch{/* storage unavailable */}}
export function verifiedPurchaseStart(receipt:string,email?:string){
 const draft=readPurchaseStart(receipt);if(!draft||!email||draft.email.trim().toLowerCase()!==email.trim().toLowerCase())return null;
 const {recipientName,relationship,occasion,occasionDetail,stage}=draft;
 return {recipientName,relationship,occasion,occasionDetail,stage};
}
