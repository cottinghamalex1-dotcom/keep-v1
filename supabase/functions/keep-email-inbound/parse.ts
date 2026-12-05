export const uuid=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(s);
export function address(s:unknown):string {
 if(typeof s!=='string')return '';
 const a=(s.match(/<([^<>]+)>\s*$/)?.[1]||s).trim().toLowerCase();
 return a.length<=254&&/^[^\s@<>(),;:\\]+@[^\s@<>(),;:\\]+\.[^\s@<>(),;:\\]+$/.test(a)?a:'';
}
export const clean=(v:unknown,n:number)=>typeof v==='string'?v.replace(/\0/g,'').trim().slice(0,n):'';
export function reference(subject:string) {
 return subject.match(/\bKeep support\s*[·:–-]\s*([a-f0-9]{8}(?:-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})?)\b/i)?.[1]?.toLowerCase()||'';
}
export function textBody(text:unknown,html:unknown,attachments:unknown) {
 // Never render or execute incoming HTML or load anything from the message.
 let body=clean(text,20000);
 if(!body&&typeof html==='string')body=html.slice(0,200000).replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<\/?(?:p|div|br|li|tr)\b[^>]*>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&(amp|lt|gt|quot|nbsp|#39);/g,(_,e)=>({amp:'&',lt:'<',gt:'>',quot:'"',nbsp:' ','#39':"'"}[e]||'')).trim();
 // Preserve forwards and quotes (they can contain substantive information).
 const files=Array.isArray(attachments)?attachments.slice(0,12).map(a=>clean(a?.filename,100)).filter(Boolean):[];
 const suffix=files.length?'\n\nAttachments (available in the Resend support inbox): '+files.join(', '):'';
 const limit=5000-suffix.length;
 body=body||'(No text content)';
 const truncated=body.length>limit?body.slice(0,Math.max(0,limit-40))+'\n[Long email; full text in inbox.]':body;
 return (truncated+suffix).slice(0,5000);
}
export function verified(auth:unknown):boolean {
 if(!auth||typeof auth!=='object')return false;
 const a=auth as Record<string,unknown>;
 return a.dmarc==='pass'||(a.dmarc==='gray'&&a.dkim==='pass');
}
export function header(headers:unknown,key:string):string {
 if(!headers||typeof headers!=='object')return '';
 const h=Object.entries(headers).find(([k])=>k.toLowerCase()===key.toLowerCase())?.[1];
 return clean(Array.isArray(h)?h[0]:h,2000);
}
export function messageIds(value:string):string[] {
 return [...new Set(value.match(/<[^<>\s]{1,450}>/g)||[])].slice(0,20);
}
export function internalSender(sender:string,support:string,staff:string) {
 return sender===support||sender===staff||/^(mailer-daemon|postmaster)@/.test(sender);
}
