const encoder=new TextEncoder();
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
async function key(secret:string){
 return crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
}
const message=(token:string)=>encoder.encode("keep-vault-browser-claim-v1:"+token);
export async function issueVaultProof(secret:string,token:string){
 return hex(new Uint8Array(await crypto.subtle.sign("HMAC",await key(secret),message(token))));
}
export async function verifyVaultProof(secret:string,token:unknown,proof:unknown){
 if(typeof token!=="string"||typeof proof!=="string"||!/^[a-f0-9]{64}$/.test(proof))return false;
 const bytes=Uint8Array.from(proof.match(/../g)!,b=>parseInt(b,16));
 return crypto.subtle.verify("HMAC",await key(secret),bytes,message(token));
}
