/** December catalog. Unversioned older projects retain their existing entitlements. */
export type KeepTier = "basic" | "signature" | "deluxe";
export const KEEP_CATALOG_VERSION = "2026-12-02";
export const KEEP_PRICING = { basicCents:4900, signatureCents:7900, deluxeCents:12900, extraCardCents:3900 } as const;
export const KEEP_TIERS = {
  basic:{name:"Personal Keep",price:4900,contributors:1,seconds:60,engraving:false},
  signature:{name:"Signature Keep",price:7900,contributors:2,seconds:180,engraving:true},
  deluxe:{name:"Family Keep",price:12900,contributors:Infinity,seconds:Infinity,engraving:true},
} as const;
export const isKeepTier = (tier:unknown):tier is KeepTier => tier==="basic"||tier==="signature"||tier==="deluxe";
export type KeepOrderSelection = { tier:KeepTier;extraCards:number;extraCardStyle?:"classic"|"engraved";engravingUpgrade:boolean;engravingOfferSeen?:boolean;pricingVersion?:string };
export const defaultKeepOrder = ():KeepOrderSelection=>({tier:"basic",extraCards:0,engravingUpgrade:false,engravingOfferSeen:false});
export const selectedKeepOrder = (tier:KeepTier):KeepOrderSelection=>({...defaultKeepOrder(),tier,pricingVersion:KEEP_CATALOG_VERSION,extraCardStyle:tier==="basic"?"classic":"engraved"});
export const keepMoney = (cents:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(cents/100);
export const normalizeExtraCards=(value:number)=>Number.isSafeInteger(value)&&value>=0?value:0;
export function keepOrderQuote(order:Pick<KeepOrderSelection,"tier"|"extraCards"|"engravingUpgrade"|"extraCardStyle">,speakerCount:number){
  const people=Math.max(1,Math.floor(Number.isFinite(speakerCount)?speakerCount:1));
  const extraCards=normalizeExtraCards(order.extraCards);
  const tier:KeepTier=order.tier==="deluxe"||people>2?"deluxe":order.tier==="signature"||people>1||order.engravingUpgrade||(extraCards>0&&order.extraCardStyle==="engraved")?"signature":"basic";
  const plan=KEEP_TIERS[tier],extraCardsCents=extraCards*KEEP_PRICING.extraCardCents;
  return {tier,includedCardCount:1,extraCards,totalCards:extraCards+1,includedVoices:plan.contributors,extraCardStyle:plan.engraving?"engraved":"classic",extraCardUnitCents:KEEP_PRICING.extraCardCents,additionalSpeakers:0,baseCents:plan.price,speakerCents:0,extraCardsCents,totalCents:plan.price+extraCardsCents,hasEngraving:plan.engraving,hasAnyEngraving:plan.engraving,includesCollaborators:tier!=="basic"} as const;
}
