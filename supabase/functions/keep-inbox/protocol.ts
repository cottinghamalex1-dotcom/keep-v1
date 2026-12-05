export const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const address = (value: unknown): string | null => {
  if (typeof value !== 'string' || /[\r\n]/.test(value)) return null;
  const email = (value.match(/<([^<>]+)>\s*$/)?.[1] || value).trim();
  return /^[^\s<>,;@]+@[^\s<>,;@]+\.[^\s<>,;@]+$/.test(email) && email.length <= 254 ? email : null;
};
export const recipientMatches = (receivedFor: unknown, fallbackTo: unknown, alias: string) => {
  const recipients = Array.isArray(receivedFor) && receivedFor.length ? receivedFor : fallbackTo;
  return !!address(alias) && Array.isArray(recipients) && recipients.some(value=>address(value)?.toLowerCase()===alias.toLowerCase());
};
export async function verifyWebhook(body: string, headers: Headers, secret: string, now = Date.now()): Promise<boolean> {
  const id = headers.get('svix-id') || '', time = headers.get('svix-timestamp') || '';
  if (!id || !/^\d{1,12}$/.test(time) || Math.abs(now/1000-Number(time))>300 || !secret.startsWith('whsec_')) return false;
  try {
    const key = await crypto.subtle.importKey('raw',Uint8Array.from(atob(secret.slice(6)), c=>c.charCodeAt(0)),{name:'HMAC',hash:'SHA-256'},false,['verify']);
    const message = new TextEncoder().encode(id+'.'+time+'.'+body);
    for (const signature of (headers.get('svix-signature')||'').split(' ')) {
      const [version,encoded] = signature.split(',');
      if (version!=='v1' || !encoded) continue;
      try { if (await crypto.subtle.verify('HMAC',key,Uint8Array.from(atob(encoded), c=>c.charCodeAt(0)),message)) return true; } catch { /* malformed signature */ }
    }
  } catch { /* Invalid secret or signature. */ }
  return false;
}
// Never render remote HTML, load remote images, or execute email content.
export function plainBody(text: unknown, html: unknown): string {
  if (typeof text === 'string' && text.trim()) return text;
  if (typeof html !== 'string') return '';
  return html.replace(/<\s*(script|style|head)\b[^>]*>[\s\S]*?<\/\s*\1\s*>/gi,'')
    .replace(/<\s*br\s*\/?\s*>|<\/\s*(p|div|li|tr|h[1-6])\s*>/gi,'\n').replace(/<[^>]*>/g,'')
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39);/g,match=>(({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&#39;':"'",'&nbsp;':' '} as Record<string,string>)[match]||match)).trim();
}
export function replySubject(subject: string): string {
  const clean=subject.replace(/[\r\n]/g,' ').trim();
  return /^re:/i.test(clean)?clean:'Re: '+(clean||'(No subject)');
}
export const safeAttachmentUrl = (value: unknown): value is string => {
  if(typeof value!=='string') return false;
  try { const u=new URL(value);return u.protocol==='https:' && u.hostname==='cdn.resend.app' && !u.username && !u.password && !u.port; } catch { return false; }
};
