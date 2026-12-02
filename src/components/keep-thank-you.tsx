import { useState } from "react";
import { ArrowRight, Heart, MessageCircle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./ui/dialog";
import "./keep-thank-you.css";

const suggestedMessage = "Thank you so much for making this Keep for me. Your words mean more than you know, and I'm so grateful you took the time to make it.";

/** Open the recipient's own messaging app, without collecting or exposing a
 * creator's phone number. The recipient chooses their contact and presses Send. */
export function thankYouSmsLink(message: string, userAgent: string): string {
  const appleMessages = /iPhone|iPad|iPod|Macintosh/i.test(userAgent);
  return `sms:${appleMessages ? "&" : "?"}body=${encodeURIComponent(message.trim())}`;
}

export function KeepThankYou({ firstWatch = false, variant = "link" }: { firstWatch?: boolean; variant?: "link" | "completion" }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState(suggestedMessage);
  const [copyStatus, setCopyStatus] = useState("");
  const hasMessage = !!message.trim();
  // Never store a recipient's personal message or send it to Keep's servers.
  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message.trim());
      setCopyStatus("Copied. You can paste it into a text message.");
    } catch {
      setCopyStatus("You can select and copy your message above.");
    }
  };
  return <Dialog open={open} onOpenChange={value => { setOpen(value); setCopyStatus(""); }}>
    <DialogTrigger asChild>
      {variant === "completion" ? (
        <button type="button" className={`keep-completion-replay keep-completion-replay--primary${firstWatch ? " keep-thank-you-link--first-watch" : ""}`}>
          <span className="keep-completion-replay__mark" aria-hidden="true"><Heart size={19} strokeWidth={1.5} /></span>
          <span className="keep-completion-replay__label">Send a thank you</span>
          <ArrowRight className="keep-completion-replay__arrow" size={18} strokeWidth={1.5} aria-hidden="true" />
        </button>
      ) : (
        <button type="button" className={`keep-thank-you-link${firstWatch ? " keep-thank-you-link--first-watch" : ""}`}>
          <Heart size={15} strokeWidth={1.5} aria-hidden="true" />
          <span>Send a thank you</span>
        </button>
      )}
    </DialogTrigger>
    <DialogContent className="max-h-[85dvh] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-[24px] border-[#DDD5CB] bg-[#FFFDF9] p-6 text-[#30271F]"
      onOpenAutoFocus={event => {
        // On a phone, don't immediately open the keyboard over this quiet invitation.
        event.preventDefault();
        const heading = event.currentTarget instanceof HTMLElement
          ? event.currentTarget.querySelector<HTMLElement>("[data-thank-you-title]") : null;
        heading?.focus();
      }}>
      <div className="space-y-2 pr-5">
        <DialogTitle data-thank-you-title tabIndex={-1} className="font-display text-[30px] font-normal leading-tight">A little thank you.</DialogTitle>
        <DialogDescription className="text-sm leading-6">If you’d like, send a few words back to the person who made your Keep. Make this message your own.</DialogDescription>
      </div>
      <label className="space-y-2 text-xs font-medium text-[#6A5849]">
        Your thank you message
        <textarea rows={5} className="keep-premium-field block min-h-36 w-full resize-y rounded-xl p-3 text-[16px] leading-6 text-[#30271F]"
          value={message} onChange={event => { setMessage(event.target.value); setCopyStatus(""); }} />
      </label>
      <p className="text-xs leading-5 text-[#6A5849]">Choose the creator in your Messages app. Nothing is sent until you press send there.</p>
      {hasMessage ? <a className="keep-thank-you-sms" href={thankYouSmsLink(message, typeof navigator === "undefined" ? "" : navigator.userAgent)}>
        Open text message <MessageCircle size={17} strokeWidth={1.5} aria-hidden="true" />
      </a> : <button type="button" className="keep-thank-you-sms" disabled>Open text message <MessageCircle size={17} aria-hidden="true" /></button>}
      <button type="button" className="keep-thank-you-copy" disabled={!hasMessage} onClick={() => void copyMessage()}>Copy message</button>
      {copyStatus && <p role="status" className="text-center text-xs leading-5 text-[#6A5849]">{copyStatus}</p>}
    </DialogContent>
  </Dialog>;
}
