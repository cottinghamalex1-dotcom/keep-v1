import { useState } from "react";
import { Clipboard, MessageCircle, ShieldCheck } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { keepInvitationOccasion } from "@/lib/keep-invitation-occasion";
import type { KeepProject } from "@/lib/keep-project";

type Stage = "review" | "record";
type Recipient = { id: string; name: string; url: string };

/** Keep the original contributor link; neither a new invitation nor a new login is required. */
export function nextStageMessage(project: KeepProject, name: string, stage: Stage): string {
  const subject = keepInvitationOccasion(project);
  return stage === "review"
    ? `Hi ${name}! We've brought our stories together, and our Keep for ${subject} is ready for the next step! Your part is ready to read, edit if you'd like, and approve. Please use your original private link below. Once everyone's words are approved, we'll record our voices. No account needed!`
    : `Hi ${name}! Everyone's words are approved for our Keep for ${subject}, and it's time to record your voice! Open your original private link below whenever you're ready to record your part. No account needed!`;
}

export function nextStageSmsLink(message: string, userAgent: string): string {
  return `sms:${/iPhone|iPad|iPod|Macintosh/i.test(userAgent) ? "&" : "?"}body=${encodeURIComponent(message)}`;
}

export function KeepContributorNextStage({ project, stage, recipients }: { project: KeepProject; stage: Stage; recipients: Recipient[] }) {
  const [selected, setSelected] = useState<Recipient | null>(null);
  const [message, setMessage] = useState("");
  const [feedback, setFeedback] = useState("");
  if (!recipients.length) return null;

  const open = (recipient: Recipient) => {
    setSelected(recipient);
    setMessage(nextStageMessage(project, recipient.name, stage));
    setFeedback("");
  };
  const fullMessage = selected ? `${message.trim()}\n\n${selected.url}` : "";
  const copy = async () => {
    if (!selected || !message.trim()) return;
    try {
      await navigator.clipboard.writeText(fullMessage);
      setFeedback("Message and private link copied. Paste into a text when you're ready.");
    } catch {
      setFeedback("Copy wasn't available. You can select and copy your message instead.");
    }
  };

  return <>
    <section aria-label={stage === "review" ? "Notify contributors for word review" : "Notify contributors for recording"} className="rounded-[20px] border border-[#CFC0AE] bg-[#F5EFE6] p-4 sm:p-5">
      <p className="eyebrow">THE NEXT CHAPTER</p>
      <h2 className="mt-2 font-display text-[27px] leading-tight">Let them know it's time.</h2>
      <p className="mt-2 text-[13px] leading-6 text-[#675748]">{stage === "review"
        ? "Their words are ready. Send a personal text so they know they can review and approve their part."
        : "Everyone has approved their words. Let them know they can now record their voices."}</p>
      <div className="mt-4 space-y-2">
        {recipients.map(recipient => <button key={recipient.id} type="button" onClick={() => open(recipient)}
          className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-[#D7C8B7] bg-[#FFFDF9] px-4 text-left text-[13px] font-medium text-[#3D3229] hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#867158]">
          <span>Text {recipient.name}</span><MessageCircle size={17} strokeWidth={1.6} aria-hidden="true"/>
        </button>)}
      </div>
      <p className="mt-3 flex items-start gap-2 text-[11px] leading-5 text-[#786858]"><ShieldCheck size={14} className="mt-0.5 shrink-0"/> Their same private links are included. Nothing is sent automatically; you choose when to send each text.</p>
    </section>
    <Dialog open={!!selected} onOpenChange={value => { if (!value) setSelected(null); }}>
      <DialogContent className="max-h-[85dvh] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-[24px] border-[#DDD5CB] bg-[#FFFDF9] p-6 text-[#30271F]">
        <div className="space-y-2 pr-5">
          <p className="eyebrow">READY TO SEND</p>
          <DialogTitle className="font-display text-[30px] font-normal leading-tight">Text {selected?.name}.</DialogTitle>
          <DialogDescription className="text-sm leading-6">Make this note your own before opening your text messages.</DialogDescription>
        </div>
        <label className="space-y-2 text-xs font-medium text-[#6A5849]">
          Your message
          <textarea className="keep-premium-field block min-h-40 w-full resize-y rounded-xl p-3 text-[16px] leading-6 text-[#30271F]" value={message}
            onChange={event => { setMessage(event.target.value); setFeedback(""); }}/>
        </label>
        <p className="break-words rounded-xl bg-[#F3EEE6] p-3 text-xs leading-5 text-[#6A5849]">Their existing private link will be added to your message automatically. No new invitation is needed.</p>
        {message.trim() ? <a href={nextStageSmsLink(fullMessage, typeof navigator === "undefined" ? "" : navigator.userAgent)}
          className="keep-message-actions__primary w-full"><span>Open text message</span><MessageCircle size={18}/></a>
          : <button type="button" disabled className="keep-message-actions__primary w-full"><span>Open text message</span><MessageCircle size={18}/></button>}
        <button type="button" className="keep-invite-action w-full" disabled={!message.trim()} onClick={() => void copy()}><Clipboard size={16}/> Copy message instead</button>
        {feedback && <p role="status" className="text-center text-xs text-[#6A5849]">{feedback}</p>}
        <p className="text-center text-[11px] leading-5 text-[#786858]">Your messaging app opens with the text prepared. You choose the contact and press Send.</p>
      </DialogContent>
    </Dialog>
  </>;
}
