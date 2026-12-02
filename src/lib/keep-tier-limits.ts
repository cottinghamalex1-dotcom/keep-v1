import {KEEP_CATALOG_VERSION,KEEP_TIERS,isKeepTier,type KeepTier,type KeepOrderSelection} from "./keep-pricing";
import {keepOpeningLeadSeconds,KEEP_MUSIC_TAIL_SECONDS} from "../../supabase/functions/keep-render/composition";
export function activeTier(order?:KeepOrderSelection):KeepTier|null {
  return order?.pricingVersion===KEEP_CATALOG_VERSION&&isKeepTier(order.tier)?order.tier:null;
}
export function finishedKeepSeconds(narration:number,opening?:string){
  return Math.max(0,narration)+keepOpeningLeadSeconds((opening??"").trim().slice(0,160),true)+KEEP_MUSIC_TAIL_SECONDS;
}
export function keepTierIssue(tier:KeepTier|null,contributors:number,narration?:number,opening?:string){
  if(!tier)return null;
  const p=KEEP_TIERS[tier];
  if(contributors>p.contributors)return {reason:"contributors" as const,target:contributors>2?"deluxe" as const:"signature" as const};
  if(narration!==undefined&&finishedKeepSeconds(narration,opening)>p.seconds)return {reason:"duration" as const,target:tier==="basic"&&finishedKeepSeconds(narration,opening)<=180?"signature" as const:"deluxe" as const};
  return null;
}
export const narrationBudget=(tier:KeepTier|null,opening?:string)=>tier?Math.max(0,KEEP_TIERS[tier].seconds-finishedKeepSeconds(0,opening)):Infinity;
