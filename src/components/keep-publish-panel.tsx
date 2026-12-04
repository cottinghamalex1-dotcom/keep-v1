import { useState } from "react";
import { Check, Link2, Clock3, Loader2 } from "lucide-react";
import { copyTemporaryViewingLink } from "@/lib/keep-publish";

/** Generate a new, server-expiring link for every deliberate share. */
export function ViewingLink({ keepId }: { keepId: string }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");

  const copy = async () => {
    if(busy)return;
    setBusy(true);setCopied(false);setManual("");setError("");
    try {
      const result=await copyTemporaryViewingLink(keepId);
      if(result.copied)setCopied(true);else setManual(result.url);
    } catch(issue) {
      setError(issue instanceof Error?issue.message:"Couldn't create a link. Try again.");
    } finally { setBusy(false); }
  };

  return <section aria-label="Share your Keep" className="space-y-3">
    <button type="button" disabled={busy} onClick={() => void copy()}
      className="flex min-h-[58px] w-full items-center justify-between gap-3 rounded-xl border border-[#171513] bg-[#171513] px-6 py-4 text-left text-[14px] font-medium text-[#F7F5F2] transition-colors hover:bg-[#312923] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#171513] disabled:opacity-60">
      <span>{busy ? "Creating private link…" : copied ? "Copy a fresh 10-minute link" : "Copy 10-minute viewing link"}</span>
      {busy ? <Loader2 className="size-5 animate-spin" /> : copied ? <Check aria-hidden="true" className="size-5" /> : <Link2 aria-hidden="true" className="size-5" />}
    </button>
    {copied&&<p role="status" className="text-xs text-[#526F54]">Link copied. Send it now — it expires in 10 minutes.</p>}
    {manual && <div role="status" className="rounded-lg border border-[#CFC4B8] bg-white p-4">
      <label className="block text-xs leading-5 text-[#51473E]">Select and copy your temporary viewing link
        <input aria-label="10-minute viewing link" type="text" readOnly value={manual} onFocus={(event) => event.currentTarget.select()}
          className="mt-2 w-full rounded border border-[#CFC4B8] bg-[#F7F5F2] p-3 text-[16px] text-[#171513]" />
      </label>
    </div>}
    {error&&<p role="alert" className="text-xs text-[#90513E]">{error}</p>}
    <p className="flex items-start gap-2 px-1 text-xs leading-5 text-[#746B61]"><Clock3 className="mt-0.5 size-4 shrink-0" aria-hidden="true"/> Share with someone far away. Each link expires 10 minutes after you create it. The physical card opens a new viewing window anytime.</p>
  </section>;
}
