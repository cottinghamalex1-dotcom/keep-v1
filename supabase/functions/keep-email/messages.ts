export type Kind = 'support_received' | 'support_alert' | 'support_customer_reply' | 'support_staff_reply' | 'purchase' | 'creation_started' | 'words_ready' | 'voice_saved' | 'film_ready' | 'shipped' | 'order_paid' | 'order_ready' | 'order_attention' | 'resume_24' | 'resume_48' | 'resume_72' | 'production_started';
export type Event = { id: string; kind: Kind; recipient: string | null; customer_email: string | null; reference: string; detail: string | null; subject: string | null };
const APP = 'https://app.mykeepcard.com/app';
const ADMIN = 'https://admin.mykeepcard.com/';
const escape = (value: string) => value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const address = (value: string | null | undefined): value is string => !!value && /^[^\s@<>(),;:\\]+@[^\s@<>(),;:\\]+\.[^\s@<>(),;:\\]+$/.test(value) && value.length <= 254;
export const validEmail = address;
export function compose(event: Event, from: string, support: string, staffFrom = from, orderAlert = "") {
  const orderStaff = ['order_paid','order_ready','order_attention'].includes(event.kind);
  const staff = orderStaff || event.kind === 'support_alert' || event.kind === 'support_customer_reply';
  const to = orderStaff ? (orderAlert || event.recipient || support) : staff ? support : event.recipient;
  if (!address(to) || !address(support)) return null;
  const reference = event.reference.slice(0,8).toUpperCase();
  const thread = `Keep support · ${reference}`;
  let subject: string, text: string, cta: [string,string] | undefined;
  switch (event.kind) {
    case 'support_received': subject = thread; text = 'Thank you for reaching out. A member of our team will read your message and get back to you. You can reply to this email to continue the conversation.\n\nYour reference: '+reference; break;
    case 'support_alert': case 'support_customer_reply': subject = thread; text = `${event.kind==='support_alert'?'New support inquiry':'New customer reply'}\nTopic: ${event.subject || 'General support'}\nCustomer: ${event.customer_email || 'No email available'}\n\n${event.detail||''}\n\nReply to this email to contact the customer directly, or open the Support inbox to reply there.`; cta=['Open Admin Dashboard',ADMIN]; break;
    case 'support_staff_reply': subject = thread; text = `A message from Keep Support:\n\n${event.detail||''}\n\nYou can reply to this email to continue the conversation.`; break;
    case 'purchase': subject = 'Payment confirmed — create your Keep'; text = 'Your payment is confirmed. Sign in with the email used at checkout to begin creating your Keep, or return to it whenever you’re ready.'; cta=['Create your Keep',APP]; break;
    case 'creation_started': case 'words_ready': case 'voice_saved': return null;
    case 'resume_24': case 'resume_48': case 'resume_72': subject = 'Your Keep is waiting for you'; text = 'Your purchased Keep is saved and waiting. When the time is right, sign in with your checkout email to continue creating it.'; cta=['Resume your Keep',APP]; break;
    case 'order_paid': case 'order_ready': case 'order_attention':
      subject = event.kind==='order_paid'?'Keep payment received':event.kind==='order_ready'?'Keep ready to fulfill':'Keep order needs attention';
      text = event.kind==='order_paid'?'A verified payment has been recorded. Wait until the creator approves production.':event.kind==='order_ready'?'The customer approved the published Keep and its exact SVG is saved. Open the order to download the artwork and complete fulfillment.':'Review this order before proceeding with production.';
      cta=['Open order', 'https://admin.mykeepcard.com/admin?order='+encodeURIComponent(event.reference)]; break;
    case 'film_ready': subject = 'Your Keep is ready'; text = 'Your finished Keep is ready in your account. You can sign in to revisit your creation.'; cta=['Open My Keeps',APP]; break;
    case 'production_started': subject = 'Your Keep is officially in production'; text = 'Your final approval has been received. Your finished film and exact card artwork are locked, and our team will now prepare your physical Keep.\n\n'+(event.detail||('Order reference: '+reference))+'\n\nWe’ll email you with tracking as soon as your Keep ships. You can revisit your finished film in My Keeps. If you need help, reply to this email.'; cta=['Open My Keeps',APP]; break;
    case 'shipped': subject = 'Your Keep has shipped'; text = 'Your physical Keep is on its way.'+(event.detail?'\n\n'+event.detail:''); cta=['Open My Keeps',APP]; break;
  }
  const paragraphs = text.split('\n\n').map(p=>`<p style="margin:0 0 18px;line-height:1.65;white-space:pre-wrap">${escape(p)}</p>`).join('');
  const html = `<div style="background:#f6f0e8;padding:24px;font-family:Arial,sans-serif;color:#302821"><div style="max-width:540px;margin:auto;background:#fff;border:1px solid #e4dbd0;padding:32px;border-radius:15px"><div style="font-family:Georgia,serif;font-size:30px;letter-spacing:-1px;margin-bottom:26px">Keep.</div><h1 style="font-family:Georgia,serif;font-size:25px;font-weight:normal;margin:0 0 22px">${escape(subject)}</h1>${paragraphs}${cta?`<a href="${cta[1]}" style="display:inline-block;background:#302821;color:#fff;border-radius:8px;padding:14px 22px;text-decoration:none">${escape(cta[0])}</a>`:''}<p style="color:#796b5d;font-size:12px;border-top:1px solid #e4dbd0;margin:28px 0 0;padding-top:16px">Some things are worth keeping.<br>Keep · ${staff?'Internal Keep notification':'A service message from Keep'}</p></div></div>`;
  return {from:staff?staffFrom:from,to:[to],reply_to:staff&&address(event.customer_email)?event.customer_email:support,subject,text:text+(cta?'\n\n'+cta[1]:'')+'\n\nSome things are worth keeping.',html};
}
