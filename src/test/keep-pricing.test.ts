import {describe,expect,it} from "vitest";
import {KEEP_PRICING,KEEP_TIERS,defaultKeepOrder,keepOrderQuote,normalizeExtraCards,selectedKeepOrder} from "@/lib/keep-pricing";
describe("Keep package pricing",()=>{
 it("has the approved prices and entitlements",()=>{
  expect(KEEP_PRICING).toEqual({basicCents:4900,signatureCents:7900,deluxeCents:12900,extraCardCents:3900});
  expect(KEEP_TIERS.basic).toMatchObject({seconds:60,contributors:1,engraving:false});
  expect(KEEP_TIERS.signature).toMatchObject({seconds:180,contributors:2,engraving:true});
  expect(KEEP_TIERS.deluxe).toMatchObject({seconds:Infinity,contributors:Infinity,engraving:true});
 });
 it("quotes the appropriate package at the contributor boundaries",()=>{
  expect(keepOrderQuote(defaultKeepOrder(),1).totalCents).toBe(4900);
  expect(keepOrderQuote(defaultKeepOrder(),2).totalCents).toBe(7900);
  expect(keepOrderQuote(defaultKeepOrder(),3).totalCents).toBe(12900);
  expect(keepOrderQuote(defaultKeepOrder(),100).totalCents).toBe(12900);
 });
 it.each(["basic","signature","deluxe"] as const)("matches cards to %s at $39 each",tier=>{
  for(const extraCards of [0,1,2,5,999]){
   const order=selectedKeepOrder(tier);
   const quote=keepOrderQuote({...order,extraCards},1);
   expect(quote.totalCents).toBe(KEEP_TIERS[tier].price+3900*extraCards);
   expect(quote.totalCards).toBe(1+extraCards);
   expect(quote.extraCardStyle).toBe(tier==="basic"?"classic":"engraved");
  }
 });
 it("ignores invalid extra quantities",()=>{for(const value of [-2,2.5,Infinity,NaN])expect(normalizeExtraCards(value)).toBe(0);});
});
