import {KEEP_TIERS,type KeepTier} from "@/lib/keep-pricing";
import {narrationBudget} from "@/lib/keep-tier-limits";
import { countKeepWords, estimateKeepFilmSeconds, formatKeepTime, getKeepLengthFeedback, KEEP_WORDS_PER_MINUTE, KEEP_TARGET_LENGTH, keepLengthPolicy } from "@/lib/keep-length";

type Props = { text: string; className?: string; tier?:KeepTier|null; opening?:string | undefined; contributorCount?:number };

export function KeepLengthGuide({ text, className = "",tier,opening,contributorCount=1 }: Props) {
  const words = countKeepWords(text);
  const seconds = estimateKeepFilmSeconds(words,opening);
  const policy = keepLengthPolicy(contributorCount);
  const target = policy.people === 1 ? KEEP_TARGET_LENGTH : `about ${formatKeepTime(estimateKeepFilmSeconds(policy.targetSeconds * KEEP_WORDS_PER_MINUTE / 60,opening))}`;
  if(tier&&tier!=="deluxe"){const limit=KEEP_TIERS[tier].seconds;const suggested=Math.floor(narrationBudget(tier,opening)*KEEP_WORDS_PER_MINUTE/60);return <div className={`rounded-xl border border-[#D8CEC3] bg-[#F1EBE3]/65 px-4 py-3 text-[#4D4136] ${className}`} aria-label="Estimated Keep length"><div className="flex flex-wrap justify-between gap-2"><strong className="text-xs">{KEEP_TIERS[tier].name} · maximum {formatKeepTime(limit)}</strong><span className="text-xs">{words} words · about {formatKeepTime(seconds)} finished</span></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#DFD3C7]"><div className="h-full rounded-full bg-[#806B57]" style={{width:`${Math.min(100,seconds/limit*100)}%`}}/></div><p className="mt-2 text-[11px]" aria-live="polite">{seconds>limit?"Your script may be too long. Shorten it or upgrade.":"Your final recording must fit the package, including opening and ending."} Aim for up to {suggested} words at an estimated {KEEP_WORDS_PER_MINUTE} words/minute; actual recording time determines eligibility.</p></div>;}

  return <div className={`rounded-xl border border-[#D8CEC3] bg-[#F1EBE3]/65 px-4 py-3 text-[#4D4136] ${className}`} aria-label="Estimated Keep length">
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <span className="text-[11px] font-semibold uppercase tracking-[.12em]">A great Keep is {target}</span>
      <span className="text-xs tabular-nums">{words} {words === 1 ? "word" : "words"} · about {formatKeepTime(seconds)} finished</span>
    </div>
    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#DFD3C7]" aria-hidden="true">
      <div className="h-full rounded-full bg-[#806B57] transition-[width] duration-200"
        style={{ width: `${Math.min(100, words / policy.maxWords * 100)}%` }} />
    </div>
    <p className="mt-2 text-[11px] leading-[1.55] text-[#716458]" aria-live="polite">
      Suggested: {policy.minWords}–{policy.maxWords} words (estimated at {KEEP_WORDS_PER_MINUTE} words/minute, plus time for the opening and ending). {getKeepLengthFeedback(words,contributorCount)}
    </p>
    <p className="mt-1 text-[10px] text-[#827466]">This is a guide, not a limit. Your actual recording length may vary with your speaking pace.</p>
  </div>;
}
