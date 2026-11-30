import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { keepMoney } from "@/lib/keep-pricing";
import { secureUpgradeUrl, signatureUpgradeRequest, type SignatureUpgradeStatus } from "@/lib/keep-signature-upgrade";

type Props = {
  keepId: string;
  disabled?: boolean;
  beforePayment: () => Promise<void>;
  onStatus: (status: SignatureUpgradeStatus) => void;
};

export function KeepSignatureUpgrade({ keepId, disabled, beforePayment, onStatus }: Props) {
  const [status, setStatus] = useState<SignatureUpgradeStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const statusCallback = useRef(onStatus);
  statusCallback.current = onStatus;
  const update = (next: SignatureUpgradeStatus) => {
    setStatus(next);
    statusCallback.current(next);
  };
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    const refresh = async () => {
      try {
        const next = await signatureUpgradeRequest(keepId, "status", controller.signal);
        if (controller.signal.aborted) return;
        update(next);
        if (next.pending && attempts++ < 10) timer = setTimeout(refresh, 3000);
      } catch { /* Do not offer a purchase unless the paid order was verified. */ }
    };
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [keepId]);
  const start = async () => {
    if (lock.current || disabled || !status?.available) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await beforePayment();
      const result = await signatureUpgradeRequest(keepId, "start");
      update(result);
      if (result.tier === "signature") { setOpen(false); return; }
      if (!result.url) { setOpen(false); return; }
      window.location.assign(secureUpgradeUrl(result.url));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't open your upgrade. Please try again.");
    } finally { setBusy(false); lock.current = false; }
  };
  const cancel = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try { update(await signatureUpgradeRequest(keepId, "cancel")); }
    catch { setError("Couldn't cancel the pending upgrade. Please try again."); }
    finally { lock.current = false; setBusy(false); }
  };
  if (!status?.tier) return null;
  if (status.tier === "signature") return <div className="mt-4 flex items-center gap-2 text-sm font-medium text-[#47715B]" role="status"><Check className="size-4" /> Signature Keep · Engraving included</div>;
  return <aside className="mt-4 rounded-xl border border-[#D8CCBE] bg-[#FFFCF8] p-4">
    <p className="text-sm font-medium text-[#494038]">Your Basic Keep</p>
    <p className="mt-1 text-xs leading-5 text-muted-foreground">Make the personalized engraving above yours with Signature. Your Basic card remains logo-only unless you upgrade.</p>
    {status.available ? <button type="button" disabled={disabled || busy} className="keep-premium-action mt-3 flex min-h-12 w-full items-center justify-between px-4 text-sm" onClick={() => { setError(""); setOpen(true); }}>
      {status.pending ? "Continue your Signature upgrade" : `Upgrade to Signature · ${keepMoney(status.amountCents)} more`} <ArrowRight className="size-4" />
    </button> : <p className="mt-3 text-xs text-muted-foreground">Signature upgrades are not available for this order right now.</p>}
    {status.pending && <div className="mt-3 space-y-2"><p role="status" className="text-xs text-muted-foreground">Checking your upgrade payment. Your order stays Basic until payment is confirmed.</p><button type="button" disabled={busy} className="text-xs underline" onClick={() => void cancel()}>Cancel pending upgrade</button></div>}
    {error && !open && <p role="alert" className="mt-2 text-xs text-[#9B3529]">{error}</p>}
    <Dialog open={open} onOpenChange={value => { if (!busy) setOpen(value); }}>
      <DialogContent className="max-w-[min(440px,calc(100vw-32px))] bg-[#FFFCF8]">
        <DialogTitle>Make it Signature.</DialogTitle>
        <DialogDescription>One engraved Keep card and two included voices. Pay only the {keepMoney(status.amountCents)} difference, plus any applicable tax. Secure Stripe payment will use your saved payment details when available.</DialogDescription>
        <button type="button" disabled={busy} className="keep-premium-action flex min-h-12 w-full items-center justify-center gap-2 px-4 text-sm" onClick={() => void start()}>{busy ? <><Loader2 className="size-4 animate-spin" /> Preparing secure payment…</> : "Continue to secure upgrade"}</button>
        {error && <p role="alert" className="text-xs text-[#9B3529]">{error}</p>}
        <button type="button" disabled={busy} onClick={() => setOpen(false)} className="min-h-11 text-sm text-muted-foreground">Keep my Basic card</button>
      </DialogContent>
    </Dialog>
  </aside>;
}
