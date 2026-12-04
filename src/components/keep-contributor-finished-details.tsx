import { CreditCard, LockKeyhole } from "lucide-react";
import { KeepCardFront } from "./keep-card-front";
import { engravingValues } from "@/lib/keep-card-engraving";
import type { PublishedProject } from "@/lib/keep-publish";
import { authoredKeepSender } from "../../supabase/functions/keep-publish/sender";

export function KeepContributorFinishedDetails({project, cardVariant="signature"}: {project:PublishedProject; cardVariant?:"basic"|"signature"|undefined}) {
  const card=engravingValues(project.cardEngraving??[],project.cardEngravingLayout);
  const fields=[
    ["Occasion",project.occasion],
    ["Title",card.title],
    ["To",project.recipientName],
    ["From",card.from.trim().replace(/^FROM(?:\s+|$)/i,"").trim()||authoredKeepSender(project)],
    ["Date",card.date],
  ].filter(([,value])=>!!value?.trim());
  return <div className="mt-9 space-y-5">
    <section aria-label="Preview Keep card" className="rounded-[22px] border border-[#DCD1C4] bg-[#FFFDF9] p-5">
      <div className="flex items-center gap-2 text-[#786554]"><CreditCard size={17}/><p className="eyebrow">A KEEPSAKE THEY CAN HOLD</p></div>
      <h2 className="mt-2 font-display text-2xl">The Keep card.</h2>
      <div className="mx-auto mt-5 w-full max-w-[360px]"><KeepCardFront variant={cardVariant} engraving={cardVariant==="basic"?[]:project.cardEngraving??[]} layout={cardVariant==="basic"?undefined:project.cardEngravingLayout} openingMessage={project.openingMessage??""} showOpeningMessage={cardVariant!=="basic"&&!!project.engraveOpeningMessage}/></div>
      <p className="mt-7 text-center text-[10px] uppercase tracking-[.13em] text-[#786554]">Front · Card preview</p>
    </section>
    <section aria-label="Keep details" className="rounded-[22px] border border-[#DCD1C4] bg-[#FFFDF9] p-5">
      <p className="eyebrow">THE DETAILS</p><h2 className="mt-2 font-display text-2xl">Made with love.</h2>
      <dl className="mt-4 divide-y divide-[#E9E0D6]">{fields.map(([label,value])=><div key={label} className="flex items-start justify-between gap-4 py-3 text-sm"><dt className="text-[#786554]">{label}</dt><dd className="max-w-[70%] break-words text-right font-medium">{value}</dd></div>)}</dl>
    </section>
    <p className="flex items-start justify-center gap-2 px-3 text-center text-xs leading-5 text-[#786554]"><LockKeyhole size={14} className="mt-0.5 shrink-0"/> This is your private contributor experience. This link expires 10 minutes after creation. Ask the creator for another link to revisit it. Please keep the gift a surprise.</p>
  </div>;
}
