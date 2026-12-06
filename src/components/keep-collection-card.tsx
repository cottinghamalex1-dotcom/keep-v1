import { ArrowUpRight, Gift, Heart } from "lucide-react";

type Props = {
  kind: "given" | "received";
  count: number;
  onClick: () => void;
};

/** Quiet collection shortcuts complement the primary purchase and creation actions. */
export function KeepCollectionCard({ kind, count, onClick }: Props) {
  const isGiven = kind === "given";
  const title = isGiven ? "Given Keeps" : "Received Keeps";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`View ${title.toLowerCase()}: ${count}`}
      className="keep-collection-shortcut group relative flex min-h-[138px] w-full min-w-0 flex-col justify-between overflow-hidden rounded-[18px] border border-[#DFD7CD] bg-[#FFFDF9] px-4 py-4 text-left text-[#29241F] transition-colors hover:bg-[#F2EAE0] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#AD9275] sm:px-5"
    >
      <span className="relative z-10 flex w-full items-start justify-between gap-2">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-[#E0D5C7] bg-[#F1E9DE] text-[#80684F]" aria-hidden="true">
          {isGiven ? <Gift className="size-[18px]" strokeWidth={1.5} /> : <Heart className="size-[18px]" strokeWidth={1.5} />}
        </span>
        <span className="font-display text-[30px] leading-none tabular-nums tracking-[-.03em] text-[#544536]" aria-label={`${count} Keeps`}>{count}</span>
      </span>
      <span className="relative z-10 mt-5 block w-full">
        <span className="block text-[9px] font-semibold uppercase tracking-[.15em] text-[#806A52]">{isGiven ? "Shared by you" : "Shared with you"}</span>
        <span className="mt-1.5 flex items-end justify-between gap-1">
          <strong className="min-w-0 break-words font-display text-[clamp(19px,5vw,26px)] font-normal leading-[1.12] tracking-[-.025em] text-[#29241F]">{title}</strong>
          <ArrowUpRight className="mb-0.5 size-[19px] shrink-0 text-[#80684F] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" strokeWidth={1.5} aria-hidden="true" />
        </span>
      </span>
    </button>
  );
}
