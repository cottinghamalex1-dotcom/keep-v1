import { KeepProductionLibraryActions } from "@/components/keep-production-library-actions";
import { productionStatusLabel, type ProductionOrderStatus } from "@/lib/keep-production-orders";
import type { KeepCoverChoice } from "@/lib/keep-cover-photo";
import { CalendarDays, ChevronDown, Gift } from "lucide-react";
import { FirstExperienceBadge } from "@/components/keep-gift-activity";
import { KeepLibraryActions } from "@/components/keep-library-actions";
import type { KeepDetailsProject } from "@/lib/keep-details";
import { keepLibraryContributorLabel } from "@/lib/keep-library-contributors";
import type { GiftActivity } from "@/lib/keep-gift-activity";

export type KeepLibraryItem = {
  productionStatus?: ProductionOrderStatus | undefined;
  id: string; recipient_name: string | null; occasion?: string | null;
  status: string; recipient_token: string; published_at: string | null;
  created_at?: string | null; collaborative?: boolean|null; recording_location?: string|null; voice_mode?: string|null;
  published_project?: KeepDetailsProject | null;
  cover_photo_id?: string | null;
  draft_contributors?: { id: string; name: string }[] | null;
};
type Props = {
  keep: KeepLibraryItem;
  thumbnail?: string;
  activity?: GiftActivity;
  activityFailed?: boolean;
  expanded: boolean;
  copied: boolean;
  deleting: boolean;
  onToggle: () => void;
  onCopy: () => void;
  onDelete: () => void;
  onCoverChange?: (choice: KeepCoverChoice) => void;
};
const dateLabel = (date?: string | null) => {
  if (!date) return "Not yet published";
  const value = new Date(date);
  return Number.isNaN(value.getTime()) ? "Date unavailable" :
    new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",year:"numeric"}).format(value);
};

/** Identical creation cards on Home and My Keeps, with actions hidden under the arrow. */
export function KeepLibraryCard({ keep, thumbnail, expanded, copied, deleting, onToggle, onCopy, onDelete, activity, activityFailed, onCoverChange }: Props) {
  const published=keep.status==="ready" && !!keep.published_at && !!keep.recipient_token;
  const contributorLabel = keepLibraryContributorLabel(keep);
  const excerpt=keep.published_project?.openingMessage?.trim() ||
    keep.published_project?.messageParagraphs?.[0]?.trim().slice(0,180);
  return <article className="overflow-hidden rounded-[18px] border border-[#DFD7CD] bg-[#FFFDF9] shadow-[0_5px_18px_rgba(39,28,18,.035)]">
    <button type="button" onClick={onToggle} aria-expanded={expanded} aria-label={`Options for ${keep.recipient_name || "this Keep"}`} aria-description={contributorLabel}
      className="group flex w-full items-center gap-4 px-4 py-4 text-left transition-colors hover:bg-[#F5EFE7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[#A68B6D] sm:p-5">
      <div className="flex h-24 w-[76px] shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/70 bg-[#E8E0D5]">
        {thumbnail ? <img src={thumbnail} alt={`Cover photo for ${keep.recipient_name || "this Keep"}`} className="h-full w-full object-cover" loading="lazy" /> : <Gift className="size-6 text-[#7D6A56]/75" />}
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="break-words font-display text-[clamp(25px,6.7vw,30px)] leading-tight text-[#2B241D]">For {keep.recipient_name || "someone special"}</h3>
        <p className="mt-1.5 break-words text-xs text-[#796957]">{keep.occasion || "A personal Keep"}</p>
        {contributorLabel && <span className="mt-1.5 block break-words text-[10px] leading-4 text-[#796957] [overflow-wrap:anywhere]">{contributorLabel}</span>}
        <p className="mt-2 text-[11px] font-medium text-[#806A52]">{published ? productionStatusLabel(keep.productionStatus)??"Ready to share" : "In progress"}</p>
        <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground"><CalendarDays className="size-3.5 shrink-0" aria-hidden="true" />{dateLabel(keep.created_at || keep.published_at)}</p>
        {published && !expanded && <FirstExperienceBadge activity={activity} />}
      </div>
      <ChevronDown className={`size-5 shrink-0 text-[#685747] transition-transform ${expanded ? "rotate-180" : ""}`} />
    </button>
    {published&&keep.productionStatus==="awaiting"&&<KeepProductionLibraryActions keepId={keep.id}/>}
    {expanded && <div className="border-t border-[#E6DCD2] px-5 pb-5 pt-5">
      {excerpt && <p className="mb-4 line-clamp-3 font-display text-[18px] leading-7 text-[#665547]">{excerpt}</p>}
      <KeepLibraryActions keep={keep} published={published} copied={copied} deleting={deleting}
        activity={activity} activityFailed={activityFailed} onCopy={onCopy} onDelete={onDelete} onCoverChange={onCoverChange} />
    </div>}
  </article>;
}
